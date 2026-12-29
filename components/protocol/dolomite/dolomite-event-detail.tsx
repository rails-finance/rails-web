"use client";

// Dolomite event cells (ui-jobs 309): the card's `cells` slot.
// One lane per row (the row IS one balance leg): the token balance
// before→after, par × the market's index at the block, which getAccountWei
// reads there. The transition is built from the row's two emitted absolutes
// (newPar and its lag) at that one index, and the line under it states the
// interest accrued since the previous row. A payload without the index falls
// back to the par axis, labelled "· par".
//
// The narrating liquidation legs additionally carry the forensics card: the
// two legs of the SAME LogLiquidate (paired by log index — one tx can hold
// several liquidations) valued at the core's own getMarketPrice read back AT
// the event's block, with getLiquidationSpreadForPair from the same block as
// the reference constant. The engine sizes the seizure from that constant,
// so a liquidation with collateral to spare lands on it exactly and the card
// audits itself. The archive read is lazy (this panel mounts on expand) and
// cached immutable; a miss keeps the card token-only — the safe state. The
// two legs' prices stand in the price row; an ordinary row's market price at
// the event (the stored LogOraclePrice) stands there where the route serves it.
//
// Where the page ties its timeline to the Lifetime flows panel, the grid opens
// with the account's Collateral and Debt cells (components/shared/
// ctoken-event-ledger.tsx, over lib/dolomite/flows.ts); the market's own
// balance cell stays, since it carries the interest since the previous row.

import { CARD_READS } from "@/lib/shared/card-reads";
import type { ReactNode } from "react";
import { accountLabel, formatDolomitePrice, otherAccountName } from "@/lib/dolomite/asset-catalog";
import { LinkedValue } from "@/components/shared/linked-value";
import { usePageFixture } from "@/components/shared/page-fixture";
import { usePageRead } from "@/hooks/usePageRead";
import { fetchParsed, pageRead } from "@/lib/shared/page-read";
import type { DolomiteContext } from "@/lib/shared/types/event-shape";
import type { ChainTruthStat, ChainTruthTransition } from "@/components/shared/chain-truth-event";
import { useStatCells } from "@/components/shared/chain-truth-stat-cell";
import type { EventCardLedgers } from "@/components/shared/event-card";
import type { EventCells } from "@/components/shared/event-cells";
import type { EventPriceChip } from "@/components/shared/event-price-row";
import { LiquidationForensics, type LiquidationForensicsProps } from "@/components/shared/liquidation-forensics";
import {
  parAfterProv,
  parBeforeProv,
  parDeltaProv,
  balanceAfterProv,
  balanceBeforeProv,
  balanceChangeProv,
  dolomiteInterestSincePreviousProv,
  dolomiteLiqAtBlockPriceProv,
  type DolomiteLiqPriceSource,
  dolomiteLiqLegValueProv,
  dolomiteLiqPremiumProv,
  dolomiteLiqSpreadRefProv,
  dolomiteEventPriceProv,
  type DolomiteCoords,
} from "@/lib/dolomite/event-provenance";
import type { DolomiteEvent } from "@/lib/dolomite/explainer-clauses";
import { dolomiteBalanceAction } from "@/lib/dolomite/balance-action";
import { pillPriceChips, useCTokenLedgerCells } from "@/components/shared/ctoken-event-ledger";
import {
  decimalSub,
  formatNumber,
  formatExact,
  formatExactDecimal,
  formatUnitsExact,
  formatUsdValue,
} from "@/lib/utils/format";
import { formatCompact } from "@/lib/shared/format-compact";
import { priceText } from "@/lib/shared/shown-usd";
import { healthFactorProse } from "@/lib/shared/health-factor-text";

export interface DolomiteCellsInput {
  ctx: DolomiteContext;
  txHash?: string;
  blockNumber?: number;
  wallet?: string;
  /** This row's own event (for log-index pairing) + its same-tx siblings. */
  event?: DolomiteEvent;
  siblings?: DolomiteEvent[];
  /** The page's uint256 account number (decimal STRING) — names the
   *  liquidated account on borrower-side legs for the spread read. */
  accountNumber?: string;
}

const fmt = (human?: string): string => (human == null ? "—" : formatNumber(Math.abs(Number(human))));

/** The log index buried in the row's id (`action:txhash:logindex:leg` from the
 *  MV's event_key, `tx-logindex-leg` on the fallback) — the pairing key that
 *  keeps two liquidations in one tx from swapping legs. */
