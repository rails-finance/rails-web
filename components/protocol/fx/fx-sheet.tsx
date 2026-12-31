"use client";

// f(x)'s event card as a balance sheet (ui-jobs 330): the shell's `sheet` slot,
// filled from the figures the opened card's cells state: getPosition and
// getPositionDebtRatio at block − 1 and at the block (/api/chain/fx/event-state).
//
// Collateral is in the pool's normalized unit (stETH / WBTC) at the oracle's
// price at the block; Debt is fxUSD counted at $1. The page hands down what the
// position held at the event before (lib/fx/event-before.ts). Debt holds "Last
// event", what the pool moved since and "Before this event"; Collateral holds
// the same at that event's price, with the "Market move" between the two
// prices; the price to the tick swaps to its change since. Neither side draws "Interest since last
// event" (a position's debt accrues no interest: the pool moves it through
// rebalances and shared bad debt).
//
// Risk: the debt ratio and the price at which the position's tick reaches the
// rebalance line. Limits: the pool's drift since the previous event, with the
// pool's rebalance and liquidation lines as parameters. The protocol fee stays
// in the price row and a liquidation's split in the notes under the sheet.
// The read starts when the card opens (`active`); a group's members stand on the
// page's read of the pool's events instead. The sheet is null until it
// lands, and undefined where the row has no balance to state (the cells stand).

