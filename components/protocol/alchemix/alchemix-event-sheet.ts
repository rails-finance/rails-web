// The Alchemist's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330), from
// the `getCDP` reading at the event's block and the reading at the previous
// event on the timeline (lib/alchemix/readings-before): the figures the cells
// state (alchemix-state-at-block.tsx), laid out as the shared sheet
// (components/shared/event-sheet.tsx).
//
// Collateral is the vault shares, valued in the asset underneath at the share
// price read with each reading; on a dollar line the underlying's price now,
// the one dollar price the page holds, puts it in dollars. Debt is the
// synthetic, at its $1 face on a dollar line. The carry layer: each side's
// figure at the previous event, the vault's yield on the shares since then,
// and the figure before this event. Debt moves only at the position's
// events and the line's redemptions, each an event on this timeline, so the
// self-repayment is a redemption card's debt row and the debt carries no
// interest row. Risk: the LTV and how far the collateral's worth can fall
// before the liquidation threshold. Limits: what can still be minted; the max
// LTV and the liquidation threshold, read at the page's latest block, as
// parameters. Each is one over the Alchemist's getter (lib/alchemix/ltv.ts).
//
// A block with no stated reading has no sheet (the cells draw the reading in
// force, or say why there is none). With no reading before, only the log's
// amounts on deposit, withdraw, mint and burn make the event's rows.

