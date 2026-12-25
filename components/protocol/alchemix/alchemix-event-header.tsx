"use client";

// Alchemist transaction header: the card's `head` slot, in the shared ChainTruthRow grammar.
//
// THE HEAD IS WORDS (rails-ops decision 0045): the kind as a past participle
// from lib/alchemix/event-label.ts ("Opened position", "Deposited · Minted",
// "Liquidated", "Transferred · to 0x…"), with its chips. Below, each leg's
// figure spec is still built with its receipts: the warning node's legs and the
// chips are read from it (`alchemixHeaderSpec`), and the rules it follows are
// the ones the figures keep in the sheet.
//
// ONE TRANSACTION, ONE ROW. An opening emits two or three logs from two
// contracts and they arrive here together, so the row states the whole
// transaction the way Liquity V2's opener does.

// FIVE THINGS THIS HEADER GETS RIGHT THAT A GENERIC ONE WOULD NOT.
//
// 1. A REPAY SHOWS TWO DIFFERENT QUANTITIES. The log's `amount` is the vault
//    shares the caller offered; the debt it cleared is a separate figure the
//    contract does not emit, resolved when the log was captured. They are drawn
//    as two deltas with two receipts, never as one number in two places.
//
// 2. A LINE-SCOPE ROW GETS NO ACTOR. A redemption names no position and
//    applies one ratio to every open position at once. It rides the caution
//    label with what it cleared and took HERE, each a difference of this
//    position's two readings either side of it (rails-ops decisions/0032),
//    and with the line's own amount where there is no such figure. It is also
//    never a leg of anybody's transaction: it joins no combined row.
//
// 3. A SINGLE-AXIS ROW NAMES THE ACTION ONCE. On a lone card, deposit,
//    withdraw, mint and burn each move one figure, and the row's own label
//    already says what that move was ("Deposit collateral"); the delta itself
//    carries no second verb, just a signed magnitude, whose sign is the
//    direction, the way Morpho's chain-state rows already read. A per-axis verb
//    belongs to a COMBINED row, where the row label is not itself one of the
//    verbs, and that is what `combined` switches the deltas over to.
//
// 4. A CUSTODY MOVE IS NOT ALWAYS A LATER TRANSFER. The position NFT's own
//    mint, and a same-transaction forwarding hop that follows it, are both
//    `transfer` logs but neither is a change of owner — the mint made the
//    position and the hop is a routing step, both read off `openingInTx`
//    (lib/alchemix/explainer-clauses). On a combined row they carry no delta at
//    all: they say where the position ENDED the transaction, which is one
//    party chip, not two. Only a transfer OUTSIDE the opening, a genuine
//    change of hands, stays the bare custody row: no label, the chip's to/from
//    is the verb, because nothing else moved for it to name.
//
// 5. AN ADVERSE LEG OWNS THE WHOLE ROW. A forced repayment or a liquidation
//    sharing a transaction with the holder's own move makes the row critical or
//    caution: the spine then draws the warning and no token flank, and every
//    delta stays in the header, which is what those two flags already mean.