import { wholeBlock } from "@/components/shared/whole-block";
import { useContext } from "react";
import { SheetCollectContext } from "@/components/shared/group-sheet";
import { useFxSocializedReads } from "@/lib/fx/socialized-reads";
import { FX_EVENT_NOTES } from "@/lib/fx/receipt-notes";
import { fxCollateralUsd, fxMarketMove } from "@/lib/fx/usd-receipt";
import { FX_MOVED_LABEL, fxDebtMove, type FxBefore } from "@/lib/fx/event-before";
import type { FxPoolKey } from "@/lib/fx/asset-catalog";
import { amountText, priceText, shownUsd } from "@/lib/shared/shown-usd";
import { NO_FIGURE, noPriceWords } from "@/lib/shared/flows-sum";
import { FX_MIN_ONLY_NOTE, fxPriceNote } from "@/lib/fx/price-notes";
import type { FxContext } from "@/lib/shared/types/event-shape";
import type { Provenance } from "@/components/shared/provenance";
import {
  SHEET_WORDS,
  sheetUsd,
  type EventSheet,
  type SheetPanel,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import {
  debtMovedProv,
  chainBeforeProv,
  chainChangeProv,
  minTriggerPriceProv,
  poolLineProv,
  rowChangeProv,
  rowStateProv,
  chainAfterProv,
  type FxCoords,
  fxPoolContract,
} from "@/lib/fx/event-provenance";
import { FX_POOLS, FXUSD_META, isFxPoolKey } from "@/lib/fx/asset-catalog";
import { fxBeforeAfter, useFxEventStateRead, type FxHeldRead, type FxSide } from "@/lib/fx/use-event-state";
import {
  decimalSub,
  formatExact,
  formatExactDecimal,
  formatExactFromString,
  formatNumber,
  formatUsdValue,
} from "@/lib/utils/format";
import { FX_DUST_USD } from "./fx-cells";
import { centsParts, faceParts } from "@/lib/shared/sheet-usd-rows";

/** The rows' read-more, one sentence each. */
const TIPS = {
  collBefore: "The collateral the position held just before this event, from the pool at the block before.",
  collOperate:
    "The collateral this event added or took, the pool's balance after less the balance before, including any funding the pool booked at the start of the transaction.",
  collFunding:
    "The collateral the pool took as funding at the start of this transaction, the pool's balance after less the balance before.",
  collRebalance:
    "The collateral a keeper took from the position's tick, the pool's balance before less the balance after, bounty included.",
  collRedemption:
    "The collateral given up to a redeemer from the position's tick, the pool's balance before less the balance after.",
  collLiquidation:
    "The collateral a keeper took from the position, the pool's balance before less the balance after, bounty included.",
  collTotal: "The collateral held after this event, and its dollars at the oracle's price at this block.",
  collLast: "The collateral the position held after its previous event, in dollars at the oracle's price then.",
  collMoved:
    "The collateral the pool moved on this position since the previous event, through funding, at the oracle's price at this block.",
  collMarket:
    "The change the oracle's price made to the dollar value of the collateral held between the previous event and this one.",
  debtLast: "The debt after the previous event, from the pool at that event's block, counting one fxUSD as one dollar.",
  debtMoved: "The debt the pool moved since the previous event: the debt just before this event less the debt then.",
  debtBad:
    "The part of other positions' bad debt the pool added to this one since the previous event: the debt just before this event less the debt then.",
  debtAdded: "The debt the pool added since the previous event: the debt just before this event less the debt then.",
  debtBefore: "The debt just before this event, from the pool at the block before, counting one fxUSD as one dollar.",
  debtOperate: "The debt this event drew or repaid, the pool's debt after less the debt before.",
  debtRebalance: "The debt a keeper's rebalance cleared from the position's tick, the pool's debt before less after.",
  debtRedemption: "The debt a redemption cleared from the position's tick, the pool's debt before less after.",
  debtLiquidation:
    "The debt the liquidation cleared, the pool's debt before less after, including any the pool wrote off onto other positions.",
  debtTotal: "The debt after this event, from the pool at this block, counting one fxUSD as one dollar.",
  ratio:
    "The position's debt over the value of its collateral, from the pool's LTV at this block. The higher it is, the closer the position is to a rebalance.",
  priceToTick:
    "The collateral price at which this position's tick reaches the pool's rebalance line, holding its collateral and debt where they are after this event.",
  drift:
    "The debt the pool moved since the previous event: the debt just before this event less the debt at the previous one.",
  rebalanceRatio: "The LTV from which a keeper may rebalance a tick, read from the pool at this block.",
  liquidationRatio: "The LTV from which a keeper may liquidate a position, read from the pool at this block.",
};

const UNREAD = "Not read on this page";
const BLOCK_EVENTS = "This block’s events";
const NO_PRICE = "No price read at this block";
const DUST_COLL = 1e-6;
const DUST_DEBT = 0.005;
const pctText = (r: number): string => `${(r * 100).toFixed(1)}%`;
const lineText = (r: number): string => `${Number((r * 100).toFixed(2))}%`;
const signedNum = (n: number): string => (n < 0 ? `−${formatNumber(Math.abs(n))}` : formatNumber(n));

/** fxUSD valued at its face. */
const faceProv = (what: string, coords: FxCoords, amount: string): Provenance => ({
  kind: "derived",
  words: FX_EVENT_NOTES.owedUsd,
  summary: `${what} in dollars. The fxUSD amount counted at $1, one fxUSD as one dollar. The dollar figure is not a market quote.`,
  formula: "fxUSD × $1",
  inputs: [
    { label: "fxUSD", value: `${amount} fxUSD`, kind: "chain", pclass: "state" },
    ...(coords.blockNumber != null
      ? [{ label: "block", value: String(coords.blockNumber), kind: "chain" as const }]
      : []),
  ],
});

/** A collateral amount at an oracle leg at a block: the amount × the price
 *  as shown, the product to the cent (ui-jobs 743). The anchor where the
 *  block's read stores it, the leg the LTV uses; else the min leg, the only
 *  one stored there (the PositionSnapshot's price), named as such. */
type SheetLeg = "anchor" | "min-only";
const collUsdAt = (
  pool: FxPoolKey | undefined,
  what: string,
  amount: number,
  price: number | null,
  block: number | null | undefined,
  leg: SheetLeg,
  words = FX_EVENT_NOTES.heldUsd,
) =>
  !pool
    ? null
    : fxCollateralUsd({
        what,
        words,
        pool,
        colls: amount,
        amountNote: `in the pool's normalized unit${block != null ? `, at block ${block.toLocaleString("en-US")}` : ""}`,
        leg: leg === "anchor" ? "anchor" : "min",
        price,
        priceBlock: block ?? null,
        ...(leg === "min-only"
          ? {
              priceNote: `${FX_MIN_ONLY_NOTE}${block != null ? `, block ${block.toLocaleString("en-US")}` : ""}`,
            }
          : {}),
      });

/** A price input's leg and block. */
const legNote = (leg: SheetLeg, block: number | null | undefined): string =>
  leg === "anchor"
    ? fxPriceNote("anchor", block)
    : `${FX_MIN_ONLY_NOTE}${block != null ? `, block ${block.toLocaleString("en-US")}` : ", at a block this read does not name"}`;

/** A sheet cell from a receipt, signed where the amount is. */
const usdCell = (r: { prov: Provenance; usd: number } | null | undefined, sign = 1) =>
  r ? { text: sheetUsd(sign < 0 ? -r.usd : r.usd), info: r.prov, cents: sign < 0 ? -r.usd : r.usd } : undefined;

/** The collateral the previous event left, as its row read it. */
const prevCollProv = (sym: string, amount: string, coords: FxCoords, pool: FxPoolKey | undefined): Provenance => ({
  kind: "chain",
  pclass: "state",
  words: FX_EVENT_NOTES.heldLast,
  summary: `Collateral at the previous event (${sym}). getPosition's collateral at that event's block, in the pool's normalized unit.`,
  contract: fxPoolContract(coords, pool),
  inputs: [{ label: "collateral", value: `${formatExactDecimal(amount)} ${sym}`, kind: "chain", pclass: "state" }],
});

const atBlockText = (block: number | null): string =>
  block != null ? ` (block ${block.toLocaleString("en-US")})` : "";

const debtLastProv = (
  amount: string,
  coords: FxCoords,
  pool: FxPoolKey | undefined,
  block: number | null,
): Provenance => ({
  kind: "chain",
  pclass: "state",
  words: FX_EVENT_NOTES.owedLast,
  summary: `Debt at the previous event (fxUSD). getPosition's debt at that event's block${atBlockText(block)}.`,
  contract: fxPoolContract(coords, pool),
  inputs: [{ label: "debt", value: `${formatExactDecimal(amount)} fxUSD`, kind: "chain", pclass: "state" }],
});

/** The read-more of what moved the debt, by its words. */
const DEBT_MOVE_TIPS = { moved: TIPS.debtMoved, "bad-debt": TIPS.debtBad, "debt-added": TIPS.debtAdded };

export interface FxSheetArgs {
  ctx: FxContext;
  txHash?: string;
  blockNumber?: number;
  /** The pool's rate-normalized unit symbol (stETH / WBTC). */
  normalizedSymbol: string;
  /** Rebalance rows: how many rebalance rows of this position share the block. */
  blockPeers?: number;
  /** How many of the position's events that move a balance share the block. */
  blockEvents?: number;
  /** The card is open: the read starts. */
  active: boolean;
  /** What the position held at the event before this one; absent on its first. */
  before?: FxBefore | "reading";
}

/** What the sheet states after the event, from the read or else the row: each
 *  balance and its value, the collateral's with no `usd` where no price
 *  stands. Null where neither holds a balance. */
export function fxStated(ctx: FxContext, after: FxSide | null, coords: FxCoords) {
  const num = (s?: string): number | null => (s != null ? Number(s) : null);
  const coll = after?.colls ?? num(ctx.collAfter);
  const debt = after?.debts ?? num(ctx.debtAfter);
  if (coll == null || debt == null) return null;
  const collExact = after?.collsExact ?? ctx.collAfter ?? "";
  const debtExact = after?.debtsExact ?? ctx.debtAfter ?? "";
  // The anchor leg where this block's read stores it (rebalance and
  // liquidation rows read the prices); else the min leg, the only one stored.
  const anchorAt = after?.anchorPrice ?? null;
  const leg: SheetLeg = anchorAt != null ? "anchor" : "min-only";
  const price = anchorAt ?? (ctx.oraclePrice != null ? Number(ctx.oraclePrice) : (after?.minPrice ?? null));
  const pool = isFxPoolKey(ctx.pool) ? ctx.pool : undefined;
  return {
    coll,
    debt,
    collExact,
    debtExact,
    price,
    leg,
    collUsd: collUsdAt(pool, "Collateral after this event, in USD", coll, price, coords.blockNumber, leg),
    debtUsd: {
      usd: faceParts(debt).cents,
      prov: faceProv("The debt after this event", coords, formatExactFromString(debtExact, debt)),
    },
  };
}

/** The coordinates a row's receipts name. */
export const fxCoordsOf = (ctx: FxContext, txHash?: string, blockNumber?: number): FxCoords => ({
  txHash,
  blockNumber,
  pool: isFxPoolKey(ctx.pool) ? FX_POOLS[ctx.pool].address : undefined,
  poolLabel: ctx.poolSymbol,
  positionId: ctx.positionId,
});

/** The card's sheet: null while the position's read is on its way, undefined
 *  where the row states no balance (an ownership transfer, or a read that
 *  missed), a sheet once it stands. */
export function useFxSheet(args: FxSheetArgs): EventSheet | null | undefined {
  const { ctx, txHash, blockNumber, active } = args;
  const own = useFxEventStateRead(ctx, active ? blockNumber : undefined, txHash);
  // Inside a group the page's read of the pool's events answers for the
  // member, so its group's sheet asks for nothing more.
  const collecting = useContext(SheetCollectContext) != null;
  const socialized = useFxSocializedReads()?.reads;
  const held =
    collecting && socialized != null && blockNumber != null && socialized[blockNumber] && socialized[blockNumber - 1]
      ? { value: { reads: socialized }, settled: true }
      : null;
  return fxSheet(args, held ?? (active ? own : { value: null, settled: false }));
}

/** The sheet from a row's read: null while it is on its way, undefined where
 *  the row states no figures. */
export function fxSheet(
  {
    ctx,
    txHash,
    blockNumber,
    normalizedSymbol,
    blockPeers,
    blockEvents = 1,
    before: prior,
  }: Omit<FxSheetArgs, "active">,
  { value: state, settled }: FxHeldRead,
): EventSheet | null | undefined {
  if (ctx.eventType === "transfer") return undefined;
  const opened = ctx.eventType === "operate" && ctx.isOpen === true;
  const from = opened ? undefined : prior;
  if (!settled || from === "reading") return null;
  const { before, after } = fxBeforeAfter(state, blockNumber);
  const meta = isFxPoolKey(ctx.pool) ? FX_POOLS[ctx.pool] : undefined;
  const pool = meta?.key;
  const coords = fxCoordsOf(ctx, txHash, blockNumber);
  const num = (s?: string): number | null => (s != null ? Number(s) : null);
  const stated = fxStated(ctx, after, coords);
  const collBefore = opened ? 0 : (before?.colls ?? num(ctx.collBefore));
  const debtBefore = opened ? 0 : (before?.debts ?? num(ctx.debtBefore));
  if (!stated || collBefore == null || debtBefore == null) return undefined;
  const { coll: collAfter, debt: debtAfter, price, leg } = stated;
  // The same balances in every digit the read or the row holds, for the receipts.
  const exact = {
    collAfter: stated.collExact,
    debtAfter: stated.debtExact,
    collBefore: opened ? "0" : (before?.collsExact ?? ctx.collBefore ?? ""),
    debtBefore: opened ? "0" : (before?.debtsExact ?? ctx.debtBefore ?? ""),
  };
  const collReads = { before: exact.collBefore, after: exact.collAfter };
  const debtReads = { before: exact.debtBefore, after: exact.debtAfter };
  const read = after != null && (opened || before != null);
  // The event before: its balances, what the pool moved since, and the leg its
  // price stands on, this block's where that one holds it too.
  const prevColl = from?.coll ?? null;
  const prevDebt = from?.debt ?? null;
  const prevBlock = from?.block ?? null;
  const unreadBefore = from != null && (prevColl == null || prevDebt == null);
  const thenLeg: SheetLeg = leg === "anchor" && from?.anchor != null ? "anchor" : "min-only";
  const prevPrice = (thenLeg === "anchor" ? from?.anchor : from?.min) ?? null;
  const drift = from ? fxDebtMove(from, exact.debtBefore) : null;
  const since = drift?.amount ?? null;
  const notRead = (what: string) => {
    const info: Provenance = {
      kind: "derived",
      words: FX_EVENT_NOTES.unread,
      summary: `${what}. Not stated: the position was not read at the event before this one${atBlockText(prevBlock)}.`,
    };
    return { amount: { text: NO_FIGURE, info }, usd: { text: NO_FIGURE, info } };
  };

  const kind: "operate" | "liquidation" | "rebalance" | "redemption" =
    ctx.eventType === "tickRebalance"
      ? ctx.redemption
        ? "redemption"
        : "rebalance"
      : ctx.eventType === "liquidation"
        ? "liquidation"
        : "operate";
  const peers = blockPeers != null && blockPeers > 1 ? ` · this block (${blockPeers} rebalances)` : "";
  const tokenSym = meta?.tokenSymbol ?? ctx.poolSymbol;
  const collAddress = normalizedSymbol === tokenSym ? meta?.tokenAddress : undefined;

  // The event's words on each side.
  const collMove = collAfter - collBefore;
  const debtMove = debtAfter - debtBefore;
  const opCollDelta = Number(ctx.collDelta ?? "0") || 0;
  const opDebtDelta = Number(ctx.debtDelta ?? "0") || 0;
  // Events of different kinds share the block, whose change the rows state.
  const mixed = blockEvents > 1 && !(ctx.eventType === "tickRebalance" && blockPeers === blockEvents);
  const collWord = mixed
    ? BLOCK_EVENTS
    : kind === "operate"
      ? opened
        ? "Deposit"
        : opCollDelta === 0
          ? "Pool funding"
          : opCollDelta > 0
            ? "Add collateral"
            : "Withdraw collateral"
      : kind === "liquidation"
        ? "Taken by the liquidation"
        : kind === "redemption"
          ? `Taken by the redemption${peers}`
          : `Taken by the rebalance${peers}`;
  const debtWord = mixed
    ? BLOCK_EVENTS
    : kind === "operate"
      ? opDebtDelta >= 0
        ? "Borrow"
        : "Repay"
      : kind === "liquidation"
        ? "Cleared by the liquidation"
        : kind === "redemption"
          ? `Cleared by the redemption${peers}`
          : `Cleared by the rebalance${peers}`;
  const collTip =
    kind === "operate"
      ? opCollDelta === 0 && !opened
        ? TIPS.collFunding
        : TIPS.collOperate
      : kind === "liquidation"
        ? TIPS.collLiquidation
        : kind === "redemption"
          ? TIPS.collRedemption
          : TIPS.collRebalance;
  const debtTip =
    kind === "operate"
      ? TIPS.debtOperate
      : kind === "liquidation"
        ? TIPS.debtLiquidation
        : kind === "redemption"
          ? TIPS.debtRedemption
          : TIPS.debtRebalance;

  // ── Collateral ──
  const collRows: SheetRow[] = [];
  if (Math.abs(collMove) >= DUST_COLL)
    collRows.push({
      key: "event",
      label: collWord,
      move: { word: collWord, amount: collMove, own: true },
      amount: {
        text: signedNum(collMove),
        symbol: normalizedSymbol,
        address: collAddress,
        info: read
          ? rowChangeProv("coll", normalizedSymbol, coords, collReads)
          : chainChangeProv("coll", normalizedSymbol, coords, collReads),
        value: formatExactFromString(decimalSub(exact.collAfter, exact.collBefore), collMove),
      },
      usd: usdCell(collUsdAt(pool, "Collateral this event moved, in USD", collMove, price, blockNumber, leg), collMove),
      tip: collTip,
    });
  const collAfterR = stated.collUsd;
  const collAfterUsd = collAfterR?.usd ?? null;
  // The carry layer from the previous event's position and price.
  const collCarry: SheetSide["carry"] = [];
  // Set where the "Last" row and this block's rows stand on different legs.
  let legsNote: string | null = null;
  // A price missing at either event: the rows that need it draw "—", so a
  // group's sum is blocked (ui-jobs 743).
  const noFig = (what: string) => ({
    text: NO_FIGURE,
    info: {
      kind: "derived" as const,
      words: FX_EVENT_NOTES.noPrice,
      summary: `${what}. No dollar figure: ${noPriceWords([normalizedSymbol])}.`,
    },
  });
  if (unreadBefore)
    collCarry.push(
      { key: "last", label: SHEET_WORDS.last, ...notRead("The collateral"), tip: TIPS.collLast },
      {
        key: "moved",
        label: FX_MOVED_LABEL,
        ...notRead("What moved the collateral since the event before"),
        tip: TIPS.collMoved,
      },
    );
  else if (prevColl != null && prevColl > DUST_COLL) {
    const pricedThen = prevPrice != null && prevPrice > 0;
    const pricedNow = price != null && price > 0;
    collCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: {
        text: formatNumber(prevColl),
        symbol: normalizedSymbol,
        address: collAddress,
        info: prevCollProv(normalizedSymbol, from!.collExact!, coords, pool),
        value: formatExactDecimal(from!.collExact!),
      },
      usd: pricedThen
        ? usdCell(
            collUsdAt(
              pool,
              "Collateral at the previous event, in USD",
              prevColl,
              prevPrice,
              prevBlock,
              thenLeg,
              FX_EVENT_NOTES.heldUsdLast,
            ),
          )
        : noFig("Collateral at the previous event, in USD"),
      tip: TIPS.collLast,
    });
    const movedColl = collBefore - prevColl;
    if (Math.abs(movedColl) >= DUST_COLL)
      collCarry.push({
        key: "moved",
        label: FX_MOVED_LABEL,
        amount: {
          text: signedNum(movedColl),
          symbol: normalizedSymbol,
          address: collAddress,
          info: {
            kind: "chain-derived",
            pclass: "state",
            words: FX_EVENT_NOTES.funding,
            summary: `Collateral moved by the pool (${normalizedSymbol}). Funding since the previous event; the collateral just before this event less the collateral after the previous one.`,
            formula: "collateral before − collateral at the previous event",
            contract: fxPoolContract(coords, pool),
            inputs: [
              {
                label: "collateral before",
                value: `${formatExactFromString(exact.collBefore, collBefore)} ${normalizedSymbol}`,
                kind: "chain",
                pclass: "state",
              },
              {
                label: "collateral at the previous event",
                value: `${formatExactDecimal(from!.collExact!)} ${normalizedSymbol}`,
                kind: "chain",
                pclass: "state",
              },
            ],
          },
          value: formatExactFromString(decimalSub(exact.collBefore, from!.collExact!), movedColl),
        },
        usd: pricedNow
          ? usdCell(
              collUsdAt(
                pool,
                "Collateral the pool moved since the last event, in USD",
                movedColl,
                price,
                blockNumber,
                leg,
              ),
              movedColl,
            )
          : noFig("Collateral the pool moved since the last event, in USD"),
        tip: TIPS.collMoved,
      });
    // The difference of the two shown products where both stand on the
    // same leg; across the min then and the anchor now, no figure.
    const move =
      pricedNow && pricedThen
        ? fxMarketMove(
            prevColl,
            { price: prevPrice as number, leg: thenLeg === "anchor" ? "anchor" : "min" },
            { price: price as number, leg: leg === "anchor" ? "anchor" : "min" },
          )
        : null;
    if (move && "none" in move) legsNote = move.none;
    // No price at this event, or the two prices on different legs: "—", so
    // a group's sum is blocked (ui-jobs 743).
    if (!move || "none" in move)
      collCarry.push({
        key: "market",
        label: SHEET_WORDS.market,
        usd: {
          text: NO_FIGURE,
          info: {
            kind: "derived",
            words: FX_EVENT_NOTES.marketMoveUnread,
            summary: `Market move on the collateral since the last event. ${move ? move.none : `No dollar figure: ${noPriceWords([normalizedSymbol])}.`}`,
          },
        },
        tip: TIPS.collMarket,
      });
    if (move && "usd" in move && price != null) {
      const mv = move.usd;
      if (Math.abs(mv) >= 0.005)
        collCarry.push({
          key: "market",
          label: SHEET_WORDS.market,
          usd: {
            ...centsParts(mv, true),
            info: {
              kind: "chain-derived",
              pclass: "oracle",
              words: FX_EVENT_NOTES.marketMove,
              summary: `Market move on the collateral since the last event. The ${normalizedSymbol} held at the previous event times the oracle's ${leg === "anchor" ? "anchor" : "min"} leg at this block, less the same amount times that leg at the previous event, each product as shown. No token moved.`,
              formula: "collateral × price now − collateral × price then",
              inputs: [
                { label: "collateral", value: `${amountText(prevColl)} ${normalizedSymbol}`, kind: "chain" },
                {
                  label: "price at the previous event",
                  value: priceText(prevPrice as number),
                  kind: "chain-derived",
                  pclass: "oracle",
                  note: legNote(thenLeg, prevBlock),
                },
                {
                  label: "price at this event",
                  value: priceText(price),
                  kind: "chain-derived",
                  pclass: "oracle",
                  note: legNote(leg, blockNumber),
                },
                {
                  label: "collateral × price now",
                  value: formatUsdValue(shownUsd(prevColl, price)),
                  kind: "derived",
                  step: true,
                },
                {
                  label: "collateral × price then",
                  value: formatUsdValue(shownUsd(prevColl, prevPrice as number)),
                  kind: "derived",
                  step: true,
                },
                {
                  label: "difference",
                  value: `${mv < 0 ? "−" : "+"}${formatUsdValue(Math.abs(mv))}`,
                  kind: "derived",
                  step: true,
                },
              ],
            },
          },
          tip: TIPS.collMarket,
        });
    }
  }
  const collSide: SheetSide = {
    side: "collateral",
    icons: [normalizedSymbol],
    carry: collCarry,
    before:
      collBefore > 0
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: {
              text: formatNumber(collBefore),
              symbol: normalizedSymbol,
              address: collAddress,
              info: read
                ? rowStateProv("coll", "before", normalizedSymbol, coords)
                : chainBeforeProv("coll", normalizedSymbol, coords, null),
              value: formatExactFromString(exact.collBefore, collBefore),
            },
            // Held with no price: "—", as the carry rows draw it.
            usd:
              usdCell(
                collUsdAt(pool, "Collateral just before this event, in USD", collBefore, price, blockNumber, leg),
              ) ?? noFig("Collateral just before this event, in USD"),
            tip: TIPS.collBefore,
          }
        : undefined,
    rows: collRows,
    total:
      collAfterUsd != null
        ? { text: collAfter > 0 ? sheetUsd(collAfterUsd) : "$0", cents: collAfterUsd, info: collAfterR!.prov }
        : { none: price == null && (kind === "operate" || kind === "liquidation") ? NO_PRICE : UNREAD },
    totalAmount: {
      text: formatNumber(collAfter),
      symbol: normalizedSymbol,
      address: collAddress,
      info: read
        ? rowStateProv("coll", "after", normalizedSymbol, coords)
        : chainAfterProv("coll", normalizedSymbol, coords),
      value: formatExactFromString(exact.collAfter, collAfter),
    },
    totalTip: TIPS.collTotal,
  };

  // ── Debt ──
  const debtRows: SheetRow[] = [];
  if (Math.abs(debtMove) >= DUST_DEBT)
    debtRows.push({
      key: "event",
      label: debtWord,
      move: { word: debtWord, amount: debtMove, own: true },
      amount: {
        text: signedNum(debtMove),
        symbol: FXUSD_META.symbol,
        address: FXUSD_META.address,
        info: read
          ? rowChangeProv("debt", normalizedSymbol, coords, debtReads)
          : chainChangeProv("debt", normalizedSymbol, coords, debtReads),
        value: formatExactFromString(decimalSub(exact.debtAfter, exact.debtBefore), debtMove),
      },
      usd: {
        ...faceParts(debtMove),
        info: faceProv(
          "The debt this event moved",
          coords,
          formatExactFromString(decimalSub(exact.debtAfter, exact.debtBefore), debtMove),
        ),
      },
      tip: debtTip,
    });
  const debtCarry: SheetSide["carry"] = [];
  if (unreadBefore)
    debtCarry.push(
      { key: "last", label: SHEET_WORDS.last, ...notRead("The debt"), tip: TIPS.debtLast },
      {
        key: "moved",
        label: FX_MOVED_LABEL,
        ...notRead("What moved the debt since the event before"),
        tip: TIPS.debtMoved,
      },
    );
  else if (prevDebt != null && prevDebt > 0) {
    debtCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: {
        text: formatNumber(prevDebt),
        symbol: FXUSD_META.symbol,
        address: FXUSD_META.address,
        info: debtLastProv(from!.debtExact!, coords, pool, prevBlock),
        value: formatExactDecimal(from!.debtExact!),
      },
      usd: {
        ...faceParts(prevDebt),
        info: faceProv("The debt at the previous event", coords, formatExactDecimal(from!.debtExact!)),
      },
      tip: TIPS.debtLast,
    });
    if (since != null)
      debtCarry.push({
        key: drift!.key,
        label: drift!.label,
        amount: {
          text: signedNum(since),
          symbol: FXUSD_META.symbol,
          address: FXUSD_META.address,
          info: debtMovedProv(drift!.cause, from!.debtExact!, exact.debtBefore, prevBlock, coords),
          value: formatExactDecimal(drift!.exact),
        },
        usd: {
          ...faceParts(since),
          info: faceProv("The debt the pool moved", coords, formatExactDecimal(drift!.exact)),
        },
        tip: DEBT_MOVE_TIPS[drift!.key],
      });
  }
  const debtSide: SheetSide = {
    side: "debt",
    icons: [FXUSD_META.symbol],
    carry: debtCarry,
    before:
      debtBefore > 0
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: {
              text: formatNumber(debtBefore),
              symbol: FXUSD_META.symbol,
              address: FXUSD_META.address,
              info: read
                ? rowStateProv("debt", "before", normalizedSymbol, coords)
                : chainBeforeProv("debt", normalizedSymbol, coords, null),
              value: formatExactFromString(exact.debtBefore, debtBefore),
            },
            usd: {
              ...faceParts(debtBefore),
              info: faceProv("The debt before this event", coords, formatExactFromString(exact.debtBefore, debtBefore)),
            },
            tip: TIPS.debtBefore,
          }
        : undefined,
    rows: debtRows,
    total: {
      text: debtAfter > 0 ? faceParts(debtAfter).text : "$0",
      cents: stated.debtUsd.usd,
      info: stated.debtUsd.prov,
    },
    totalAmount: {
      text: formatNumber(debtAfter),
      symbol: FXUSD_META.symbol,
      address: FXUSD_META.address,
      info: read
        ? rowStateProv("debt", "after", normalizedSymbol, coords)
        : chainAfterProv("debt", normalizedSymbol, coords),
      value: formatExactFromString(exact.debtAfter, debtAfter),
    },
    totalTip: TIPS.debtTotal,
    // A move too small for a row: the side did change.
    untouched: Math.abs(debtMove) > 1e-9 ? SHEET_WORDS.after : undefined,
  };

  // ── Risk ──
  const ended = collAfter <= 0 && debtAfter <= 0;
  // Dust is what a liquidation leaves: only its rows test the dollar value.
  const px =
    ctx.eventType === "liquidation"
      ? ctx.poolWide === true
        ? (before?.minPrice ?? null)
        : ctx.oraclePrice != null
          ? Number(ctx.oraclePrice)
          : null
      : null;
  const dust = collAfter > 0 && (collAfter < 1e-9 || (px != null && px > 0 && collAfter * px < FX_DUST_USD));
  const ratio = after?.ratio ?? null;
  const ratioValue: SheetStat["value"] = ended
    ? { none: "Closed" }
    : dust
      ? { text: "dust left", info: rowStateProv("ratio", "after", normalizedSymbol, coords) }
      : debtAfter <= 0
        ? { none: "No debt" }
        : ratio != null
          ? {
              text: pctText(ratio),
              info: rowStateProv("ratio", "after", normalizedSymbol, coords),
              value: formatExact(ratio * 100),
            }
          : { none: UNREAD };
  const rebLine = after?.rebalanceLine ?? null;
  const liqLine = after?.liquidateLine ?? null;
  const tickPrice =
    collAfter > 0 && debtAfter > 0 && rebLine != null && rebLine > 0 ? debtAfter / (collAfter * rebLine) : null;
  const prevTick =
    prevColl != null && prevColl > 0 && prevDebt != null && prevDebt > 0 && rebLine != null && rebLine > 0
      ? prevDebt / (prevColl * rebLine)
      : null;
  const risk: SheetStat[] = [
    { key: "debt-ratio", label: "LTV", value: ratioValue, tip: TIPS.ratio },
    {
      key: "price-to-tick",
      label: "Price to tick",
      value: ended
        ? { none: "Closed" }
        : dust
          ? { none: "dust left" }
          : debtAfter <= 0
            ? { none: "No debt" }
            : tickPrice != null
              ? {
                  text: priceText(tickPrice),
                  info: minTriggerPriceProv(
                    pool,
                    `the pool's rebalance line, ${lineText(rebLine!)}`,
                    {
                      debts: debtAfter,
                      colls: collAfter,
                      sym: normalizedSymbol,
                      line: rebLine!,
                    },
                    FX_EVENT_NOTES.rebalancePrice,
                  ),
                  value: formatExact(tickPrice),
                }
              : { none: UNREAD },
      change:
        tickPrice != null && prevTick != null
          ? {
              text: changeText(tickPrice - prevTick, (x) => priceText(x)),
              info: {
                kind: "derived",
                words: FX_EVENT_NOTES.rebalancePriceMoved,
                summary:
                  "Price to the tick's change since the previous event. The price after this event less the price on the previous event's collateral and debt, both against the pool's rebalance line at this block.",
                formula: "price now − price at the previous event",
                inputs: [
                  { label: "price now", value: `$${formatExact(tickPrice)}`, kind: "derived", step: true },
                  {
                    label: "price at the previous event",
                    value: `$${formatExact(prevTick)}`,
                    kind: "derived",
                    step: true,
                  },
                ],
              },
            }
          : null,
      tip: TIPS.priceToTick,
    },
  ];

  // ── Limits ──
  const limits: SheetStat[] = [
    {
      key: "pool-drift",
      label: "Pool drift",
      value:
        since != null
          ? {
              text: `${signedNum(since)} ${FXUSD_META.symbol}`,
              info: debtMovedProv(drift!.cause, from!.debtExact!, exact.debtBefore, prevBlock, coords),
              value: formatExactDecimal(drift!.exact),
            }
          : opened
            ? { none: "First event" }
            : unreadBefore
              ? { none: UNREAD }
              : { none: "None stated" },
      tip: TIPS.drift,
    },
  ];
  const lineRow = (key: string, label: string, which: "rebalance" | "liquidate", line: number | null, tip: string) => ({
    key,
    label,
    value:
      line != null
        ? { text: lineText(line), info: poolLineProv(pool, which, blockNumber), value: formatExact(line * 100) }
        : { none: UNREAD },
    tip,
  });
  const params: SheetStat[] = [
    lineRow("rebalance-ratio", "Rebalance line", "rebalance", rebLine, TIPS.rebalanceRatio),
    lineRow("liquidation-ratio", "Liquidation line", "liquidate", liqLine, TIPS.liquidationRatio),
  ];

  const panels: SheetPanel[] = [
    { panel: "risk", rows: risk },
    { panel: "limits", rows: limits, breakdown: params },
  ];
  const sheet: EventSheet = {
    sides: [collSide, debtSide],
    // The figures are the block's: two of a group's rebalances in one block
    // state one change.
    ...(blockNumber != null ? { tx: String(blockNumber), txIs: "block" as const } : {}),
    panels,
    ...(legsNote ? { note: legsNote } : {}),
  };
  return blockNumber != null ? wholeBlock(sheet, blockNumber, blockEvents) : sheet;
}
