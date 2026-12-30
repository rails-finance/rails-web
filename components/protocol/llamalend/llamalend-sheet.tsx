"use client";

// LlamaLend's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330): the card's
// `sheet` slot, from the position read at block − 1 and at the event's block
// (lib/llamalend/use-event-state.ts), the figures llamalend-cells.tsx states.
//
// Collateral: the collateral token in the bands and the borrowed token the AMM
// holds from selling it, valued at the AMM's oracle price at this block. Debt:
// the borrowed token owed. A crvUSD market draws dollars (crvUSD at its $1
// face, as the position card does); any other market states its totals in its
// borrowed token and draws no dollar column. The carry layer holds the
// collateral the previous row stated and what the AMM sold since; the debt
// side has its read at the block before. Risk: health and the price at the top
// of the position's bands. Limits: what the AMM holds; the bands, their prices
// and the discounts as parameters. The market's loan discount is the one in
// force at the block, from the Controller's setter logs the page holds, and has
// no row where they do not tell it.
//
// The two reads are of blocks. Where the block holds several of the position's
// events (`place`), a side whose log states its balance ends at that and starts
// at it less what the event moved; one whose log states none is the block's,
// before and after, and says so. Risk and Limits are then the block's.

import type { ReactNode } from "react";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import { Prov, type Provenance, type ReceiptNote } from "@/components/shared/provenance";
import { changeText } from "@/components/shared/change-swap-value";
import {
  BLOCK_SHEET_WORDS,
  SHEET_NO_USD,
  SHEET_WORDS,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import type { LlamalendContext } from "@/lib/shared/types/event-shape";
import type { LlamalendEventState } from "@/lib/llamalend/use-event-state";
import type { LlamalendLoanDiscountRead } from "@/lib/llamalend/config-log";
import {
  convertedBeforeOwn,
  convertedTakenOf,
  fmtBandPrice,
  fmtColl,
  fmtHealth,
  fmtPrice,
  llamalendOwnBalances,
  soldSincePrevious,
  type LlamalendBlockPlace,
  type LlamalendEventFigures,
  type LlamalendPreviousStated,
} from "@/lib/llamalend/event-figures";
import {
  afterImageProv,
  beforeOwnProv,
  collateralDeltaProv,
  debtDeltaProv,
  liquidationConvertedProv,
  stateAtBlockProv,
  stateChangeProv,
  tickPairProv,
  type LlamalendCoords,
} from "@/lib/llamalend/event-provenance";
import { formatDayMonth } from "@/lib/date";
import {
  decimalSub,
  exactAbs,
  formatExactDecimal,
  formatNumber,
  formatUnitsExact,
  toPlainDecimal,
  numberText,
} from "@/lib/utils/format";
import { amountsUsd, cellOf, type PricedAmount } from "@/lib/shared/sheet-usd-rows";
import { priceText } from "@/lib/shared/shown-usd";
import { LLAMALEND_EVENT_NOTES } from "@/lib/llamalend/receipt-notes";
import { ROW_PRICE_NOTES } from "@/lib/shared/event-notes";

const WORDS = {
  deposit: "Deposit",
  withdraw: "Withdraw",
  seized: "Seized in liquidation",
  selfLiq: "Self-liquidation",
  borrow: "Borrow",
  repay: "Repay",
  cleared: "Cleared in liquidation",
  converted: (b: string) => `Converted ${b}`,
  sold: "Sold by the AMM since last event",
  blockChange: "Change in this block",
  riskAt: "Risk after this block",
  limitsAt: "Limits after this block",
  healthAt: "Health after this block",
  firstBandAt: "Price to the first band after this block",
  health: "Health",
  firstBand: "Price to the first band",
  holdings: "What the AMM holds",
  bands: "Bands",
  bandPrices: "Band prices",
  loanDiscount: "Loan discount",
  liqDiscount: "Liquidation discount",
  noLoan: "No loan",
  unreadAtBlock: "Not read at this block",
  unread: "Not read on this page",
  reading: "Reading…",
  noPrice: "No price read at this block",
  noBalance: "Balance not read at this block",
};

/** Each row's read-more: what the figure is and where it is read. */
const TIPS = {
  collEvent: (c: string) =>
    `The ${c} this transaction moved into or out of the position, from the log's collateral field, valued at the AMM's oracle price at this block.`,
  convEvent: (b: string) =>
    `The change in the ${b} the AMM held for the position from collateral it had sold, read from the Controller at the block before and at this block.`,
  collLast: (c: string) => `The ${c} collateral the previous row's UserState stated once its transaction had run.`,
  sold: (c: string) =>
    `The ${c} the AMM sold from the position's bands between the previous event and this one: the collateral that row stated, less the collateral read at the block before this event.`,
  collBefore: (c: string) =>
    `The ${c} collateral just before this transaction, read from the Controller at the block before and valued at the AMM's oracle price there.`,
  lastOwn: (sym: string) => `The ${sym} the previous row's UserState stated once that event had run.`,
  collBeforeOwn: (c: string) =>
    `The ${c} collateral just before this event: what its log states after it, less what it moved, valued at the AMM's oracle price at this block.`,
  collTotalOwn: (c: string) =>
    `The ${c} collateral after this event, from the position's UserState log, valued at the AMM's oracle price at this block. The block holds another of the position's events.`,
  soldOwn: (c: string) =>
    `The ${c} the AMM sold from the position's bands between the previous event and this one: the collateral that row stated, less the collateral just before this event.`,
  blockChange: (s: string) =>
    `The change in the ${s} over this event's block, which holds another of the position's events. The event's log does not state the ${s} in full, so it is read at the block before and at this block.`,
  whyWhole: (s: string) => ` It is the whole block's because this event's log does not state the ${s} in full.`,
  debtBeforeOwn: (b: string) =>
    `The ${b} owed just before this event: what its log states after it, less what it borrowed or repaid.`,
  debtTotalOwn: (b: string) =>
    `The ${b} owed after this event, from the position's UserState log. The block holds another of the position's events.`,
  debtInterestOwn: (b: string) =>
    `The interest the ${b} debt accrued since the previous event: the debt just before this event less the debt that row stated.`,
  collTotal: (c: string, b: string) =>
    `The collateral after this transaction, the ${c} in the bands and any ${b} the AMM holds from selling it, valued at the AMM's oracle price at this block. With no ${b} held, the ${c} amount stands beside the value.`,
  debtEvent: (b: string) => `The ${b} this transaction borrowed or repaid, from the log's loan field.`,
  debtBefore: (b: string) =>
    `The ${b} owed just before this transaction, read from the Controller at the block before.`,
  debtLast: (b: string) => `The ${b} owed once the previous transaction had run, from that row's log.`,
  debtInterest: (b: string) =>
    `The interest the ${b} debt accrued since the previous transaction: the debt at the block before this one less the debt that row stated.`,
  debtTotal: (b: string) => `The ${b} owed after this transaction, read from the Controller at this block.`,
  rowColl: (c: string) => `The ${c} collateral after this transaction, from the position's UserState log in it.`,
  rowDebt: (b: string) => `The ${b} owed after this transaction, from the position's UserState log in it.`,
  rowUnread: (s: string) =>
    `The ${s} after this transaction. Its log states no balance, and the position was not read at this block.`,
  rowBands: "The band ticks the position's collateral spreads over after this transaction, from its UserState log.",
  health:
    "The Controller's health for the position after this transaction, with the AMM's holdings counted; below 0 anyone may liquidate it.",
  firstBand: (c: string, b: string) =>
    `The ${c} price in ${b} at which the AMM starts selling the position's collateral, the top of its highest band, from the Controller at this block.`,
  holdings: (c: string, b: string) =>
    `What the AMM holds for the position after this transaction: the ${c} still in its bands and the ${b} from collateral it sold, from the Controller at this block.`,
  bands: "The band ticks the position's collateral spreads over after this transaction, from the AMM at this block.",
  bandPrices: (c: string, b: string) =>
    `The ${c} price range of the position's bands in ${b}, top to bottom, from the Controller at this block.`,
  loanDiscount:
    "The discount the market takes off the collateral's value to set how much can be borrowed against it, one of the Controller's terms.",
  liqDiscount:
    "The discount health takes off this position's collateral value, stored when the loan last changed, from the Controller at this block.",
};

const n = (raw: string | null | undefined, decimals: number): number | null =>
  raw == null ? null : Number(raw) / 10 ** decimals;
/** A number's own digits, grouped: under 1e-6 too, where `String` gives an
 *  exponent `formatExactDecimal` cannot read. */
const exactOf = (x: number): string => formatExactDecimal(toPlainDecimal(x));
const pct = (fraction: number) =>
  `${numberText(fraction * 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const signedText = (v: number, text: string) => `${v < 0 ? "−" : "+"}${text}`;
const healthPts = (a: number) => `${numberText(a * 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pts`;
const DUST = 1e-12;
/** A move with its sign, every digit of `exact`. */
const signedMove = (v: number, exact: string | null | undefined) => `${v < 0 ? "−" : "+"}${exactAbs(exact, v)}`;

/** A figure in a market whose borrowed token is not crvUSD: stated in it. */
const inBorrowedProv = (what: string, b: string, parts: { label: string; value: string }[]): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: LLAMALEND_EVENT_NOTES.heldWorth,
  summary: `${what}, in ${b}. The collateral at the market's AMM oracle price (price_oracle, ${b} per collateral) at this block, plus any ${b} the AMM holds. This market borrows ${b}, so its figures stay in ${b}.`,
  formula: "collateral × oracle price + converted",
  inputs: parts.map((p) => ({ label: p.label, value: p.value, kind: "chain" as const, pclass: "state" as const })),
});

/** The sheet of a row whose position read did not answer: the balances the
 *  event's own logs state after it, what it moved and its band ticks. A side
 *  whose logs state no balance says so. Undefined where the logs state neither
 *  a balance nor a move. */
export function llamalendRowSheet({
  ctx,
  coords,
  collateralAddress,
  borrowedAddress,
}: {
  ctx: LlamalendContext;
  coords: LlamalendCoords;
  collateralAddress?: string;
  borrowedAddress?: string;
}): EventSheet | undefined {
  const { collateralAfter, debtAfter, collateralSymbol: c, borrowedSymbol: b, n1, n2 } = ctx;
  const isLiq = ctx.eventType === "liquidation";
  // Its logs are the event's, whatever else its block holds.
  const said = (text: string) => (coords.sharedBlock ? text.replace("this transaction", "this event") : text);
  const crv = (words: ReceiptNote, what: string, amount: number) =>
    ctx.borrowedIsCrvusd
      ? cellOf(
          amountsUsd(
            `${what}, in USD`,
            [{ symbol: b, amount, price: 1, face: true, priceNote: `1 ${b} is counted as $1` }],
            { amountNote: "as the event's logs state it", via: "the event's logs · crvUSD at $1", words },
          ),
        )
      : undefined;
  const move = (stated: string | null | undefined): { v: number; value: string } | null => {
    const x = Number(stated ?? 0);
    if (x === 0) return null;
    const v = isLiq ? -Math.abs(x) : x;
    return { v, value: `${v < 0 ? "−" : "+"}${exactAbs(stated, x)}` };
  };
  const coll = move(ctx.collateralDelta);
  const debt = move(ctx.debtDelta);
  if ((collateralAfter == null || debtAfter == null) && !coll && !debt) return undefined;
  const liqWord = ctx.role === "self" || ctx.selfLiquidation ? WORDS.selfLiq : null;
  const bands = n1 != null && n2 != null && (debtAfter == null || Number(debtAfter) > 0);
  return {
    sides: [
      {
        side: "collateral",
        icons: coll || Number(collateralAfter ?? 0) > 0 ? [c] : [],
        carry: [],
        rows: coll
          ? [
              {
                key: "event-collateral",
                label: isLiq ? (liqWord ?? WORDS.seized) : coll.v > 0 ? WORDS.deposit : WORDS.withdraw,
                amount: {
                  text: `${coll.v < 0 ? "−" : ""}${fmtColl(Math.abs(coll.v))}`,
                  symbol: c,
                  address: collateralAddress,
                  info: collateralDeltaProv(c, ctx.eventType, coords, ctx.raw?.collateralDelta),
                  value: coll.value,
                },
                tip: said(TIPS.collEvent(c)),
              },
            ]
          : [],
        total: { none: collateralAfter == null ? WORDS.noBalance : WORDS.noPrice },
        totalAmount:
          collateralAfter == null
            ? undefined
            : {
                text: fmtColl(Number(collateralAfter)),
                symbol: c,
                address: collateralAddress,
                info: afterImageProv(c, "collateral", coords, ctx.raw?.collateralAfter),
                value: exactAbs(collateralAfter),
              },
        totalTip: said(collateralAfter == null ? TIPS.rowUnread(c) : TIPS.rowColl(c)),
      },
      {
        side: "debt",
        icons: debt || Number(debtAfter ?? 0) > 0 ? [b] : [],
        carry: [],
        rows: debt
          ? [
              {
                key: "event-debt",
                label: isLiq ? (liqWord ?? WORDS.cleared) : debt.v > 0 ? WORDS.borrow : WORDS.repay,
                amount: {
                  text: `${debt.v < 0 ? "−" : ""}${formatNumber(Math.abs(debt.v))}`,
                  symbol: b,
                  address: borrowedAddress,
                  info: debtDeltaProv(b, ctx.eventType, coords, ctx.raw?.debtDelta),
                  value: debt.value,
                },
                usd: crv(ROW_PRICE_NOTES.moved, said(`The ${b} this transaction moved`), debt.v),
                tip: said(TIPS.debtEvent(b)),
              },
            ]
          : [],
        total:
          debtAfter == null
            ? { none: WORDS.noBalance }
            : (crv(ROW_PRICE_NOTES.held, said("The debt after this transaction"), Number(debtAfter)) ?? SHEET_NO_USD),
        totalAmount:
          debtAfter == null
            ? undefined
            : {
                text: formatNumber(Number(debtAfter)),
                symbol: b,
                address: borrowedAddress,
                info: afterImageProv(b, "debt", coords, ctx.raw?.debtAfter),
                value: exactAbs(debtAfter),
              },
        totalTip: said(debtAfter == null ? TIPS.rowUnread(b) : TIPS.rowDebt(b)),
      },
    ],
    panels: bands
      ? [
          {
            panel: "limits",
            rows: [
              {
                key: "bands",
                label: WORDS.bands,
                tip: said(TIPS.rowBands),
                value: { text: `${n1} … ${n2}`, info: tickPairProv(coords, n1, n2), value: `${n1} … ${n2}` },
              },
            ],
          },
        ]
      : [],
  };
}

/** The sheet, from the read at block − 1 and at the event's block. */
export function llamalendSheet({
  ctx,
  state,
  f,
  coords: at,
  previousStated,
  place,
  loanDiscount,
  collateralAddress,
  borrowedAddress,
}: {
  ctx: LlamalendContext;
  state: LlamalendEventState;
  f: LlamalendEventFigures;
  coords: LlamalendCoords;
  previousStated?: LlamalendPreviousStated | null;
  /** Set where the block holds another of the position's events. */
  place?: LlamalendBlockPlace | null;
  /** The market's loan discount at the event's block; null leaves its row out. */
  loanDiscount: LlamalendLoanDiscountRead;
  collateralAddress?: string;
  borrowedAddress?: string;
}): EventSheet {
  return sheetOnRead(() => {
    const c = ctx.collateralSymbol;
    const b = ctx.borrowedSymbol;
    // The event's block and the one before; an event that names no block
    // names none on its rows (ui-jobs 743).
    const block = at.blockNumber ?? null;
    const before = block != null ? block - 1 : null;
    const blockText = (b: number | null) =>
      b != null ? `block ${b.toLocaleString("en-US")}` : "a block this read does not name";
    const usdMarket = ctx.borrowedIsCrvusd;
    const p = f.priceAfter;
    const isLiq = ctx.eventType === "liquidation";
    const isSelf = ctx.role === "self" || ctx.selfLiquidation === true;

    const shared = place != null && place.events > 1;
    const coords = shared ? { ...at, sharedBlock: true } : at;
    // A shared block's events state their own balances where their logs do.
    const { collateral: collOwn, debt: debtOwn } = shared
      ? llamalendOwnBalances(ctx, f)
      : { collateral: null, debt: null };
    const collWhole = shared && !collOwn;
    const debtWhole = shared && !debtOwn;
    const blockSide = (whole: boolean) => ({
      ...(shared ? { ofBlock: { block: String(block), whole } } : {}),
      ...(whole ? { after: BLOCK_SHEET_WORDS.after, untouched: BLOCK_SHEET_WORDS.untouched } : {}),
    });
    /** What a figure covers: the event where the block is shared, or the whole
     *  block on a side whose log states no balance. */
    const said = (text: string, whole = false) =>
      shared ? text.replace("this transaction", whole ? "this block" : "this event") : text;
    const lastRan = `once that ${shared ? "event" : "transaction"} had run`;
    const tipAt = (tip: string) => (shared ? tip.replace("after this transaction", "after this block") : tip);
    const collAfter = collOwn ? Number(collOwn.after) : f.collAfter;
    const collBefore = collOwn ? Number(collOwn.before) : f.collBefore;
    const debtAfter = debtOwn ? Number(debtOwn.after) : f.debtAfter;
    const debtBefore = debtOwn ? Number(debtOwn.before) : f.debtBefore;
    const convAfter = collOwn ? 0 : f.convAfter;
    // Null where the AMM traded inside the block before a repay that closed the
    // loan: no log or read states what it held then.
    const convBefore = collOwn ? convertedBeforeOwn(ctx, collOwn, place!.first, previousStated, f) : f.convBefore;
    const convHeld = convBefore ?? 0;
    const hadColl = collOwn ? collBefore > 0 || convHeld > 0 : f.hadLoan;
    const hadDebt = debtOwn ? debtBefore > 0 : f.hadLoan;
    // The same amounts as decimal strings, which the receipts key: the row's
    // after-image where it states one, else the read's raw scaled (0 with no loan).
    const scaledRaw = (raw: string | null, decimals: number) => (raw != null ? formatUnitsExact(raw, decimals) : "0");
    const collAfterExact =
      (collWhole ? null : ctx.collateralAfter) ?? scaledRaw(state.after.collateralRaw, ctx.collateralDecimals);
    const collBeforeExact = collOwn?.before ?? scaledRaw(state.before.collateralRaw, ctx.collateralDecimals);
    const debtAfterExact = ctx.debtAfter ?? scaledRaw(state.after.debtRaw, ctx.borrowedDecimals);
    const debtBeforeExact = debtOwn?.before ?? scaledRaw(state.before.debtRaw, ctx.borrowedDecimals);

    const collAmt = (text: string, info: Provenance, value?: string) => ({
      text,
      symbol: c,
      address: collateralAddress,
      info,
      value,
    });
    const borAmt = (text: string, info: Provenance, value?: string) => ({
      text,
      symbol: b,
      address: borrowedAddress,
      info,
      value,
    });
    // The collateral's price, as the receipts show it.
    const priceNote = usdMarket && p != null ? priceText(p) : undefined;
    // Each dollar cell is its rows' cents, shown to the dollar (ui-jobs 743):
    // the collateral at the AMM's price_oracle at this block, crvUSD at its $1
    // face.
    const VIA = "the Controller and AMM reads around the event · the collateral × price_oracle, crvUSD at $1";
    // A balance from the event's log and not the reads.
    const OWN_VIA = "the event's UserState log and the AMM's reads · the collateral × price_oracle, crvUSD at $1";
    const oracleAt = (at: number | null) => `the market's AMM price_oracle (crvUSD per ${c}) at ${blockText(at)}`;
    const collAt = (amount: number): PricedAmount => ({
      symbol: c,
      amount,
      price: p ?? null,
      block,
      priceNote: oracleAt(block),
    });
    // The Before row is the read at block − 1, priced there where that read
    // answered; else at this block's price, both blocks named, not complete.
    // An event's own balance is priced at its block.
    const pricedBefore = f.priceBefore != null && !collOwn;
    const pBefore = collOwn ? p : (f.priceBefore ?? p);
    // The two prices and the first band's top in every digit read, for the receipts.
    const pExact = formatUnitsExact(state.after.priceOracleRaw, 18);
    const pBeforeExact = pricedBefore ? formatUnitsExact(state.before.priceOracleRaw, 18) : pExact;
    const collBeforeAt = (amount: number): PricedAmount =>
      pricedBefore
        ? { symbol: c, amount, price: f.priceBefore, block: before, priceNote: oracleAt(before) }
        : collOwn
          ? collAt(amount)
          : {
              ...collAt(amount),
              priceNote: `Not complete: ${oracleAt(block)}, this event's block; the collateral is read at ${before != null ? blockText(before) : "the block before"}, whose price was not read`,
            };
    const crv = (amount: number): PricedAmount => ({
      symbol: b,
      amount,
      price: 1,
      face: true,
      priceNote: `1 ${b} is counted as $1`,
    });
    const usdOf = (words: ReceiptNote, what: string, xs: PricedAmount[], own?: "before" | "after" | false) =>
      amountsUsd(`${what}, in USD`, xs, {
        amountNote: !own
          ? "as the Controller states it"
          : own === "after"
            ? "as this event's log states it"
            : "this event's log: the balance after it, less what it moved",
        via: own ? OWN_VIA : VIA,
        words,
      });

    const movedIn = (what: string, whole: boolean) =>
      whole ? `The ${what} moved in this block` : said(`The ${what} this transaction moved`);

    // ── Collateral ──
    const collRows: SheetRow[] = [];
    const emittedColl = !collWhole && ctx.collateralDelta != null ? Number(ctx.collateralDelta) : null;
    const collMove =
      emittedColl != null && emittedColl !== 0
        ? isLiq
          ? -Math.abs(emittedColl)
          : emittedColl
        : Math.abs(collAfter - collBefore) > Math.max(collBefore, collAfter, 1) * DUST && (!isLiq || collWhole)
          ? collAfter - collBefore
          : 0;
    if (collMove !== 0) {
      const emitted = emittedColl != null && emittedColl !== 0;
      collRows.push({
        key: "event-collateral",
        label: collWhole
          ? WORDS.blockChange
          : isLiq
            ? isSelf
              ? WORDS.selfLiq
              : WORDS.seized
            : collMove > 0
              ? WORDS.deposit
              : WORDS.withdraw,
        note: priceNote,
        amount: collAmt(
          `${collMove < 0 ? "−" : ""}${fmtColl(Math.abs(collMove))}`,
          emitted
            ? collateralDeltaProv(c, ctx.eventType, coords, ctx.raw?.collateralDelta)
            : stateChangeProv(`${c} collateral`, coords, {
                before: `${exactAbs(collBeforeExact, collBefore)} ${c}`,
                after: `${exactAbs(collAfterExact, collAfter)} ${c}`,
              }),
          `${collMove < 0 ? "−" : "+"}${exactAbs(emitted ? ctx.collateralDelta : decimalSub(collAfterExact, collBeforeExact), collMove)}`,
        ),
        usd:
          usdMarket && p != null
            ? cellOf(usdOf(ROW_PRICE_NOTES.moved, movedIn(c, collWhole), [collAt(collMove)]))
            : undefined,
        tip: collWhole ? TIPS.blockChange(`${c} collateral`) : said(TIPS.collEvent(c)),
      });
    }
    // The borrowed token the AMM held, where the transaction moved it.
    const convTaken = isLiq && !collWhole ? convertedTakenOf(ctx) : 0;
    const convMove = convTaken > 0 ? -convTaken : convBefore == null ? 0 : convAfter - convBefore;
    if (Math.abs(convMove) > Math.max(convHeld, convAfter, 1) * DUST) {
      collRows.push({
        key: "event-converted",
        label: WORDS.converted(b),
        amount: borAmt(
          signedText(convMove, formatNumber(Math.abs(convMove))).replace(/^\+/, ""),
          convTaken > 0
            ? liquidationConvertedProv(b, coords, ctx)
            : stateChangeProv(`${b} converted`, coords, {
                before: `${exactOf(convHeld)} ${b}`,
                after: `${exactOf(convAfter)} ${b}`,
              }),
          `${convMove < 0 ? "−" : "+"}${exactOf(Math.abs(convMove))}`,
        ),
        usd: usdMarket
          ? cellOf(usdOf(ROW_PRICE_NOTES.moved, movedIn(`converted ${b}`, collWhole), [crv(convMove)]))
          : undefined,
        tip: TIPS.convEvent(b),
      });
    }

    const collCarry: SheetSide["carry"] = [];
    const collBeforeName = collOwn ? "collateral just before this event" : "collateral at block − 1";
    const sold = soldSincePrevious(previousStated, { hadLoan: hadColl, collBefore });
    // The previous event of a block whose figures are whole is inside them, and
    // one that closed a loan left nothing this event started from.
    const collLast = hadColl && (!shared || (previousStated?.collateral ?? 0) > 0) && (!collWhole || place!.first);
    if (previousStated && collLast) {
      collCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: collAmt(fmtColl(previousStated.collateral), {
          kind: "chain",
          pclass: "state",
          words: LLAMALEND_EVENT_NOTES.heldLast,
          summary: `${c} collateral at the last event. The previous row's UserState after-image on ${formatDayMonth(previousStated.timestamp)}, the position's absolute collateral ${lastRan}.`,
          via: "the previous row's UserState after-image",
        }),
        tip: shared ? TIPS.lastOwn(`${c} collateral`) : TIPS.collLast(c),
      });
      if (sold != null)
        collCarry.push({
          key: "sold",
          label: WORDS.sold,
          amount: collAmt(`−${fmtColl(sold)}`, {
            kind: "chain-derived",
            pclass: "state",
            words: LLAMALEND_EVENT_NOTES.soldSince,
            summary: `${c} the AMM sold from the position's bands since the ${formatDayMonth(previousStated.timestamp)} event. The collateral that row's UserState stated, less ${collOwn ? "the collateral just before this event" : `Controller.user_state(user)[0] at ${before != null ? `block ${before}` : "the block before"}`}.`,
            formula: `last stated − ${collBeforeName}`,
            inputs: [
              {
                label: "last stated",
                value: `${exactOf(previousStated.collateral)} ${c}`,
                kind: "chain",
                pclass: "state",
              },
              {
                label: collBeforeName,
                value: `${exactAbs(collBeforeExact, collBefore)} ${c}`,
                kind: "chain",
                pclass: "state",
              },
            ],
          }),
          tip: collOwn ? TIPS.soldOwn(c) : TIPS.sold(c),
        });
    }
    const collBeforeValue = pBefore != null && convBefore != null ? collBefore * pBefore + convBefore : null;
    const beforeParts = [
      { label: "collateral", value: `${exactOf(collBefore)} ${c}` },
      { label: "converted", value: `${exactOf(convHeld)} ${b}` },
      ...(pBefore != null
        ? [
            {
              label: `${c} price at ${blockText(pricedBefore ? before : block)}`,
              value: `${pBeforeExact} ${b}`,
            },
          ]
        : []),
    ];
    const collBeforeRow: SheetRow | undefined = hadColl
      ? {
          key: "before",
          label: collWhole ? BLOCK_SHEET_WORDS.before : SHEET_WORDS.before,
          ...(convHeld > 0
            ? {}
            : {
                amount: collAmt(
                  fmtColl(collBefore),
                  collOwn
                    ? beforeOwnProv(c, "collateral", coords, collOwn, signedMove(collMove, ctx.collateralDelta))
                    : stateAtBlockProv(
                        `${c} collateral`,
                        "Controller.user_state(user)[0]",
                        before,
                        coords,
                        state.before.collateralRaw,
                      ),
                  exactAbs(collBeforeExact, collBefore),
                ),
              }),
          usd:
            collBeforeValue == null
              ? undefined
              : usdMarket
                ? cellOf(
                    usdOf(
                      LLAMALEND_EVENT_NOTES.heldUsdWorth,
                      said("The collateral just before this transaction", collWhole),
                      [collBeforeAt(collBefore), crv(convHeld)],
                      collOwn != null && convHeld === 0 && "before",
                    ),
                  )
                : convHeld > 0
                  ? {
                      text: `${fmtPrice(collBeforeValue)} ${b}`,
                      info: inBorrowedProv(
                        said("The collateral just before this transaction", collWhole),
                        b,
                        beforeParts,
                      ),
                    }
                  : undefined,
          tip: collOwn ? TIPS.collBeforeOwn(c) : said(TIPS.collBefore(c), collWhole),
        }
      : undefined;

    const afterParts = [
      { label: "collateral", value: `${exactOf(collAfter)} ${c}` },
      { label: "converted", value: `${exactOf(convAfter)} ${b}` },
      ...(p != null ? [{ label: `${c} price`, value: `${pExact} ${b}` }] : []),
    ];
    const collValue = p != null ? collAfter * p + convAfter : null;
    const collSide: SheetSide = {
      side: "collateral",
      ...blockSide(collWhole),
      icons: [c, ...(convAfter > 0 || convHeld > 0 ? [b] : [])],
      carry: collCarry,
      before: collBeforeRow,
      rows: collRows,
      total:
        collValue == null
          ? { none: WORDS.noPrice }
          : usdMarket
            ? cellOf(
                usdOf(
                  LLAMALEND_EVENT_NOTES.heldUsdWorth,
                  said("The collateral after this transaction", collWhole),
                  [collAt(collAfter), crv(convAfter)],
                  collOwn != null && "after",
                ),
              )
            : {
                text: `${fmtPrice(collValue)} ${b}`,
                info: inBorrowedProv(said("The collateral after this transaction", collWhole), b, afterParts),
              },
      // One asset where the AMM holds none of the borrowed token (decision 0042, point 9).
      totalAmount:
        convAfter > 0
          ? undefined
          : collAmt(
              fmtColl(collAfter),
              ctx.collateralAfter != null && !collWhole
                ? afterImageProv(c, "collateral", coords, ctx.raw?.collateralAfter)
                : stateAtBlockProv(
                    `${c} collateral`,
                    "Controller.user_state(user)[0]",
                    block,
                    coords,
                    state.after.collateralRaw,
                  ),
              exactAbs(collAfterExact, collAfter),
            ),
      totalTip: collOwn
        ? TIPS.collTotalOwn(c)
        : `${tipAt(TIPS.collTotal(c, b))}${collWhole ? TIPS.whyWhole(`${c} collateral`) : ""}`,
    };

    // ── Debt ──
    const debtRows: SheetRow[] = [];
    const emittedDebt = ctx.debtDelta != null ? Number(ctx.debtDelta) : null;
    const debtMove = debtWhole
      ? debtAfter - debtBefore
      : emittedDebt != null && emittedDebt !== 0
        ? isLiq
          ? -Math.abs(emittedDebt)
          : emittedDebt
        : 0;
    if (debtMove !== 0)
      debtRows.push({
        key: "event-debt",
        label: debtWhole
          ? WORDS.blockChange
          : isLiq
            ? isSelf
              ? WORDS.selfLiq
              : WORDS.cleared
            : debtMove > 0
              ? WORDS.borrow
              : WORDS.repay,
        amount: borAmt(
          `${debtMove < 0 ? "−" : ""}${formatNumber(Math.abs(debtMove))}`,
          debtWhole
            ? stateChangeProv(`${b} debt`, coords, {
                before: `${exactAbs(debtBeforeExact, debtBefore)} ${b}`,
                after: `${exactAbs(debtAfterExact, debtAfter)} ${b}`,
              })
            : debtDeltaProv(b, ctx.eventType, coords, ctx.raw?.debtDelta),
          debtWhole
            ? signedMove(debtMove, decimalSub(debtAfterExact, debtBeforeExact))
            : signedMove(debtMove, ctx.debtDelta),
        ),
        usd: usdMarket ? cellOf(usdOf(ROW_PRICE_NOTES.moved, movedIn(b, debtWhole), [crv(debtMove)])) : undefined,
        tip: debtWhole ? TIPS.blockChange(`${b} debt`) : said(TIPS.debtEvent(b)),
      });
    const debtBeforeProv = debtOwn
      ? beforeOwnProv(b, "debt", coords, debtOwn, signedMove(debtMove, ctx.debtDelta))
      : stateAtBlockProv(`${b} debt`, "Controller.user_state(user)[2]", before, coords, state.before.debtRaw);
    const debtAfterProv =
      ctx.debtAfter != null
        ? afterImageProv(b, "debt", coords, ctx.raw?.debtAfter)
        : stateAtBlockProv(`${b} debt`, "Controller.user_state(user)[2]", block, coords, state.after.debtRaw);
    // The debt carry: what the previous row stated, and the interest since.
    const debtCarry: SheetSide["carry"] = [];
    const debtBeforeName = debtOwn ? "debt just before this event" : "debt at block − 1";
    const lastDebt = previousStated?.debt;
    const interest = lastDebt ? debtBefore - lastDebt.amount : 0;
    // Interest is charged from one block to the next, so none falls between two
    // events of one block: a difference there leaves the last event's row out.
    const debtLast = !shared || place!.first || (!debtWhole && Math.abs(interest) <= Math.max(1e-9, debtBefore * 1e-9));
    if (lastDebt && lastDebt.amount > 0 && hadDebt && debtLast) {
      debtCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: borAmt(
          formatNumber(lastDebt.amount),
          {
            kind: "chain",
            pclass: "state",
            words: LLAMALEND_EVENT_NOTES.owedLast,
            summary: `${b} owed at the last event. The previous row's UserState after-image on ${formatDayMonth(lastDebt.timestamp)}, the position's debt ${lastRan}.`,
            via: "the previous row's UserState after-image",
          },
          exactOf(lastDebt.amount),
        ),
        usd: usdMarket
          ? cellOf(usdOf(ROW_PRICE_NOTES.held, "The debt at the last event", [crv(lastDebt.amount)]))
          : undefined,
        tip: shared ? TIPS.lastOwn(`${b} debt`) : TIPS.debtLast(b),
      });
      if (interest > 1e-9 && (!shared || place!.first))
        debtCarry.push({
          key: "interest",
          label: SHEET_WORDS.interest,
          amount: borAmt(
            formatNumber(interest),
            {
              kind: "chain-derived",
              pclass: "state",
              words: LLAMALEND_EVENT_NOTES.chargedSince,
              summary: `Interest on the ${b} debt since the ${formatDayMonth(lastDebt.timestamp)} event. ${debtOwn ? "The debt just before this event" : `Controller.user_state(user)[2] at ${before != null ? `block ${before}` : "the block before"}`}, less the debt that row stated.`,
              formula: `${debtBeforeName} − debt at the last event`,
              inputs: [
                {
                  label: debtBeforeName,
                  value: `${exactAbs(debtBeforeExact, debtBefore)} ${b}`,
                  kind: "chain",
                  pclass: "state",
                },
                {
                  label: "debt at the last event",
                  value: `${exactOf(lastDebt.amount)} ${b}`,
                  kind: "chain",
                  pclass: "state",
                },
              ],
            },
            exactOf(interest),
          ),
          usd: usdMarket
            ? cellOf(usdOf(ROW_PRICE_NOTES.interest, "The interest since the last event", [crv(interest)]))
            : undefined,
          tip: debtOwn ? TIPS.debtInterestOwn(b) : TIPS.debtInterest(b),
        });
    }
    const debtSide: SheetSide = {
      side: "debt",
      ...blockSide(debtWhole),
      icons: debtAfter > 0 || debtBefore > 0 ? [b] : [],
      carry: debtCarry,
      before: hadDebt
        ? {
            key: "before",
            label: debtWhole ? BLOCK_SHEET_WORDS.before : SHEET_WORDS.before,
            amount: borAmt(formatNumber(debtBefore), debtBeforeProv, exactAbs(debtBeforeExact, debtBefore)),
            usd: usdMarket
              ? cellOf(
                  usdOf(
                    ROW_PRICE_NOTES.held,
                    said("The debt just before this transaction", debtWhole),
                    [crv(debtBefore)],
                    debtOwn != null && "before",
                  ),
                )
              : undefined,
            tip: debtOwn ? TIPS.debtBeforeOwn(b) : said(TIPS.debtBefore(b), debtWhole),
          }
        : undefined,
      rows: debtRows,
      total: usdMarket
        ? cellOf(
            usdOf(
              ROW_PRICE_NOTES.held,
              said("The debt after this transaction", debtWhole),
              [crv(debtAfter)],
              debtOwn != null && "after",
            ),
          )
        : SHEET_NO_USD,
      totalAmount: borAmt(formatNumber(debtAfter), debtAfterProv, exactAbs(debtAfterExact, debtAfter)),
      totalTip: debtOwn
        ? TIPS.debtTotalOwn(b)
        : `${tipAt(TIPS.debtTotal(b))}${debtWhole ? TIPS.whyWhole(`${b} debt`) : ""}`,
    };

    // ── Risk ──
    const closed = !f.hasLoan;
    const hA = f.healthAfter;
    const hB = f.healthBefore;
    const pUpBefore = f.hadLoan ? n(state.before.pUpRaw, 18) : null;
    const pUp = f.pUpAfter;
    const risk: SheetStat[] = [
      {
        key: "health",
        label: WORDS.health,
        tip: tipAt(TIPS.health),
        value:
          hA != null
            ? {
                text: fmtHealth(hA),
                info: stateAtBlockProv("Health", "Controller.health(user, true)", block, coords, state.after.healthRaw),
                value: `${hA * 100}%`,
              }
            : { none: closed ? WORDS.noLoan : WORDS.unreadAtBlock },
        tone: hA != null && hA < 0 ? "text-red-600 dark:text-red-400" : undefined,
        change:
          hA != null && hB != null
            ? {
                text: changeText(hA - hB, healthPts),
                info: stateChangeProv("health", coords, { before: `${hB * 100}%`, after: `${hA * 100}%` }),
              }
            : null,
      },
      {
        key: "first-band",
        label: WORDS.firstBand,
        tip: TIPS.firstBand(c, b),
        value:
          pUp != null
            ? {
                text: `${fmtBandPrice(pUp)} ${b}`,
                info: stateAtBlockProv(
                  `${c} price at the top of the first band`,
                  "Controller.user_prices(user)[0]",
                  block,
                  coords,
                  state.after.pUpRaw,
                ),
                value: formatUnitsExact(state.after.pUpRaw, 18),
              }
            : { none: closed ? WORDS.noLoan : WORDS.unreadAtBlock },
        change:
          pUp != null && pUpBefore != null
            ? {
                text: changeText(pUp - pUpBefore, (x) => `${fmtBandPrice(x)} ${b}`),
                info: stateChangeProv("the price at the top of the first band", coords, {
                  before: `${formatUnitsExact(state.before.pUpRaw, 18)} ${b}`,
                  after: `${formatUnitsExact(state.after.pUpRaw, 18)} ${b}`,
                }),
              }
            : null,
      },
    ];
    // Health where the stat cannot state it: a closed loan's before, and a
    // liquidation's start of block where it crossed 0.
    const captions: ReactNode[] = [];
    if (closed && hB != null)
      captions.push(
        <span key="before">
          Health was{" "}
          <Prov
            info={stateAtBlockProv("Health", "Controller.health(user, true)", before, coords, state.before.healthRaw)}
            value={`${hB * 100}%`}
          >
            {fmtHealth(hB)}
          </Prov>{" "}
          at the block before.{" "}
        </span>,
      );
    if (f.healthStart != null && hB != null && f.healthStart < 0 !== hB < 0)
      captions.push(
        <span key="start">
          Health was{" "}
          <Prov
            info={{
              ...stateAtBlockProv("Health", "Controller.health(user, true)", block, coords),
              words: LLAMALEND_EVENT_NOTES.healthStart,
            }}
            value={`${f.healthStart * 100}%`}
          >
            {fmtHealth(f.healthStart)}
          </Prov>{" "}
          at the start of this block.
        </span>,
      );

    // ── Limits ──
    const holdings: SheetStat = {
      key: "amm-holdings",
      label: WORDS.holdings,
      tip: tipAt(TIPS.holdings(c, b)),
      value: f.hasLoan
        ? {
            text: (
              <>
                <Prov
                  info={
                    ctx.collateralAfter != null && !shared
                      ? afterImageProv(c, "collateral", coords, ctx.raw?.collateralAfter)
                      : stateAtBlockProv(
                          `${c} collateral`,
                          "Controller.user_state(user)[0]",
                          block,
                          coords,
                          state.after.collateralRaw,
                        )
                  }
                  value={exactAbs(
                    shared ? scaledRaw(state.after.collateralRaw, ctx.collateralDecimals) : collAfterExact,
                    f.collAfter,
                  )}
                >
                  {fmtColl(f.collAfter)}
                </Prov>{" "}
                {c} /{" "}
                <Prov
                  info={stateAtBlockProv(
                    `${b} converted`,
                    "Controller.user_state(user)[1]",
                    block,
                    coords,
                    state.after.convertedRaw,
                  )}
                  value={exactOf(f.convAfter)}
                >
                  {formatNumber(f.convAfter)}
                </Prov>{" "}
                {b}
              </>
            ),
          }
        : { none: WORDS.noLoan },
    };
    const limits: SheetStat[] = [holdings];

    // ── Parameters ──
    const n1 = f.n1After ?? (ctx.n1 != null ? Number(ctx.n1) : null);
    const n2 = f.n2After ?? (ctx.n2 != null ? Number(ctx.n2) : null);
    const bandsMoved = n1 != null && f.n1Before != null && f.n1Before !== n1;
    const dB = f.hadLoan ? f.discountBefore : null;
    const dA = f.hasLoan ? n(state.after.liquidationDiscountRaw, 18) : null;
    const params: SheetStat[] = [
      {
        key: "bands",
        label: WORDS.bands,
        tip: tipAt(TIPS.bands),
        value:
          n1 != null && n2 != null && f.hasLoan
            ? {
                text: `${n1} … ${n2} · ${Math.abs(n2 - n1) + 1} bands`,
                info:
                  ctx.n1 != null && ctx.n2 != null && !shared
                    ? tickPairProv(coords, ctx.n1, ctx.n2)
                    : stateAtBlockProv("Band ticks", "AMM.read_user_tick_numbers(user)", block, coords),
                value: `${n1} … ${n2}`,
              }
            : { none: closed ? WORDS.noLoan : WORDS.unreadAtBlock },
        change:
          bandsMoved && n1 != null
            ? {
                text: changeText(n1 - (f.n1Before ?? 0), (x) => `${x} ${x === 1 ? "tick" : "ticks"}`),
                info: stateChangeProv("the band ticks", coords, { before: String(f.n1Before), after: String(n1) }),
              }
            : null,
      },
      {
        key: "band-prices",
        label: WORDS.bandPrices,
        tip: TIPS.bandPrices(c, b),
        value:
          f.pUpAfter != null && f.pDownAfter != null
            ? {
                text: `${fmtBandPrice(f.pUpAfter)} → ${fmtBandPrice(f.pDownAfter)} ${b}`,
                info: stateAtBlockProv("Band prices", "Controller.user_prices(user)", block, coords),
                value: `${f.pUpAfter} → ${f.pDownAfter}`,
              }
            : { none: closed ? WORDS.noLoan : WORDS.unreadAtBlock },
      },
      {
        key: "liquidation-discount",
        label: WORDS.liqDiscount,
        tip: TIPS.liqDiscount,
        value:
          dA != null
            ? {
                text: pct(dA),
                info: stateAtBlockProv(
                  "Liquidation discount",
                  "Controller.liquidation_discounts(user)",
                  block,
                  coords,
                  state.after.liquidationDiscountRaw,
                ),
                value: String(dA),
              }
            : { none: closed ? WORDS.noLoan : WORDS.unreadAtBlock },
        change:
          dA != null && dB != null && Math.abs(dA - dB) > DUST
            ? {
                text: changeText(dA - dB, (x) => `${(x * 100).toFixed(2)} pts`),
                info: stateChangeProv("the liquidation discount", coords, {
                  before: `${exactOf(dB * 100)}%`,
                  after: `${exactOf(dA * 100)}%`,
                }),
              }
            : null,
      },
      ...(loanDiscount
        ? [
            {
              key: "loan-discount",
              label: WORDS.loanDiscount,
              tip: TIPS.loanDiscount,
              value: typeof loanDiscount === "string" ? { none: WORDS[loanDiscount] } : loanDiscount,
            },
          ]
        : []),
    ];

    return {
      sides: [collSide, debtSide],
      ...(collWhole && debtWhole ? { tx: String(block), txIs: "block" as const } : {}),
      ...(shared
        ? {
            levelsOf: "block" as const,
            topline: {
              figures: [
                { ...risk[0], label: WORDS.healthAt },
                { ...risk[1], label: WORDS.firstBandAt },
              ],
            },
          }
        : {}),
      panels: [
        {
          panel: "risk",
          ...(shared ? { name: WORDS.riskAt } : {}),
          rows: risk,
          caption: captions.length > 0 ? <>{captions}</> : undefined,
        },
        { panel: "limits", ...(shared ? { name: WORDS.limitsAt } : {}), rows: limits, breakdown: params },
      ],
    };
  });
}