import { wholeBlock } from "@/components/shared/whole-block";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { fallText } from "@/lib/shared/price-fall";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import {
  SHEET_NO_USD,
  SHEET_WORDS,
  sheetUsd,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import { fmtPositionAmount } from "@/components/shared/position-row";
import { formatExact, formatUnitsExact, numberText } from "@/lib/utils/format";
import type { AlchemixStateAtBlockFromReading } from "@/lib/shared/types/event-shape";
import type { AlchemistEvent } from "@/lib/alchemix/explainer-clauses";
import {
  carriedReadingProv,
  emittedAmountProv,
  lineRatioProv,
  readingChangeProv,
  readingCollateralValueProv,
  readingLtvProv,
  stateAtBlockFromReadingProv,
  thresholdRow,
  type AlchemixCoords,
} from "@/lib/alchemix/event-provenance";
import {
  readingCollateralisationRaw,
  type AlchemixLineRatios,
  type AlchemixReading,
  type AlchemixUnderlyingUnit,
} from "@/lib/alchemix/readings-before";
import { SELF_LIQUIDATION_LABEL } from "./alchemix-event-header";
import { ltvExact, ltvOfCollateralization, ltvPct, ltvPrint } from "@/lib/alchemix/ltv";
import { shownUsd } from "@/lib/shared/shown-usd";
import { faceParts } from "@/lib/shared/sheet-usd-rows";
import { ALCHEMIX_EVENT_NOTES } from "@/lib/alchemix/receipt-notes";
import { printCount } from "@/lib/shared/plural";

const WORDS = {
  ltv: "LTV",
  fall: "Collateral can fall",
  fall_caption: "Before liquidation, if the debt’s value holds.",
  borrowable: "Still borrowable",
  max_ltv: "Max LTV",
  liq_threshold: "Liquidation threshold",
  earmarked: "Earmarked",
  /** A group sums it under the same words. */
  yield: (under: string) => `Vault yield, in ${under}`,
  block_events: "This block’s events",
  no_debt: "No debt",
  closed: "Closed",
  liquidatable: "At or above the liquidation threshold",
  no_price: "No share price at this block",
  unread: "Not read on this page",
};

/** Each row's read-more: what the figure is and where it is read. */
const TIPS = {
  coll_event:
    "The vault shares this event added or took: the Alchemist's reading of the position at this block less its reading at the previous event, valued at the share price read at this block.",
  coll_redemption:
    "The vault shares the redemption took from this position to pay the debt it cleared, the market's fee included: the reading at the previous event less the reading at this block.",
  coll_log: "The vault shares the log states this transaction deposited or withdrew.",
  debt_event: (sym: string, face: boolean) =>
    `The ${sym} this event added or cleared: the Alchemist's reading of the position at this block less its reading at the previous event${face ? `, at the ${sym}'s $1 face` : ""}.`,
  debt_redemption:
    "The debt the redemption cleared from this position, the Alchemist's self-repayment, paid with the position's vault shares: the reading at the previous event less the reading at this block.",
  debt_log: (sym: string) => `The ${sym} the log states this transaction minted or burned.`,
  block: (n: number) =>
    `This block holds ${printCount(n)} of this position's events and one reading covers them all, so the figure is their change together.`,
  last_coll:
    "The vault shares held once the previous event on this timeline had run, valued at the share price read at that block.",
  yield: (under: string) =>
    `What the vault earned on those shares since the previous event, in ${under}: the shares times the rise in the share price between the two readings.`,
  before_coll:
    "The vault shares held just before this event, from the reading at the previous event, valued at the share price read at this block.",
  over_transfer: (block: number) =>
    ` The previous event, a transfer, moved neither debt nor collateral: the reading at block ${block} holds after it.`,
  last_debt: "The debt once the previous event on this timeline had run, read from the Alchemist at that block.",
  before_debt:
    "The debt just before this event: debt moves only at the position's events and the market's redemptions, each an event on this timeline, so it is the reading at the previous event.",
  earmarked:
    "Earmarked debt: the part of the debt set aside to be repaid by the market's redemptions, read from the Alchemist at this block; a redemption pays it down.",
  coll_total: (under: string) =>
    `The vault shares held after this event, and their worth in ${under} at the share price read at this block.`,
  debt_total: (sym: string, face: boolean) =>
    `The debt after this event, read from the Alchemist at this block${face ? `, at the ${sym}'s $1 face` : ""}.`,
  ltv: (under: string) =>
    `The debt as a share of the collateral's worth after this event, both counted in ${under} at the share price read at this block.`,
  fall: "How far the collateral's worth can fall, the debt held, before the position reaches the liquidation threshold: one less the LTV over the liquidation threshold.",
  borrowable:
    "What the position could still mint after this event before it reaches its max LTV: the collateral's worth times the max LTV, less the debt.",
  max_ltv:
    "The most the position may borrow against its collateral's worth: one over the Alchemist's minimumCollateralization.",
  liq_threshold:
    "The LTV at or above which anyone may liquidate the position: one over the Alchemist's collateralizationLowerBound.",
};

const ONE_WEI = BigInt(1);
const ZERO = BigInt(0);
const DECIMALS = 18;

const units = (raw: string | bigint) => Number(raw) / 10 ** DECIMALS;
const abs = (v: bigint) => (v < ZERO ? -v : v);
const signedAmount = (v: bigint) => `${v < ZERO ? "−" : ""}${fmtPositionAmount(units(abs(v)))}`;
const signedExact = (v: bigint) => `${v < ZERO ? "−" : "+"}${formatUnitsExact(abs(v).toString(), DECIMALS)}`;
const pts = (a: number) => `${a.toFixed(2)} pts`;
const fallShown = (n: number) => (n < 10 ? `${n.toFixed(1)}%` : fallText(n / 100));

/** What a figure became since the previous event: after less after then. */
const sinceProv = (what: string, after: string, before: string): Provenance => ({
  kind: "derived",
  words: ALCHEMIX_EVENT_NOTES.sinceLast,
  summary: `${what} since the previous event. The figure at this event's reading, less the figure at the previous event's reading.`,
  formula: "after − after the previous event",
  inputs: [
    { label: "after this event", value: after, kind: "derived", step: true },
    { label: "after the previous event", value: before, kind: "derived", step: true },
  ],
});

/** A figure that needs a reading at the event before, where the last event that
 *  may have moved the position has none. */
const notRead = (what: string, block: number): SheetRow["amount"] => ({
  text: NO_FIGURE,
  info: {
    kind: "derived",
    words: ALCHEMIX_EVENT_NOTES.notRead,
    summary: `${what}. Not stated: the page has no reading for the event at block ${block}.`,
  },
});

/** A synthetic amount at its $1 face. */
const faceProv = (what: string, sym: string, amount: string): Provenance => ({
  kind: "chain-derived",
  words: ALCHEMIX_EVENT_NOTES.atFace,
  summary: `${what}, in US dollars. The ${sym} at its $1 face.`,
  formula: "amount × $1",
  inputs: [{ label: "amount", value: `${amount} ${sym}`, kind: "chain" }],
});

/** The vault's yield on the shares held between two readings. */
const yieldProv = (
  shares: string,
  mytSymbol: string,
  from: { block: number; price: number },
  at: { block: number; price: number },
  under: string,
  coords: AlchemixCoords,
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  words: ALCHEMIX_EVENT_NOTES.vaultYield,
  summary: `Yield since the previous event. The ${mytSymbol} held at the previous event times the rise in the share price between block ${from.block} and block ${at.block}, in ${under}.`,
  contract: { name: "Alchemist V3", address: coords.emitter },
  via: `getCDP(${coords.tokenId}) and convertToAssets(1e18) at blocks ${from.block} and ${at.block}`,
  formula: "shares × (share price now − share price then)",
  verify: { kind: "recompute", text: "Recompute it from the shares and the two share prices" },
  source: { block: at.block },
  inputs: [
    { label: "shares", value: `${shares} ${mytSymbol}`, kind: "chain", note: `read at block ${from.block}` },
    { label: "share price then", value: `${from.price} ${under}`, kind: "chain", note: `block ${from.block}` },
    { label: "share price now", value: `${at.price} ${under}`, kind: "chain", note: `block ${at.block}` },
  ],
});