function legLogIndex(id: string): string | null {
  const m = /[:-](\d+)[:-][a-z_]+$/.exec(id);
  return m ? m[1] : null;
}

/** The other leg of the SAME LogLiquidate: same tx, same log index. */
function pairedLeg(
  self: DolomiteEvent,
  siblings: DolomiteEvent[],
  wantedType: DolomiteContext["eventType"],
): DolomiteEvent | undefined {
  const logIndex = legLogIndex(self.id);
  if (logIndex == null) return undefined;
  return siblings.find(
    (s) =>
      s !== self &&
      s.txHash === self.txHash &&
      s.context.data.eventType === wantedType &&
      legLogIndex(s.id) === logIndex,
  );
}

interface AtBlockPrices {
  heldPriceRaw: string;
  owedPriceRaw: string;
  spreadRaw: string | null;
  /** The spread's parts at the same block (Decimal.D256 strings). */
  baseSpreadRaw: string | null;
  heldSpreadPremiumRaw: string | null;
  owedSpreadPremiumRaw: string | null;
  overrideSpreadRaw: string | null;
  /** The account's health at the end of the previous block. */
  healthBefore: number | null;
  /** Where each leg's price came from. */
  heldSource: DolomiteLiqPriceSource;
  owedSource: DolomiteLiqPriceSource;
}

/** A leg's price source from the route's answer: rails-server names the
 *  transaction or the chain, per leg where it says; the web's own read is the chain. */
function legSourceOf(d: Record<string, unknown>, leg: "held" | "owed"): DolomiteLiqPriceSource {
  if (d.readBy !== "rails-server") return "chain";
  const named = d[`${leg}PriceSource`] ?? (d.priceSource === "mixed" ? null : d.priceSource);
  return named === "transaction" ? "transaction" : named === "chain" ? "server-chain" : "unnamed";
}

const liqPrices = pageRead<AtBlockPrices>(
  fetchParsed((body) => {
    const d = body as Record<string, unknown>;
    if (typeof d.heldPriceRaw !== "string" || typeof d.owedPriceRaw !== "string") return null;
    const text = (v: unknown) => (typeof v === "string" ? v : null);
    return {
      heldPriceRaw: d.heldPriceRaw,
      owedPriceRaw: d.owedPriceRaw,
      spreadRaw: text(d.spreadRaw),
      baseSpreadRaw: text(d.baseSpreadRaw),
      heldSpreadPremiumRaw: text(d.heldSpreadPremiumRaw),
      owedSpreadPremiumRaw: text(d.owedSpreadPremiumRaw),
      overrideSpreadRaw: text(d.overrideSpreadRaw),
      healthBefore: typeof d.healthBefore === "number" ? d.healthBefore : null,
      heldSource: legSourceOf(d, "held"),
      owedSource: legSourceOf(d, "owed"),
    };
  }),
);

/** The at-block reads for an open liquidation card, none on a fixture page.
 *  `undefined` while loading or after a miss: the card renders without the
 *  forensics block, which is the safe state. */
function useLiqPricesAtBlock(
  enabled: boolean,
  blockNumber: number | undefined,
  heldMarketId: number | undefined,
  owedMarketId: number | undefined,
  liquidAccount: { owner: string; number: string } | undefined,
): AtBlockPrices | undefined {
  const acct = liquidAccount ? `&owner=${liquidAccount.owner}&account=${liquidAccount.number}` : "";
  const read = usePageRead(
    liqPrices,
    !enabled || blockNumber == null || heldMarketId == null || owedMarketId == null
      ? null
      : `/api/chain/dolomite/liq-price?block=${blockNumber}&held=${heldMarketId}&owed=${owedMarketId}${acct}`,
    false,
    CARD_READS.dolomitePrices,
  );
  return read.status === "ok" ? read.value : undefined;
}

/** A leg's context is usable for valuation only when the proxy resolved its
 *  market identity — the unresolved fallback renders RAW integers under a
 *  "market #N" symbol, and valuing those would mis-state the leg. */
function legResolved(ctx: DolomiteContext): boolean {
  return ctx.raw?.weiDelta != null && !/^market #/.test(ctx.marketSymbol);
}

/** An oracle price (Monetary.Price, scaled 1e(36 − decimals)) at its full
 *  precision, trailing zeros trimmed: no float in the path. */
function fullPrice(raw: string, decimals: number): string {
  return formatExactDecimal(formatUnitsExact(raw, 36 - decimals));
}