import { PartyChip, type ChainTruthDelta, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import type { SpineWarningLeg } from "@/components/shared/spine-column";
import { alchemixLegsLabel } from "@/lib/alchemix/event-label";
import { ALCHEMIX_HEAD_WORDS } from "@/lib/alchemix/head-words";
import {
  custodyPathInTx,
  openingInTx,
  type AlchemistEvent,
  type AlchemixCustodyPath,
} from "@/lib/alchemix/explainer-clauses";
import {
  closeFromReadingProv,
  collateralTakenFromReadingsProv,
  debtClearedFromReadingsProv,
  readingPairOf,
  emittedAmountProv,
  resolvedAtCaptureProv,
  selfLiquidationRestProv,
  type AlchemixCoords,
} from "@/lib/alchemix/event-provenance";
import { selfLiquidationSplit } from "@/lib/alchemix/self-liquidation";
import { collateralTakenRaw, type AlchemixReading } from "@/lib/alchemix/readings-before";
import { formatUnitsExact } from "@/lib/utils/format";

const WAD = 1e18;

const scaled = (raw: string | null | undefined): number => {
  if (raw == null) return 0;
  const n = Number(raw.split(".")[0]);
  return Number.isFinite(n) ? n / WAD : 0;
};

/** A raw 18-decimal amount as its exact decimal: the digits the opened card's
 *  stats and sheet key on. */
const wadExact = (raw: string | bigint | null | undefined): string | undefined =>
  raw == null ? undefined : formatUnitsExact(String(raw), 18);

/** The per-axis verb a combined row gives a leg that has none of its own. The
 *  contract's word for the move, not Liquity's: an Alchemist deposits and
 *  mints where a Trove supplies and borrows. */
/** What a self-liquidation is called on the card: the holder closed the
 *  position and its collateral paid the debt. */
export const SELF_LIQUIDATION_LABEL = "Closed with collateral";

const AXIS_VERB: Record<string, string> = {
  deposit: "Deposit",
  withdraw: "Withdraw",
  mint: "Mint",
  burn: "Burn",
};

/** Adverse but chosen-for-you; the spine draws the caution triangle. A
 *  self-liquidation is not here: the holder chose it, and it draws the close
 *  mark (alchemix-event-card). */
export const ALCHEMIX_CAUTION = new Set(["force_repay", "redemption", "batch_liquidated", "fee_shortfall"]);

/** One leg's own row spec. `combined` swaps the single-axis rows over to the
 *  per-axis verb grammar (rule 3) and drops the custody legs' chips, which the
 *  combining step rebuilds once from the opening. */
function legSpec(
  leg: AlchemistEvent,
  mytSymbol: string,
  coords: AlchemixCoords,
  siblings: AlchemistEvent[],
  combined: boolean,
  before: AlchemixReading | null = null,
): ChainTruthRowSpec {
  const ctx = leg.context.data;
  const raw = ctx.raw;
  const sym = ctx.syntheticSymbol;
  const deltas: ChainTruthDelta[] = [];

  const shares = (field: string, value: number, label: string): ChainTruthDelta => ({
    value,
    raw: wadExact(raw[field]),
    symbol: mytSymbol,
    label,
    axisVerb: true,
    prov: emittedAmountProv(field, mytSymbol, raw[field], coords),
  });

  /** A single-axis move: a signed magnitude on its own card, the axis' own verb
   *  beside a bare magnitude on a combined one. */
  const axis = (value: number, symbol: string): ChainTruthDelta => ({
    value: combined ? Math.abs(value) : value,
    raw: wadExact(raw.amount),
    symbol,
    label: combined ? AXIS_VERB[ctx.eventType] : undefined,
    axisVerb: combined || undefined,
    prov: emittedAmountProv("amount", symbol, raw.amount, coords),
  });

  let spec: ChainTruthRowSpec = {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label: leg.actionLabel,
    deltas,
  };

  switch (ctx.eventType) {
    case "deposit":
      deltas.push(axis(scaled(raw.amount), mytSymbol));
      break;
    case "withdraw":
      deltas.push(axis(-scaled(raw.amount), mytSymbol));
      break;
    case "mint":
      deltas.push(axis(scaled(raw.amount), sym));
      break;
    case "burn":
      deltas.push(axis(-scaled(raw.amount), sym));
      break;
    case "repay": {
      deltas.push(shares("amount", scaled(raw.amount), "Offered"));
      const credit = ctx.resolvedAtCapture?.debtCredit ?? null;
      if (credit != null) {
        deltas.push({
          value: scaled(credit),
          raw: wadExact(credit),
          symbol: sym,
          label: "Cleared",
          axisVerb: true,
          // The spine draws the shares that moved; the debt this bought is not
          // a token movement of the holder's, so it keeps its place here.
          noSpineCounterpart: true,
          prov: resolvedAtCaptureProv("debt credit", sym, credit, coords, ctx.resolvedAtCapture),
        });
      }
      break;
    }
    case "force_repay": {
      deltas.push(shares("credit_to_yield", scaled(raw.credit_to_yield), "Paid off earmarked debt"));
      const fee = scaled(raw.protocol_fee_total);
      if (fee > 0) deltas.push(shares("protocol_fee_total", fee, "Fee"));
      spec = { ...spec, labelOnSpine: true };
      break;
    }
    case "self_liquidated": {
      // The holder's own close: a plain holder-action label, no caution pill.
      // No spine row carries the number, so the header does. The log's amount
      // repeats the earmarked shares the force repay beside it states, so the
      // card draws the rest; the collateral swept back has no log and is
      // measured from the reading before (lib/alchemix/self-liquidation.ts).
      const split = selfLiquidationSplit(leg, siblings, before);
      if (split && split.setAsideRaw > BigInt(0)) {
        deltas.push({
          value: Number(split.restRaw) / WAD,
          raw: wadExact(split.restRaw),
          symbol: mytSymbol,
          label: "Paid the rest",
          axisVerb: true,
          noSpineCounterpart: true,
          prov: selfLiquidationRestProv(mytSymbol, split, coords),
        });
      } else {
        deltas.push({
          ...shares("amount_liquidated", scaled(raw.amount_liquidated), "Paid the debt"),
          noSpineCounterpart: true,
        });
      }
      if (split?.returnedRaw != null && split.returnedRaw > BigInt(0) && split.beforeBlock != null) {
        deltas.push({
          value: Number(split.returnedRaw) / WAD,
          raw: wadExact(split.returnedRaw),
          symbol: mytSymbol,
          label: "Returned",
          axisVerb: true,
          noSpineCounterpart: true,
          prov: closeFromReadingProv("returned", mytSymbol, split.returnedRaw.toString(), split.beforeBlock, coords),
        });
      }
      spec = { ...spec, label: SELF_LIQUIDATION_LABEL };
      break;
    }
    case "liquidated":
      // The chip names the LIQUIDATOR, which is a role, not a verdict about
      // agency: a liquidation is somebody else's act by definition, and the
      // critical spine already says the position was liquidated. The neutral
      // party seam is the right one — the pink actor chip is for a routine
      // action somebody other than the holder executed, which this is not.
      deltas.push(shares("amount", scaled(raw.amount), "Taken"));
      spec = {
        ...spec,
        critical: true,
        party: raw.liquidator
          ? {
              prefix: "by",
              address: raw.liquidator,
              prov: emittedAmountProv("liquidator", mytSymbol, null, coords),
            }
          : undefined,
      };
      break;
    case "repayment_fee":
      deltas.push(shares("fee_in_yield", scaled(raw.fee_in_yield), "Fee"));
      spec = {
        ...spec,
        party: raw.fee_receiver
          ? {
              prefix: "to",
              address: raw.fee_receiver,
              prov: emittedAmountProv("fee_receiver", mytSymbol, null, coords),
            }
          : undefined,
      };
      break;
    case "transfer": {
      // The party chip names the address that MATTERS, which is not always the
      // one on the side the transfer type is named after: a mint comes from the
      // zero address and a burn goes to it, and neither is worth a chip.
      const t = ctx.transfer;
      const burned = t?.transferType === "burn";
      const counterparty = burned ? t?.fromAddress : t?.toAddress;
      const party = counterparty
        ? {
            prefix: burned ? "from" : "to",
            address: counterparty,
            prov: emittedAmountProv(burned ? "from_addr" : "to_addr", sym, null, coords),
            ens: true,
          }
        : undefined;

      // Two of this row's cases belong to the SAME transaction that opened
      // the position, not to a later change of hands, and each gets a label
      // that says which: the mint's own transfer (openingInTx reads this log
      // regardless of where the NFT ended up) and, where the mint routed
      // through another address, the hop that followed it in the same tx
      // (openingInTx's forwardingMoves). Only a transfer outside both stays
      // the bare custody row below.
      const opening = openingInTx(siblings, ctx.tokenId);
      if (t?.transferType === "mint") {
        spec = {
          sameBlock: {
            off: "No same-block place is stated for this family's events yet.",
            standard: "S104",
          },
          label: "Mint position",
          deltas: [],
          party,
        };
      } else if (opening?.forwardingMoves.includes(leg)) {
        spec = {
          sameBlock: {
            off: "No same-block place is stated for this family's events yet.",
            standard: "S104",
          },
          label: "Forward position",
          deltas: [],
          party,
        };
      } else {
        spec = {
          sameBlock: {
            off: "No same-block place is stated for this family's events yet.",
            standard: "S104",
          },
          label: leg.actionLabel,
          deltas: [],
          custody: true,
          party,
        };
      }
      break;
    }
    case "redemption": {
      // What this redemption did to THIS position: the debt it cleared and the
      // collateral it took, each two readings subtracted. Where it cleared
      // nothing here, or the readings are not in hand, the row states the
      // line's own figure instead, labelled as the line's.
      const cleared = ctx.debtClearedFromReadings;
      const clearedN = cleared?.status === "stated" && cleared.amountRaw != null ? scaled(cleared.amountRaw) : 0;
      const taken = collateralTakenRaw(leg, before);
      if (cleared?.status === "stated" && cleared.amountRaw != null && clearedN > 0) {
        deltas.push({
          value: clearedN,
          raw: wadExact(cleared.amountRaw),
          symbol: sym,
          label: "Cleared",
          noSpineCounterpart: true,
          tone: "caution",
          prov: debtClearedFromReadingsProv(
            sym,
            cleared.amountRaw,
            cleared.fromBlock ?? 0,
            cleared.atBlock ?? 0,
            coords,
            readingPairOf("debtRaw", cleared, before, ctx.stateAtBlockFromReading),
          ),
        });
        if (taken != null && taken !== "0") {
          deltas.push({
            value: scaled(taken),
            raw: wadExact(taken),
            symbol: mytSymbol,
            label: "Took",
            noSpineCounterpart: true,
            tone: "caution",
            prov: collateralTakenFromReadingsProv(
              mytSymbol,
              taken,
              cleared.fromBlock ?? 0,
              cleared.atBlock ?? 0,
              coords,
              readingPairOf("collateralRaw", cleared, before, ctx.stateAtBlockFromReading),
            ),
          });
        }
      } else {
        deltas.push({
          value: scaled(raw.amount),
          raw: wadExact(raw.amount),
          symbol: sym,
          label: "Across the whole market",
          noSpineCounterpart: true,
          tone: "caution",
          prov: emittedAmountProv("amount", sym, raw.amount, coords),
        });
      }
      spec = { ...spec, labelOnSpine: true };
      break;
    }
    case "batch_liquidated":
      deltas.push({
        value: scaled(raw.amount),
        raw: wadExact(raw.amount),
        symbol: mytSymbol,
        label: "Across the whole batch",
        noSpineCounterpart: true,
        tone: "caution",
        prov: emittedAmountProv("amount", mytSymbol, raw.amount, coords),
      });
      spec = { ...spec, labelOnSpine: true };
      break;
    case "fee_shortfall":
      deltas.push({
        value: scaled(raw.paid),
        raw: wadExact(raw.paid),
        symbol: mytSymbol,
        label: "Paid to the liquidator",
        noSpineCounterpart: true,
        tone: "caution",
        prov: emittedAmountProv("paid", mytSymbol, raw.paid, coords),
      });
      spec = { ...spec, labelOnSpine: true };
      break;
    default:
      break;
  }

  return spec;
}

/** The transaction's own row, built from its legs' specs.
 *
 *  THE CHIP SAYS WHERE THE POSITION ENDED THE TRANSACTION, once, and only where
 *  that is somewhere new (rule 4). A periphery contract that takes the NFT,
 *  withdraws and hands it back moves it twice and changes nothing, so a chip
 *  naming either hop would report a change of owner that did not happen; the
 *  round trip is a bullet instead. With no custody chip to draw, a liquidator
 *  or fee receiver named by one of the other legs takes the seam.
 *
 *  The label is the other decision. An opening takes Liquity's green pill and
 *  lets the per-axis verbs carry the moves; an adverse leg takes the row (rule
 *  5); a transaction of custody legs alone stays custody; anything else drops
 *  the row label, which is the shared grammar's signal that the deltas' own
 *  verbs are the sentence. */
export function combineLegSpecs(
  specs: ChainTruthRowSpec[],
  legs: AlchemistEvent[],
  opening: ReturnType<typeof openingInTx>,
  path: AlchemixCustodyPath | null,
  coordsFor: (leg: AlchemistEvent) => AlchemixCoords,
): ChainTruthRowSpec {
  const deltas = specs.flatMap((s) => s.deltas);
  const critical = specs.find((s) => s.critical);
  const onSpine = specs.find((s) => s.labelOnSpine);
  const mintLeg = legs.find((l) => l.context.data.transfer?.transferType === "mint");

  const custodyLeg = path?.moves[path.moves.length - 1];
  const custodyProv = (field: string) =>
    emittedAmountProv(field, custodyLeg!.context.data.syntheticSymbol, null, coordsFor(custodyLeg!));
  const custodyParty =
    opening && mintLeg
      ? {
          // The NFT's destination, named as the position's: after "Mint" a
          // bare "to" reads as the synthetic's recipient, which the mint's own
          // log names separately.
          prefix: "position to",
          address: opening.forwardedTo ?? opening.mintedTo,
          prov: emittedAmountProv("to_addr", mintLeg.context.data.syntheticSymbol, null, coordsFor(mintLeg)),
          ens: true,
        }
      : path?.burnedFrom
        ? { prefix: "from" as const, address: path.burnedFrom, prov: custodyProv("from_addr"), ens: true }
        : path?.moved
          ? { prefix: "to" as const, address: path.to, prov: custodyProv("to_addr"), ens: true }
          : undefined;
  const party = custodyParty ?? specs.find((s, i) => s.party && legs[i].context.data.eventType !== "transfer")?.party;

  if (critical) return { ...critical, deltas, party: critical.party ?? party };
  // A self-liquidation takes the row over the force repay that fires inside it.
  const closeIdx = legs.findIndex((l) => l.context.data.eventType === "self_liquidated");
  if (closeIdx >= 0) return { ...specs[closeIdx], deltas, party: specs[closeIdx].party ?? party };
  if (onSpine) return { ...onSpine, deltas, party: onSpine.party ?? party };
  // The pill is only the card's to give where the card DRAWS the mint: a filter
  // that left the deposit standing alone has not left an opening behind.
  if (opening && mintLeg)
    return {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: "Open",
      status: "open",
      deltas,
      party,
    };
  if (specs.every((s) => s.custody))
    return {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: specs[0].label,
      deltas,
      custody: true,
      party,
    };
  return {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label: "",
    deltas,
    party,
  };
}

/** The token id these legs belong to, from the first leg that names one. */
export function legTokenId(legs: AlchemistEvent[]): string | null {
  return legs.find((l) => l.context.data.tokenId != null)?.context.data.tokenId ?? null;
}

/** The transaction's figures as the header used to state them: every leg's
 *  amount with its receipt. The words head below reads its party, tone and
 *  the warning node's legs from it. */
function alchemixFigureSpec(
  legs: AlchemistEvent[],
  siblings: AlchemistEvent[],
  mytSymbol: string,
  coordsFor: (leg: AlchemistEvent) => AlchemixCoords,
  before: AlchemixReading | null,
): ChainTruthRowSpec {
  const combined = legs.length > 1;
  const specs = legs.map((leg) => legSpec(leg, mytSymbol, coordsFor(leg), siblings, combined, before));
  const tokenId = legTokenId(legs);
  return combined
    ? combineLegSpecs(specs, legs, openingInTx(siblings, tokenId), custodyPathInTx(legs, tokenId), coordsFor)
    : specs[0];
}

/** The row the header draws (decision 0045): the kind in words
 *  (`alchemixLegsLabel`, lib/alchemix/event-label.ts), a change of hands'
 *  counterparty as its clause, the liquidator, fee receiver or opening's
 *  "position to" chip kept. The figures leave the head: an adverse row's legs
 *  are the warning node's (`warningLegs`), the holder's own moves stay on the
 *  spine's token flank, and the rest (a repay's debt cleared, a close's paid
 *  and returned shares, a redemption's cleared and taken) are in the Figures
 *  sheet and the Explanation. */
export function alchemixHeaderSpec(
  legs: AlchemistEvent[],
  siblings: AlchemistEvent[],
  mytSymbol: string,
  coordsFor: (leg: AlchemistEvent) => AlchemixCoords,
  before: AlchemixReading | null,
): { head: ChainTruthRowSpec; warningLegs: SpineWarningLeg[]; caption: string } {
  const fig = alchemixFigureSpec(legs, siblings, mytSymbol, coordsFor, before);
  const adverse = !!fig.critical || !!fig.labelOnSpine;
  const warningLegs: SpineWarningLeg[] = adverse
    ? fig.deltas
        .filter((d) => !d.muted && !d.noSpineCounterpart)
        .map((d) => ({ label: d.label, value: Math.abs(d.value), symbol: d.symbol, address: d.address }))
    : [];
  const label = alchemixLegsLabel(legs, siblings);
  const head: ChainTruthRowSpec = {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label,
    deltas: [],
    critical: fig.critical,
    labelOnSpine: fig.labelOnSpine,
    status: label === ALCHEMIX_HEAD_WORDS.opened ? "open" : undefined,
  };
  // A change of hands: the counterparty is the clause after "Transferred",
  // and the phone caption and accessible name say it too.
  if (fig.custody && fig.party)
    return {
      head: { ...head, clauses: [<PartyChip key="party" party={fig.party} />] },
      warningLegs,
      caption: `${label} ${ALCHEMIX_HEAD_WORDS.sep} ${fig.party.prefix} ${fig.party.address.slice(0, 6)}…${fig.party.address.slice(-4)}`,
    };
  return { head: { ...head, party: fig.party }, warningLegs, caption: label };
}