/** A figure from this reading's LTV and the line's threshold read at the
 *  page's block. */
const thresholdDerivedProv = (
  what: string,
  words: ReceiptNote,
  formula: string,
  atBlock: number,
  ltv: number,
  ratios: AlchemixLineRatios,
  coords: AlchemixCoords,
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  words,
  summary: `${what}. This position's LTV at block ${atBlock} against the market's liquidation threshold read at block ${ratios.asOfBlock}.`,
  contract: { name: "Alchemist V3", address: coords.emitter },
  via: `getCDP(${coords.tokenId}) and the share price at block ${atBlock}; collateralizationLowerBound() at block ${ratios.asOfBlock}`,
  formula,
  verify: { kind: "recompute", text: "Recompute it from the LTV and the market's liquidation threshold" },
  source: { block: atBlock },
  inputs: [
    {
      label: "LTV",
      value: ltvExact(ltv),
      kind: "chain-derived",
      note: "debt ÷ (collateral × share price), to 4 decimal places",
    },
    {
      label: "collateralizationLowerBound",
      value: ratios.lowerBoundRaw,
      kind: "chain",
      note: `read at block ${ratios.asOfBlock}; 1e18 is 100%`,
    },
    thresholdRow(ratios.lowerBoundRaw),
  ],
});

const COLL_TYPES = new Set([
  "deposit",
  "withdraw",
  "repay",
  "force_repay",
  "self_liquidated",
  "liquidated",
  "redemption",
  "batch_liquidated",
  "repayment_fee",
  "fee_shortfall",
]);
const DEBT_TYPES = new Set([
  "mint",
  "burn",
  "repay",
  "force_repay",
  "self_liquidated",
  "liquidated",
  "redemption",
  "batch_liquidated",
]);
/** The kinds whose log alone states the event's rows, with no reading before. */
const LOG_TYPES = new Set(["deposit", "withdraw", "mint", "burn", "transfer"]);

const legWord = (leg: AlchemistEvent) =>
  leg.context.data.eventType === "self_liquidated" ? SELF_LIQUIDATION_LABEL : leg.actionLabel;

/** The event's word for one side's row: every leg that moves that side. */
function sideWord(legs: AlchemistEvent[], types: Set<string>): string {
  const words = [...new Set(legs.filter((l) => types.has(l.context.data.eventType)).map(legWord))];
  return words.length > 0 ? words.join(" · ") : WORDS.block_events;
}

export interface AlchemixSheetArgs {
  legs: AlchemistEvent[];
  state: AlchemixStateAtBlockFromReading | undefined;
  before: AlchemixReading | null;
  mytSymbol: string;
  syntheticSymbol: string;
  /** The synthetic's contract, where a leg's flows carry it. */
  syntheticAddress?: string;
  unit: AlchemixUnderlyingUnit | null;
  ratios: AlchemixLineRatios | null;
  coords: AlchemixCoords;
}

/** The balances the sheet states: the block's reading, where it is stated and
 *  so is the one before, or the event's log alone says what moved. */