/** A price pill's note: where its price came from. */
function liqPriceNote(src: DolomiteLiqPriceSource, block: number | undefined): string {
  if (src === "transaction") return "logged in this transaction";
  return block != null ? `oracle at block ${block.toLocaleString("en-US")}` : "oracle";
}

/** The valued two-leg breakdown — both legs of one LogLiquidate at the
 *  block's own prices. Undefined until the archive read lands. */
function buildDolomiteLiqForensics(
  held: DolomiteContext,
  owed: DolomiteContext,
  coords: DolomiteCoords,
  atBlock: AtBlockPrices | undefined,
): LiquidationForensicsProps | undefined {
  if (atBlock == null || !legResolved(held) || !legResolved(owed)) return undefined;
  // wei × price ÷ 1e36 — Monetary.Price is scaled 1e(36 − decimals), so the
  // token decimals cancel and the raw integers value exactly.
  const seizedUsd = (Math.abs(Number(held.raw!.weiDelta)) * Number(atBlock.heldPriceRaw)) / 1e36;
  const clearedUsd = (Math.abs(Number(owed.raw!.weiDelta)) * Number(atBlock.owedPriceRaw)) / 1e36;
  if (!Number.isFinite(seizedUsd) || !Number.isFinite(clearedUsd) || seizedUsd <= 0 || clearedUsd <= 0)
    return undefined;

  const heldPrice = Number(atBlock.heldPriceRaw) / 10 ** (36 - held.decimals);
  const owedPrice = Number(atBlock.owedPriceRaw) / 10 ** (36 - owed.decimals);
  // The pills print the oracle's whole figure (trailing zeros trimmed), so
  // amount × the printed price gives the printed dollars to the cent.
  const heldPriceText = fullPrice(atBlock.heldPriceRaw, held.decimals);
  const owedPriceText = fullPrice(atBlock.owedPriceRaw, owed.decimals);
  const spread = atBlock.spreadRaw != null ? Number(atBlock.spreadRaw) / 1e18 : null;

  return {
    seized: {
      symbol: held.marketSymbol,
      usd: seizedUsd,
      usdProv: dolomiteLiqLegValueProv(
        "seized collateral",
        held.marketSymbol,
        coords,
        { amount: `${fmt(held.weiDelta)} ${held.marketSymbol}`, price: heldPriceText },
        atBlock.heldSource,
      ),
    },
    cleared: {
      symbol: owed.marketSymbol,
      usd: clearedUsd,
      usdProv: dolomiteLiqLegValueProv(
        "cleared debt",
        owed.marketSymbol,
        coords,
        { amount: `${fmt(owed.weiDelta)} ${owed.marketSymbol}`, price: owedPriceText },
        atBlock.owedSource,
      ),
    },
    premium: seizedUsd / clearedUsd - 1,
    premiumLabel: "Seized over cleared",
    premiumProv: dolomiteLiqPremiumProv(coords, {
      seizedUsd: formatUsdValue(seizedUsd),
      clearedUsd: formatUsdValue(clearedUsd),
    }),
    ...(spread != null && spread > 0
      ? {
          premiumReference: {
            label: "Liquidation spread",
            value: `+${(spread * 100).toFixed(2)}%`,
            prov: dolomiteLiqSpreadRefProv(coords, {
              heldSym: held.marketSymbol,
              owedSym: owed.marketSymbol,
            }),
          },
        }
      : {}),
    pricePills: [
      {
        symbol: held.marketSymbol,
        priceUsd: heldPrice,
        display: heldPriceText,
        address: held.marketToken,
        priceProv: dolomiteLiqAtBlockPriceProv(held.marketSymbol, coords, atBlock.heldPriceRaw, atBlock.heldSource),
        note: liqPriceNote(atBlock.heldSource, coords.blockNumber),
      },
      {
        symbol: owed.marketSymbol,
        priceUsd: owedPrice,
        display: owedPriceText,
        address: owed.marketToken,
        priceProv: dolomiteLiqAtBlockPriceProv(owed.marketSymbol, coords, atBlock.owedPriceRaw, atBlock.owedSource),
        note: liqPriceNote(atBlock.owedSource, coords.blockNumber),
      },
    ],
    format: { value: formatUsdValue, price: formatDolomitePrice },
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "7 Aug" (UTC), with the year when it differs from the row's. */
function sinceDate(ts: number, rowTs: number | undefined): string {
  const d = new Date(ts * 1000);
  const sameYear = rowTs != null && new Date(rowTs * 1000).getUTCFullYear() === d.getUTCFullYear();
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${sameYear ? "" : ` ${d.getUTCFullYear()}`}`;
}

const pctOf = (raw: string | null): number | null => (raw == null ? null : Number(raw) / 1e18);
const pctText = (f: number): string => `${Number((f * 100).toFixed(2))}%`;

/** Where the liquidation spread comes from, and why the liquidator repaid
 *  the share it did, in words, from the at-block reads. */
function liquidationNotes(
  held: DolomiteContext,
  owed: DolomiteContext,
  atBlock: AtBlockPrices,
  repaidShare: number | null,
): string[] {
  const out: string[] = [];
  const spread = pctOf(atBlock.spreadRaw);
  const base = pctOf(atBlock.baseSpreadRaw);
  const hp = pctOf(atBlock.heldSpreadPremiumRaw);
  const op = pctOf(atBlock.owedSpreadPremiumRaw);
  const override = pctOf(atBlock.overrideSpreadRaw);
  if (spread != null && override != null) {
    out.push(
      `The liquidation spread was ${pctText(spread)}: this account carries a risk override that sets its own spread, in place of the ${base != null ? `${pctText(base)} base spread and ` : ""}market premiums.`,
    );
  } else if (spread != null && base != null && hp != null && op != null) {
    const parts = [
      hp > 0 ? `(1 + ${pctText(hp)} ${held.marketSymbol} spread premium)` : null,
      op > 0 ? `(1 + ${pctText(op)} ${owed.marketSymbol} spread premium)` : null,
    ].filter(Boolean);
    out.push(
      parts.length > 0
        ? `The liquidation spread was ${pctText(spread)}: Dolomite's ${pctText(base)} base spread × ${parts.join(" × ")}. Each market can carry a spread premium, and the seized collateral is worth the repaid debt plus this spread.`
        : `The liquidation spread was ${pctText(spread)}, Dolomite's base spread: neither ${held.marketSymbol} nor ${owed.marketSymbol} carries a spread premium.`,
    );
  }
  const h = atBlock.healthBefore;
  if (repaidShare != null) {
    const half = Math.abs(repaidShare - 0.5) < 0.005;
    const all = repaidShare > 0.995;
    const hText =
      h != null ? ` The account's health factor at the end of the previous block was ${healthFactorProse(h)}.` : "";
    if (half)
      out.push(
        `The liquidator repaid half the debt. Dolomite sets that share: when an account's health factor is 0.95 or above and its collateral market allows partial liquidation, a liquidation clears 50% of the debt instead of all of it.${hText}`,
      );
    else if (all)
      out.push(
        `The liquidator repaid the whole debt. Dolomite clears all of it when the health factor is below 0.95 or the collateral market does not allow partial liquidation.${hText}`,
      );
    else
      out.push(
        `The liquidator repaid ${(repaidShare * 100).toFixed(1)}% of the debt, less than the protocol's cap: the liquidator chose the amount, or the collateral ran out.${hText}`,
      );
  }
  return out;
}

/** A transfer's other account, linked to its page: a LinkedValue (anatomy
 *  L14) whose tooltip names the page, "Borrow Position #1 of 0x12…34 →". */
export function OtherAccountLink({
  other,
  sameWallet,
}: {
  other: { owner: string; number: string };
  sameWallet: boolean;
}) {
  const text = otherAccountName(other.number);
  const of = sameWallet ? "" : ` of ${other.owner.slice(0, 6)}…${other.owner.slice(-4)}`;
  return (
    <LinkedValue
      href={`/ethereum/dolomite/${other.owner}/${other.number}`}
      tip={`${accountLabel(other.number)}${of} →`}
      label={text}
      className="font-medium text-foreground"
    >
      {text}
    </LinkedValue>
  );
}

/** The card's cells, ledgers, notes and prices. */
export function useDolomiteCells({
  ctx,
  txHash,
  blockNumber,
  wallet,
  event,
  siblings,
  accountNumber,
  opened,
}: DolomiteCellsInput & {
  /** The card is open: a liquidation's prices at its block are read. */
  opened: boolean;
}): { cells: EventCells; ledgers: EventCardLedgers; notes: ReactNode; prices: EventPriceChip[] } {
  const coords: DolomiteCoords = {
    txHash,
    blockNumber,
    owner: wallet,
    accountNumber: undefined,
    marketId: ctx.marketId,
  };
  const sym = ctx.marketSymbol;

  // The narrating legs of a liquidation carry the forensics block: the
  // borrower's debt leg (`liquidation`, its held sibling is `seize_out`) and
  // the liquidator's collateral leg (`seize_in`, its owed sibling is
  // `liquidation_payout`).
  const pair =
    event != null && siblings != null
      ? ctx.eventType === "liquidation"
        ? { held: pairedLeg(event, siblings, "seize_out")?.context.data, owed: ctx }
        : ctx.eventType === "seize_in"
          ? { held: ctx, owed: pairedLeg(event, siblings, "liquidation_payout")?.context.data }
          : undefined
      : undefined;
  const bothLegs = pair?.held != null && pair?.owed != null ? { held: pair.held, owed: pair.owed } : undefined;
  const canValue = bothLegs != null && legResolved(bothLegs.held) && legResolved(bothLegs.owed);
  // The LIQUIDATED account, for the account-aware spread read (an override
  // account is seized at its own spread): on the borrower's page it is the
  // page's account; on the liquidator's page it is the held leg's
  // counterparty.
  const liquidAccount =
    ctx.eventType === "liquidation"
      ? wallet != null && accountNumber != null
        ? { owner: wallet, number: accountNumber }
        : undefined
      : bothLegs?.held.counterparty != null && bothLegs.held.counterpartyAccountNumber != null
        ? { owner: bothLegs.held.counterparty, number: bothLegs.held.counterpartyAccountNumber }
        : undefined;
  const fixture = usePageFixture() != null;
  const atBlock = useLiqPricesAtBlock(
    opened && canValue && !fixture,
    blockNumber,
    bothLegs?.held.marketId,
    bothLegs?.owed.marketId,
    liquidAccount,
  );
  const forensics =
    bothLegs != null ? buildDolomiteLiqForensics(bothLegs.held, bothLegs.owed, coords, atBlock) : undefined;
  // The share of the debt the liquidation repaid, from the debt leg's own
  // balance before (the borrower's page only: the liquidator's page does not
  // hold the borrower's balance).
  const repaidShare =
    ctx.eventType === "liquidation" && ctx.balanceBefore != null && ctx.weiDelta != null
      ? Math.abs(Number(ctx.weiDelta)) / Math.abs(Number(ctx.balanceBefore)) || null
      : null;
  // A protocol call moves no balance and has no account cells.
  const account = useCTokenLedgerCells(event?.id ?? "", event?.timestamp ?? 0);
  const ledgerCells = event != null && ctx.eventType !== "call" ? account.cells : [];
  const liqNotes =
    forensics && bothLegs && atBlock ? liquidationNotes(bothLegs.held, bothLegs.owed, atBlock, repaidShare) : [];

  // The lane states the token balance the core held: par × the market's index
  // at the block (a negative balance IS debt). A payload without the index
  // falls back to the par axis, labelled "· par".
  const onChain = ctx.balanceAfter != null;
  const label = ctx.side === "debt" ? (onChain ? "Debt" : "Debt · par") : onChain ? "Balance" : "Balance · par";

  // Transition: before = the previous emitted absolute at this block's index
  // (or the bare par), change = after − before. Undefined on a zero change.
  let transition: ChainTruthTransition | undefined;
  const afterN = Number(onChain ? ctx.balanceAfter : ctx.parAfter);
  const beforeRaw = onChain ? ctx.balanceBefore : ctx.parBefore;
  const beforeN = beforeRaw != null ? Number(beforeRaw) : null;
  if ((onChain || ctx.parAfter != null) && beforeN != null && Number.isFinite(afterN) && Number.isFinite(beforeN)) {
    // A debt stays below zero on both ends: the lane states magnitudes, so the
    // before reads as the after does and a debt that rose changes by "+".
    const owed = beforeN <= 0 && afterN <= 0 && (beforeN < 0 || afterN < 0);
    const b = owed ? Math.abs(beforeN) : beforeN;
    const changeN = owed ? Math.abs(afterN) - b : afterN - beforeN;
    if (changeN !== 0) {
      const sign = changeN >= 0 ? "+" : "−";
      // The exact figures come from the decimal strings, so the tip carries
      // the same digits as the card's; the float path is the fallback.
      const mag = (v: string): string => v.replace(/^-/, "");
      const afterRaw = onChain ? ctx.balanceAfter : ctx.parAfter;
      const beforeStr = beforeRaw != null ? (owed ? mag(beforeRaw) : beforeRaw) : null;
      const changeStr =
        beforeRaw != null && afterRaw != null
          ? owed
            ? decimalSub(mag(afterRaw), mag(beforeRaw))
            : decimalSub(afterRaw, beforeRaw)
          : null;
      const ends = {
        after: owed && afterRaw != null ? mag(afterRaw) : (afterRaw ?? String(afterN)),
        before: beforeStr ?? String(b),
      };
      transition = {
        before: formatCompact(b),
        beforeExact: beforeStr != null && /^-?\d/.test(beforeStr) ? formatExactDecimal(beforeStr) : formatExact(b),
        beforeProv: onChain
          ? balanceBeforeProv(sym, coords, { after: ends.after, change: changeStr ?? String(changeN) })
          : parBeforeProv(sym, coords, ctx.raw?.parBefore),
        change: `${sign}${formatCompact(Math.abs(changeN))}`,
        changeExact: `${sign}${changeStr != null ? formatExactDecimal(mag(changeStr)) : formatExact(Math.abs(changeN))}`,
        changeProv: onChain ? balanceChangeProv(sym, coords, ends) : parDeltaProv(sym, coords, ends),
      };
    }
  }

  const statCells = useStatCells([
    {
      label,
      value: fmt(onChain ? ctx.balanceAfter : ctx.parAfter),
      symbol: sym,
      address: ctx.marketToken,
      prov: onChain ? balanceAfterProv(sym, coords) : parAfterProv(sym, coords, ctx.raw?.parAfter),
      transition,
      ...(ctx.interestSincePrevious
        ? {
            interestSincePrevious: {
              value: ctx.interestSincePrevious,
              prov: dolomiteInterestSincePreviousProv(sym, coords),
              ...(ctx.interestRate != null
                ? {
                    after: `, about ${(ctx.interestRate.apr * 100).toFixed(2)}% a year since ${sinceDate(ctx.interestRate.sinceTimestamp, event?.timestamp)}`,
                  }
                : {}),
            },
          }
        : {}),
    },
  ] satisfies ChainTruthStat[]);

  // A transfer's other side: the account number it came from or went to,
  // linked to that account's own page.
  const isTransfer = ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out";
  const other =
    isTransfer && ctx.counterparty != null && ctx.counterpartyAccountNumber != null
      ? { owner: ctx.counterparty, number: ctx.counterpartyAccountNumber }
      : null;
  const sameWallet = other != null && wallet != null && other.owner === wallet.toLowerCase();
  // A transfer that moved a debt names the act first, as the Borrow and Repay
  // rows do.
  const debtAct = isTransfer ? dolomiteBalanceAction(ctx) : null;
  const movedAmount = ctx.weiDelta != null ? `${fmt(ctx.weiDelta)} ${sym}` : sym;
  const lead =
    debtAct === "sent_borrow"
      ? `Borrowed ${movedAmount} into`
      : debtAct === "received_repay"
        ? `Repaid with ${movedAmount} from`
        : ctx.eventType === "transfer_in"
          ? "Came from"
          : "Went to";

  // The price row: the liquidation's two legs at the block, else the
  // market's price at this event.
  const prices: EventPriceChip[] = forensics
    ? pillPriceChips(forensics.pricePills, "Dolomite", priceText)
    : ctx.oraclePrice && ctx.oraclePrice.usd > 0
      ? [
          {
            symbol: sym,
            usd: ctx.oraclePrice.usd,
            address: ctx.marketToken,
            info: dolomiteEventPriceProv(sym, coords, ctx.oraclePrice.raw),
            title: `${sym} price at this event: Dolomite's oracle`,
          },
        ]
      : [];

  const notes = (
    <>
      {other && (
        <p className="mt-2 px-5 text-xs text-rb-500" data-dolomite-other-account="">
          {lead} <OtherAccountLink other={other} sameWallet={sameWallet} />
          {sameWallet ? " of this wallet" : ` of ${other.owner.slice(0, 6)}…${other.owner.slice(-4)}`}, inside Dolomite:
          no tokens left the protocol.
        </p>
      )}
      {forensics && <LiquidationForensics {...forensics} pricePills={[]} />}
      {liqNotes.length > 0 && (
        <div className="mt-2 space-y-1 px-5 text-xs text-rb-500" data-dolomite-liq-notes="">
          {liqNotes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
    </>
  );
  return {
    cells: [...ledgerCells, ...statCells],
    ledgers: ledgerCells.length > 0 ? account.ledgers : { none: "A protocol call moves no balance.", standard: "S129" },
    notes,
    prices,
  };
}