export function alchemixStated(
  state: AlchemixStateAtBlockFromReading | undefined,
  before: AlchemixReading | null,
  kinds: readonly string[],
): { atBlock: number; collateralRaw: string; debtRaw: string } | null {
  if (state?.status !== "stated") return null;
  const { blockNumber: atBlock, collateralRaw, debtRaw } = state;
  if (atBlock == null || collateralRaw == null || debtRaw == null) return null;
  return before || kinds.every((k) => LOG_TYPES.has(k)) ? { atBlock, collateralRaw, debtRaw } : null;
}

/** The sheet, or undefined where the event has no balances to state. */
export function alchemixSheet({
  legs,
  state,
  before,
  mytSymbol,
  syntheticSymbol: sym,
  syntheticAddress,
  unit,
  ratios,
  coords,
}: AlchemixSheetArgs): EventSheet | undefined {
  const kinds = legs.map((l) => l.context.data.eventType);
  const stated = alchemixStated(state, before, kinds);
  if (!state || !stated) return undefined;
  const logsState = kinds.every((k) => LOG_TYPES.has(k));

  const { atBlock, collateralRaw, debtRaw } = stated;
  return sheetOnRead(() => {
    const legCount = legs.length;
    const beyond = state.positionEventsInBlock > legCount;
    const collAfter = BigInt(collateralRaw);
    const debtAfter = BigInt(debtRaw);
    const under = unit?.symbol ?? "the asset underneath";
    const dec = unit?.decimals ?? null;
    const spOf = (raw: string | null | undefined) => (raw != null && dec != null ? Number(raw) / 10 ** dec : null);
    const sp = spOf(state.sharePriceRaw);
    // A dollar line's synthetic stands at its $1 face, its debt in dollars to
    // the cent; the collateral states its worth in the underlying (no on-chain
    // dollar price is read for it, ui-jobs 743).
    const face = /^alusd/i.test(sym);
    const isRedemption = legs.some((l) => l.context.data.eventType === "redemption");
    const reading = (label: string, symbol: string, raw: string) =>
      stateAtBlockFromReadingProv(label, symbol, raw, atBlock, state.positionEventsInBlock, coords, DECIMALS);
    const spNote = sp != null ? `1 ${mytSymbol} = ${numberText(sp, { maximumFractionDigits: 6 })} ${under}` : undefined;
    const faceUsd = (what: string, raw: bigint) => {
      if (!face) return undefined;
      const cents = shownUsd(units(raw), 1);
      return { text: sheetUsd(cents), info: faceProv(what, sym, formatUnitsExact(raw.toString(), DECIMALS)), cents };
    };

    // A figure at the event before, with the reading it rests on.
    const prevProv = (label: string, symbol: string, raw: string) =>
      before!.transferAt != null
        ? carriedReadingProv(label, symbol, raw, before!.blockNumber, before!.transferAt, coords)
        : stateAtBlockFromReadingProv(label, symbol, raw, before!.blockNumber, 0, coords);
    const tipOver = before?.transferAt != null ? TIPS.over_transfer(before.blockNumber) : "";

    // ── The event's rows ──
    const collRows: SheetRow[] = [];
    const debtRows: SheetRow[] = [];
    if (before && before.collateralRaw != null && before.debtRaw != null) {
      const dColl = collAfter - BigInt(before.collateralRaw);
      const dDebt = debtAfter - BigInt(before.debtRaw);
      // One wei either way is getCDP's rounding.
      if (abs(dColl) > ONE_WEI)
        collRows.push({
          key: "event",
          label: sideWord(legs, COLL_TYPES),
          move: { word: sideWord(legs, COLL_TYPES), amount: units(dColl), own: true },
          note: spNote,
          amount: {
            text: signedAmount(dColl),
            symbol: mytSymbol,
            info: readingChangeProv("Collateral", mytSymbol, before.blockNumber, atBlock, coords, {
              before: `${formatUnitsExact(before.collateralRaw, DECIMALS)} ${mytSymbol}`,
              after: `${formatUnitsExact(collAfter.toString(), DECIMALS)} ${mytSymbol}`,
            }),
            value: signedExact(dColl),
          },
          tip:
            (beyond ? TIPS.block(state.positionEventsInBlock) : isRedemption ? TIPS.coll_redemption : TIPS.coll_event) +
            tipOver,
        });
      if (abs(dDebt) > ONE_WEI)
        debtRows.push({
          key: "event",
          label: sideWord(legs, DEBT_TYPES),
          move: { word: sideWord(legs, DEBT_TYPES), amount: units(dDebt), own: true },
          amount: {
            text: signedAmount(dDebt),
            symbol: sym,
            address: syntheticAddress,
            info: readingChangeProv("Debt", sym, before.blockNumber, atBlock, coords, {
              before: `${formatUnitsExact(before.debtRaw, DECIMALS)} ${sym}`,
              after: `${formatUnitsExact(debtAfter.toString(), DECIMALS)} ${sym}`,
            }),
            value: signedExact(dDebt),
          },
          usd: face
            ? {
                ...faceParts(units(dDebt)),
                info: faceProv("The debt this event moved", sym, formatUnitsExact(abs(dDebt).toString(), DECIMALS)),
              }
            : undefined,
          tip:
            (beyond
              ? TIPS.block(state.positionEventsInBlock)
              : isRedemption
                ? TIPS.debt_redemption
                : TIPS.debt_event(sym, face)) + tipOver,
        });
    } else if (before?.unread && !logsState) {
      const word = (types: Set<string>) => sideWord(legs, types);
      if (legs.some((l) => COLL_TYPES.has(l.context.data.eventType)))
        collRows.push({
          key: "event",
          label: word(COLL_TYPES),
          amount: notRead("What this event moved on the collateral", before.blockNumber),
          tip: isRedemption ? TIPS.coll_redemption : TIPS.coll_event,
        });
      if (legs.some((l) => DEBT_TYPES.has(l.context.data.eventType)))
        debtRows.push({
          key: "event",
          label: word(DEBT_TYPES),
          amount: notRead("What this event moved on the debt", before.blockNumber),
          tip: isRedemption ? TIPS.debt_redemption : TIPS.debt_event(sym, face),
        });
    } else {
      // No reading before: the log's amounts.
      for (const leg of legs) {
        const ctx = leg.context.data;
        const raw = ctx.raw.amount;
        if (raw == null || !/^\d+$/.test(raw) || BigInt(raw) === ZERO) continue;
        const v = BigInt(raw);
        const legCoords = { ...coords, event: ctx.eventType, txHash: leg.txHash, blockNumber: leg.blockNumber };
        if (ctx.eventType === "deposit" || ctx.eventType === "withdraw") {
          const signed = ctx.eventType === "withdraw" ? -v : v;
          collRows.push({
            key: `event-${collRows.length}`,
            label: legWord(leg),
            note: spNote,
            amount: {
              text: signedAmount(signed),
              symbol: mytSymbol,
              info: emittedAmountProv("amount", mytSymbol, raw, legCoords),
              value: signedExact(signed),
            },
            tip: TIPS.coll_log,
          });
        } else if (ctx.eventType === "mint" || ctx.eventType === "burn") {
          const signed = ctx.eventType === "burn" ? -v : v;
          debtRows.push({
            key: `event-${debtRows.length}`,
            label: legWord(leg),
            amount: {
              text: signedAmount(signed),
              symbol: sym,
              address: syntheticAddress,
              info: emittedAmountProv("amount", sym, raw, legCoords),
              value: signedExact(signed),
            },
            usd: face
              ? {
                  ...faceParts(units(signed)),
                  info: faceProv("The synthetic the log states", sym, formatUnitsExact(raw, DECIMALS)),
                }
              : undefined,
            tip: TIPS.debt_log(sym),
          });
        }
      }
    }

    // ── The carry layer, from the reading at the previous event ──
    const collCarry: SheetSide["carry"] = [];
    let collBefore: SheetRow | undefined;
    const debtCarry: SheetSide["carry"] = [];
    let debtBefore: SheetRow | undefined;
    if (before?.unread) {
      collCarry.push(
        {
          key: "last",
          label: SHEET_WORDS.last,
          amount: notRead("The collateral at the previous event", before.blockNumber),
          tip: TIPS.last_coll,
        },
        {
          key: "yield",
          label: WORDS.yield(under),
          amount: notRead("The vault's yield since the previous event", before.blockNumber),
          tip: TIPS.yield(under),
        },
      );
      debtCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: notRead("The debt at the previous event", before.blockNumber),
        tip: TIPS.last_debt,
      });
    } else if (before && before.collateralRaw != null && before.debtRaw != null) {
      const prevColl = BigInt(before.collateralRaw);
      const prevDebt = BigInt(before.debtRaw);
      const spThen = spOf(before.sharePriceRaw);
      const prevShares = formatUnitsExact(prevColl.toString(), DECIMALS);
      collCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: {
          text: fmtPositionAmount(units(prevColl)),
          symbol: mytSymbol,
          info: prevProv("Collateral", mytSymbol, before.collateralRaw),
          value: prevShares,
        },
        tip: TIPS.last_coll + tipOver,
      });
      const earned = spThen != null && sp != null && prevColl > ZERO ? units(prevColl) * (sp - spThen) : null;
      // Left out where the share price did not move between the two readings.
      if (earned != null && spThen != null && sp != null && earned !== 0 && unit) {
        collCarry.push({
          key: "yield",
          label: WORDS.yield(unit.symbol),
          amount: {
            text: fmtPositionAmount(earned),
            symbol: unit.symbol,
            info: yieldProv(
              prevShares,
              mytSymbol,
              { block: before.blockNumber, price: spThen },
              { block: atBlock, price: sp },
              unit.symbol,
              coords,
            ),
            // The shares × the rise, in the readings' integers.
            value: formatUnitsExact(
              (prevColl * (BigInt(state.sharePriceRaw!) - BigInt(before.sharePriceRaw!))).toString(),
              DECIMALS + dec!,
            ),
          },
          tip: TIPS.yield(unit.symbol),
        });
      }
      if (before.transferAt != null && prevColl > ZERO)
        collCarry.push({
          key: "yield",
          label: WORDS.yield(under),
          amount: {
            text: NO_FIGURE,
            info: {
              kind: "derived",
              words: ALCHEMIX_EVENT_NOTES.vaultYieldNone,
              summary: `The vault's yield since the previous event. Not stated: the page has no share price at that event, a transfer at block ${before.transferAt}.`,
            },
          },
          tip: TIPS.yield(under),
        });
      collBefore = {
        key: "before",
        label: SHEET_WORDS.before,
        note: spNote,
        amount: {
          text: fmtPositionAmount(units(prevColl)),
          symbol: mytSymbol,
          info: prevProv("Collateral", mytSymbol, before.collateralRaw),
          value: prevShares,
        },
        tip: TIPS.before_coll + tipOver,
      };
      const prevDebtExact = formatUnitsExact(prevDebt.toString(), DECIMALS);
      const prevDebtProv = prevProv("Debt", sym, before.debtRaw);
      debtCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: {
          text: fmtPositionAmount(units(prevDebt)),
          symbol: sym,
          address: syntheticAddress,
          info: prevDebtProv,
          value: prevDebtExact,
        },
        usd: faceUsd("Debt at the previous event", prevDebt),
        tip: TIPS.last_debt + tipOver,
      });
      debtBefore = {
        key: "before",
        label: SHEET_WORDS.before,
        amount: {
          text: fmtPositionAmount(units(prevDebt)),
          symbol: sym,
          address: syntheticAddress,
          info: prevDebtProv,
          value: prevDebtExact,
        },
        usd: faceUsd("Debt before this event", prevDebt),
        tip: TIPS.before_debt + tipOver,
      };
    }

    // ── Totals ──
    const collTotal: SheetSide["total"] =
      collAfter === ZERO
        ? SHEET_NO_USD
        : sp == null
          ? { none: WORDS.no_price }
          : {
              text: `${fmtPositionAmount(units(collAfter) * sp)} ${under}`,
              info: readingCollateralValueProv(
                collateralRaw,
                state.sharePriceRaw!,
                atBlock,
                dec!,
                mytSymbol,
                under,
                coords,
              ),
            };
    const debtTotal: SheetSide["total"] = !face
      ? SHEET_NO_USD
      : debtAfter === ZERO
        ? { text: "$0", cents: 0, info: reading("Debt", sym, debtRaw) }
        : {
            ...faceParts(units(debtAfter)),
            info: faceProv("Debt after this event", sym, formatUnitsExact(debtRaw, DECIMALS)),
          };

    // Earmarked: part of the debt, stated at this block alone (decisions/0032).
    const earmarked: SheetRow[] =
      state.earmarkedRaw != null && BigInt(state.earmarkedRaw) > ZERO
        ? [
            {
              key: "earmarked",
              label: WORDS.earmarked,
              amount: {
                text: fmtPositionAmount(units(state.earmarkedRaw)),
                symbol: sym,
                address: syntheticAddress,
                info: reading("Earmarked debt", sym, state.earmarkedRaw),
                value: formatUnitsExact(state.earmarkedRaw, DECIMALS),
              },
              usd: faceUsd("Earmarked debt", BigInt(state.earmarkedRaw)),
              tip: TIPS.earmarked,
            },
          ]
        : [];

    const sides: SheetSide[] = [
      {
        side: "collateral",
        icons: collAfter > ZERO || collRows.length > 0 ? [mytSymbol] : [],
        carry: collCarry,
        before: collCarry.length > 0 ? collBefore : undefined,
        rows: collRows,
        total: collTotal,
        totalAmount: {
          text: fmtPositionAmount(units(collAfter)),
          symbol: mytSymbol,
          info: reading("Collateral", mytSymbol, collateralRaw),
          value: formatUnitsExact(collateralRaw, DECIMALS),
        },
        totalTip: TIPS.coll_total(under),
      },
      {
        side: "debt",
        icons: debtAfter > ZERO || debtRows.length > 0 ? [sym] : [],
        carry: debtCarry,
        before: debtCarry.length > 0 ? debtBefore : undefined,
        rows: debtRows,
        assets: earmarked,
        total: debtTotal,
        totalAmount: {
          text: fmtPositionAmount(units(debtAfter)),
          symbol: sym,
          address: syntheticAddress,
          info: reading("Debt", sym, debtRaw),
          value: formatUnitsExact(debtRaw, DECIMALS),
        },
        totalTip: TIPS.debt_total(sym, face),
      },
    ];

    // ── Risk and Limits ──
    const ratioAfter = readingCollateralisationRaw(
      { collateralRaw, debtRaw, sharePriceRaw: state.sharePriceRaw ?? null },
      dec,
    );
    const ratioBefore = before ? readingCollateralisationRaw(before, dec) : null;
    const closed = collAfter === ZERO && debtAfter === ZERO;
    const noDebt = debtAfter === ZERO;
    const ltv = ltvOfCollateralization(ratioAfter);
    const ltvPrev = ltvOfCollateralization(ratioBefore);
    const ratioProv =
      ltv != null && unit
        ? readingLtvProv(collateralRaw, state.sharePriceRaw!, debtRaw, atBlock, unit.decimals, mytSymbol, under, coords)
        : null;
    const noneWhy = closed ? WORDS.closed : noDebt ? WORDS.no_debt : WORDS.no_price;

    const threshold = ratios ? ltvOfCollateralization(ratios.lowerBoundRaw) : null;
    const fallOf = (l: number | null) => (l != null && threshold != null ? (1 - l / threshold) * 100 : null);
    const fall = fallOf(ltv);
    const fallPrev = fallOf(ltvPrev);

    const risk: SheetStat[] = [
      {
        key: "ltv",
        label: WORDS.ltv,
        tip: TIPS.ltv(under),
        value:
          ltv != null && ratioProv ? { text: ltvPrint(ltv), value: ltvPrint(ltv), info: ratioProv } : { none: noneWhy },
        change:
          ltv != null && ltvPrev != null
            ? {
                text: changeText((ltv - ltvPrev) * 100, pts),
                info: sinceProv(
                  "LTV change, in percentage points",
                  `${formatExact(ltv * 100)}%`,
                  `${formatExact(ltvPrev * 100)}%`,
                ),
              }
            : null,
      },
      {
        key: "collateral-can-fall",
        label: WORDS.fall,
        tip: TIPS.fall,
        value:
          ltv == null
            ? { none: noneWhy }
            : !ratios
              ? { none: WORDS.unread }
              : fall != null && fall > 0
                ? {
                    text: fallShown(fall),
                    info: thresholdDerivedProv(
                      "Collateral can fall",
                      ALCHEMIX_EVENT_NOTES.canFall,
                      "1 − LTV ÷ liquidation threshold",
                      atBlock,
                      ltv,
                      ratios,
                      coords,
                    ),
                  }
                : { none: WORDS.liquidatable },
        change:
          fall != null && fall > 0 && fallPrev != null && fallPrev > 0
            ? {
                text: changeText(fall - fallPrev, pts),
                info: sinceProv(
                  "The fall's change, in percentage points",
                  `${formatExact(fall)}%`,
                  `${formatExact(fallPrev)}%`,
                ),
              }
            : null,
      },
    ];

    const roomOf = (collRaw: string | null, spRaw: string | null | undefined, debtRaw: string | null) => {
      const price = spOf(spRaw);
      if (!ratios || collRaw == null || debtRaw == null || price == null) return null;
      const min = Number(ratios.minimumRaw) / 1e18;
      return min > 0 ? Math.max(0, (units(collRaw) * price) / min - units(debtRaw)) : null;
    };
    const room = closed ? null : roomOf(collateralRaw, state.sharePriceRaw, debtRaw);
    const roomPrev = before ? roomOf(before.collateralRaw, before.sharePriceRaw, before.debtRaw) : null;
    const limits: SheetStat[] = [
      {
        key: "borrowable",
        label: WORDS.borrowable,
        tip: TIPS.borrowable,
        value: closed
          ? { none: WORDS.closed }
          : !ratios
            ? { none: WORDS.unread }
            : room != null
              ? {
                  text: `${fmtPositionAmount(room)} ${sym}`,
                  info: {
                    kind: "chain-derived",
                    pclass: "state",
                    words: ALCHEMIX_EVENT_NOTES.canBorrow,
                    summary: `Still borrowable at block ${atBlock}. The ${mytSymbol} held valued in ${under} at the share price read with it, times the market's max LTV read at block ${ratios.asOfBlock}, less the debt, one debt unit counted as one ${under}.`,
                    contract: { name: "Alchemist V3", address: coords.emitter },
                    via: `getCDP(${coords.tokenId}) and the share price at block ${atBlock}; minimumCollateralization() at block ${ratios.asOfBlock}`,
                    formula: "collateral × share price ÷ minimumCollateralization − debt",
                    verify: { kind: "recompute", text: "Recompute it from the reading and the market's max LTV" },
                    source: { block: atBlock },
                    inputs: [
                      {
                        label: "collateral",
                        value: collateralRaw,
                        kind: "chain",
                        note: `${mytSymbol} shares, 18 decimals`,
                      },
                      {
                        label: "share price",
                        value: state.sharePriceRaw ?? "",
                        kind: "chain",
                        note: `${under}, ${dec} decimals`,
                      },
                      { label: "debt", value: debtRaw, kind: "chain", note: `${sym}, 18 decimals` },
                      {
                        label: "minimumCollateralization",
                        value: ratios.minimumRaw,
                        kind: "chain",
                        note: "1e18 is 100%",
                      },
                    ],
                  },
                }
              : { none: WORDS.no_price },
        change:
          room != null && roomPrev != null
            ? {
                text: changeText(room - roomPrev, (x) => `${fmtPositionAmount(x)} ${sym}`),
                info: sinceProv(
                  "Still borrowable change",
                  `${formatExact(room)} ${sym}`,
                  `${formatExact(roomPrev)} ${sym}`,
                ),
              }
            : null,
      },
    ];
    const params: SheetStat[] = [
      {
        key: "max-ltv",
        label: WORDS.max_ltv,
        tip: TIPS.max_ltv,
        value: ratios
          ? {
              text: ltvPct(ratios.minimumRaw),
              info: lineRatioProv("minimumCollateralization", ratios.minimumRaw, ratios.asOfBlock, coords),
            }
          : { none: WORDS.unread },
      },
      {
        key: "liquidation-threshold",
        label: WORDS.liq_threshold,
        tip: TIPS.liq_threshold,
        value: ratios
          ? {
              text: ltvPct(ratios.lowerBoundRaw),
              info: lineRatioProv("collateralizationLowerBound", ratios.lowerBoundRaw, ratios.asOfBlock, coords),
            }
          : { none: WORDS.unread },
      },
    ];

    const ofBlock = before != null && !(before.unread && logsState);
    const sheet: EventSheet = {
      sides,
      // Between two readings the rows are the block's: two of a group's
      // redemptions in one block state one change. With none before, each
      // sheet's rows are its events' logs.
      ...(ofBlock ? { tx: String(atBlock), txIs: "block" as const } : {}),
      panels: [
        { panel: "risk", rows: risk, caption: fall != null && fall > 0 ? WORDS.fall_caption : undefined },
        { panel: "limits", rows: limits, breakdown: params },
      ],
    };
    return wholeBlock(sheet, atBlock, beyond ? state.positionEventsInBlock : 1, !ofBlock);
  });
}
