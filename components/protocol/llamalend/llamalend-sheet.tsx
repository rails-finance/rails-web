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
// of the position's bands. Limits: what the AMM holds and the borrow rate; the
// bands, their prices and the discounts as parameters. A row the page does not
// read stands with its label and tip, "Not read on this page".

import type { ReactNode } from "react";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { changeText } from "@/components/shared/change-swap-value";
import {
  SHEET_NO_USD,
  SHEET_WORDS,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import type { LlamalendContext } from "@/lib/shared/types/event-shape";
import type { LlamalendEventState } from "@/lib/llamalend/use-event-state";
import {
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
import { decimalSub, exactAbs, formatExactDecimal, formatNumber, formatUnitsExact } from "@/lib/utils/format";
import { amountsUsd, cellOf, type PricedAmount } from "@/lib/shared/sheet-usd-rows";
import { priceText } from "@/lib/shared/shown-usd";

const UNREAD = "Not read on this page";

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
  health: "Health",
  firstBand: "Price to the first band",
  holdings: "What the AMM holds",
  rate: "Borrow rate",
  bands: "Bands",
  bandPrices: "Band prices",
  loanDiscount: "Loan discount",
  liqDiscount: "Liquidation discount",
  noLoan: "No loan",
  unreadAtBlock: "Not read at this block",
  noPrice: "No price read at this block",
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
  // Where the block is shared: the event's log in place of the read before it.
  ownLast: (sym: string) => `The ${sym} the previous row's UserState stated once that event had run.`,
  ownSold: (c: string) =>
    `The ${c} the AMM sold from the position's bands between the previous event and this one: the collateral that row stated, less the collateral just before this event, from its log.`,
  ownInterest: (b: string) =>
    `The interest the ${b} debt accrued since the previous event: the debt just before this event, from its log, less the debt that row stated.`,
  collBefore: (c: string) =>
    `The ${c} collateral just before this transaction, read from the Controller at the block before and valued at the AMM's oracle price there.`,
  collTotal: (c: string, b: string) =>
    `The collateral after this transaction, the ${c} in the bands and any ${b} the AMM holds from selling it, valued at the AMM's oracle price at this block. With no ${b} held, the ${c} amount stands beside the value.`,
  ownBefore: (sym: string) =>
    `The ${sym} just before this event: the balance its log states after it, less what it moved.`,
  ownAfter: (sym: string) => `The ${sym} owed after this event, as its log states it.`,
  debtEvent: (b: string) => `The ${b} this transaction borrowed or repaid, from the log's loan field.`,
  debtBefore: (b: string) =>
    `The ${b} owed just before this transaction, read from the Controller at the block before.`,
  debtLast: (b: string) => `The ${b} owed once the previous transaction had run, from that row's log.`,
  debtInterest: (b: string) =>
    `The interest the ${b} debt accrued since the previous transaction: the debt at the block before this one less the debt that row stated.`,
  debtTotal: (b: string) => `The ${b} owed after this transaction, read from the Controller at this block.`,
  health:
    "The Controller's health for the position after this transaction, with the AMM's holdings counted; below 0 anyone may liquidate it.",
  firstBand: (c: string, b: string) =>
    `The ${c} price in ${b} at which the AMM starts selling the position's collateral, the top of its highest band, from the Controller at this block.`,
  holdings: (c: string, b: string) =>
    `What the AMM holds for the position after this transaction: the ${c} still in its bands and the ${b} from collateral it sold, from the Controller at this block.`,
  rate: "The yearly rate the market charged its borrowers at this block, set by the market's monetary policy.",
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
const pct = (fraction: number) =>
  `${(fraction * 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const signedText = (v: number, text: string) => `${v < 0 ? "−" : "+"}${text}`;
const healthPts = (a: number) =>
  `${(a * 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pts`;
const DUST = 1e-12;

/** A figure in a market whose borrowed token is not crvUSD: stated in it. */
const inBorrowedProv = (what: string, b: string, parts: { label: string; value: string }[]): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  summary: `${what}, in ${b}. The collateral at the market's AMM oracle price (price_oracle, ${b} per collateral) at this block, plus any ${b} the AMM holds. This market borrows ${b}, so its figures stay in ${b}.`,
  formula: "collateral × oracle price + converted",
  inputs: parts.map((p) => ({ label: p.label, value: p.value, kind: "chain" as const, pclass: "state" as const })),
});

/** The sheet, from the read at block − 1 and at the event's block. */
export function llamalendSheet({
  ctx,
  state,
  f,
  coords,
  previousStated,
  place,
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
  collateralAddress?: string;
  borrowedAddress?: string;
}): EventSheet {
  const c = ctx.collateralSymbol;
  const b = ctx.borrowedSymbol;
  // The event's block and the one before; an event that names no block
  // names none on its rows (ui-jobs 743).
  const block = coords.blockNumber ?? null;
  const before = block != null ? block - 1 : null;
  const blockText = (b: number | null) =>
    b != null ? `block ${b.toLocaleString("en-US")}` : "a block this read does not name";
  const usdMarket = ctx.borrowedIsCrvusd;
  const p = f.priceAfter;
  const isLiq = ctx.eventType === "liquidation";
  const isSelf = ctx.role === "self" || ctx.selfLiquidation === true;

  const convTaken = isLiq && ctx.convertedTaken != null ? Math.abs(Number(ctx.convertedTaken)) : 0;
  // In a block that holds another of the position's events the two reads are
  // the block's, so a side is what the event's log states; where it states
  // none, the side is the block's and says so.
  const own = place ? llamalendOwnBalances(ctx, f) : null;
  const ownColl = own?.collateral ?? null;
  const ownDebt = own?.debt ?? null;
  const unit = (side: typeof ownColl) => (!place ? "transaction" : side ? "event" : "block");
  /** A side's sentence, of the event or the block where the block is shared. */
  const said = (text: string, side: typeof ownColl) => text.replace("this transaction", `this ${unit(side)}`);
  /** The event's row, named so between a side's lines where they are the block's. */
  const ownRow = (label: string, side: typeof ownColl) => (place && !side ? `${label} · this event` : label);
  const ownSaid = (text: string) => (place ? text.replace("this transaction", "this event") : text);
  const sideWords = (side: typeof ownColl, moved: boolean) =>
    place && !side
      ? { after: "After this block", untouched: moved ? "After this block" : "Not changed in this block" }
      : {};
  /** What a previous row's balance stood after. */
  const lastRan = `once that ${place ? "event" : "transaction"} had run`;
  const beforeLabel = (side: typeof ownColl) => (place && !side ? "Before this block" : SHEET_WORDS.before);
  const hadLoan = ownDebt ? Number(ownDebt.before) > 0 : f.hadLoan;

  const collAfter = ownColl ? Number(ownColl.after) : (f.collAfter ?? 0);
  // A log states the collateral only where the AMM holds none converted, so
  // there was some before the event only if it closed the loan.
  const convAfter = ownColl ? 0 : (f.convAfter ?? 0);
  const collBefore = ownColl ? Number(ownColl.before) : (f.collBefore ?? 0);
  const convBefore = !ownColl
    ? (f.convBefore ?? 0)
    : isLiq
      ? convTaken
      : collAfter === 0 && place?.first
        ? (f.convBefore ?? 0)
        : 0;
  const debtAfter = ownDebt ? Number(ownDebt.after) : (f.debtAfter ?? 0);
  const debtBefore = ownDebt ? Number(ownDebt.before) : (f.debtBefore ?? 0);
  // The previous row's balance leads to a side that is the event's, or the
  // block's where the event is its first.
  const carries = (side: typeof ownColl) => !place || side != null || place.first;
  // The same amounts as decimal strings, which the receipts key: the row's
  // after-image where it states one, else the read's raw scaled (0 with no loan).
  const scaledRaw = (side: LlamalendEventState["after"], raw: string | null, decimals: number) =>
    side.hasLoan && raw != null ? formatUnitsExact(raw, decimals) : "0";
  const collAfterExact =
    ctx.collateralAfter ?? scaledRaw(state.after, state.after.collateralRaw, ctx.collateralDecimals);
  const collBeforeExact =
    ownColl?.before ?? scaledRaw(state.before, state.before.collateralRaw, ctx.collateralDecimals);
  const debtAfterExact = ctx.debtAfter ?? scaledRaw(state.after, state.after.debtRaw, ctx.borrowedDecimals);
  const debtBeforeExact = ownDebt?.before ?? scaledRaw(state.before, state.before.debtRaw, ctx.borrowedDecimals);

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
  // A side that is the event's, from its log and not the reads.
  const OWN_VIA = "the event's UserState log and the AMM's reads · the collateral × price_oracle, crvUSD at $1";
  const ownNote = (side: typeof ownColl, when: "before" | "after", converted = 0) =>
    !side || converted > 0
      ? undefined
      : when === "after"
        ? "as this event's log states it"
        : "this event's log: the balance after it, less what it moved";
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
  const pBefore = f.priceBefore ?? p;
  const collBeforeAt = (amount: number): PricedAmount =>
    f.priceBefore != null
      ? { symbol: c, amount, price: f.priceBefore, block: before, priceNote: oracleAt(before) }
      : {
          ...collAt(amount),
          priceNote: `Not complete: ${oracleAt(block)}, this event's block; ${
            ownColl
              ? `the price at ${before != null ? blockText(before) : "the block before"} was not read`
              : `the collateral is read at ${before != null ? blockText(before) : "the block before"}, whose price was not read`
          }`,
        };
  const crv = (amount: number): PricedAmount => ({
    symbol: b,
    amount,
    price: 1,
    face: true,
    priceNote: `1 ${b} is counted as $1`,
  });
  const usdOf = (what: string, xs: PricedAmount[], side: typeof ownColl = ownColl, amountNote?: string) =>
    amountsUsd(`${said(what, side)}, in USD`, xs, {
      amountNote: amountNote ?? "as the Controller states it",
      via: amountNote ? OWN_VIA : VIA,
    });

  // ── Collateral ──
  const collRows: SheetRow[] = [];
  const emittedColl = ctx.collateralDelta != null ? Number(ctx.collateralDelta) : null;
  const collMove =
    emittedColl != null && emittedColl !== 0
      ? isLiq
        ? -Math.abs(emittedColl)
        : emittedColl
      : !place && Math.abs(collAfter - collBefore) > Math.max(collBefore, collAfter, 1) * DUST && !isLiq
        ? collAfter - collBefore
        : 0;
  if (collMove !== 0) {
    const emitted = emittedColl != null && emittedColl !== 0;
    collRows.push({
      key: "event-collateral",
      label: ownRow(
        isLiq ? (isSelf ? WORDS.selfLiq : WORDS.seized) : collMove > 0 ? WORDS.deposit : WORDS.withdraw,
        ownColl,
      ),
      note: priceNote,
      amount: collAmt(
        `${collMove < 0 ? "−" : ""}${fmtColl(Math.abs(collMove))}`,
        emitted
          ? collateralDeltaProv(c, ctx.eventType, coords, ctx.raw?.collateralDelta)
          : stateChangeProv(`${c} collateral`, coords, !!place),
        `${collMove < 0 ? "−" : "+"}${exactAbs(emitted ? ctx.collateralDelta : decimalSub(collAfterExact, collBeforeExact), collMove)}`,
      ),
      usd:
        usdMarket && p != null
          ? cellOf(usdOf(ownSaid(`The ${c} this transaction moved`), [collAt(collMove)]))
          : undefined,
      tip: ownSaid(TIPS.collEvent(c)),
    });
  }
  // The borrowed token the AMM held, where the transaction moved it.
  const convMove = convTaken > 0 ? -convTaken : convAfter - convBefore;
  if (Math.abs(convMove) > Math.max(convBefore, convAfter, 1) * DUST) {
    collRows.push({
      key: "event-converted",
      // A liquidation's log states what it took; else the change is the block's.
      label: convTaken > 0 ? ownRow(WORDS.converted(b), ownColl) : WORDS.converted(b),
      amount: borAmt(
        signedText(convMove, formatNumber(Math.abs(convMove))).replace(/^\+/, ""),
        convTaken > 0
          ? liquidationConvertedProv(b, coords, ctx.raw?.convertedTaken)
          : stateChangeProv(`${b} converted`, coords, !!place),
        `${convMove < 0 ? "−" : "+"}${formatExactDecimal(String(Math.abs(convMove)))}`,
      ),
      usd: usdMarket
        ? cellOf(
            usdOf(
              place && !ownColl && convTaken === 0
                ? `The converted ${b} moved in this block`
                : ownSaid(`The converted ${b} this transaction moved`),
              [crv(convMove)],
            ),
          )
        : undefined,
      tip: TIPS.convEvent(b),
    });
  }

  const collCarry: SheetSide["carry"] = [];
  const sold = soldSincePrevious(previousStated, { ...f, hadLoan, collBefore });
  if (previousStated && hadLoan && carries(ownColl)) {
    collCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: collAmt(fmtColl(previousStated.collateral), {
        kind: "chain",
        pclass: "state",
        summary: `${c} collateral at the last event. The previous row's UserState after-image on ${formatDayMonth(previousStated.timestamp)}, the position's absolute collateral ${lastRan}.`,
        via: "the previous row's UserState after-image",
      }),
      tip: place ? TIPS.ownLast(`${c} collateral`) : TIPS.collLast(c),
    });
    if (sold != null)
      collCarry.push({
        key: "sold",
        label: WORDS.sold,
        amount: collAmt(`−${fmtColl(sold)}`, {
          kind: "chain-derived",
          pclass: "state",
          summary: `${c} the AMM sold from the position's bands since the ${formatDayMonth(previousStated.timestamp)} event. The collateral that row's UserState stated, less ${ownColl ? "the collateral just before this event: its log's balance after it, less what it moved" : `Controller.user_state(user)[0] at ${before != null ? `block ${before}` : "the block before"}`}.`,
          formula: ownColl ? "last stated − collateral just before" : "last stated − collateral at block − 1",
        }),
        tip: ownColl ? TIPS.ownSold(c) : TIPS.sold(c),
      });
  }
  const collBeforeValue = pBefore != null ? collBefore * pBefore + convBefore : null;
  const beforeParts = [
    { label: "collateral", value: `${formatExactDecimal(String(collBefore))} ${c}` },
    { label: "converted", value: `${formatExactDecimal(String(convBefore))} ${b}` },
    ...(pBefore != null
      ? [
          {
            label: `${c} price at ${blockText(f.priceBefore != null ? before : block)}`,
            value: `${pBefore} ${b}`,
          },
        ]
      : []),
  ];
  const collBeforeRow: SheetRow | undefined = hadLoan
    ? {
        key: "before",
        label: beforeLabel(ownColl),
        ...(convBefore > 0
          ? {}
          : {
              amount: collAmt(
                fmtColl(collBefore),
                ownColl
                  ? beforeOwnProv(
                      `${c} collateral`,
                      coords,
                      `${ownColl.after} ${c}`,
                      `${ctx.collateralDelta ?? "0"} ${c}`,
                    )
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
                    "The collateral just before this transaction",
                    [collBeforeAt(collBefore), crv(convBefore)],
                    ownColl,
                    ownNote(ownColl, "before", convBefore),
                  ),
                )
              : convBefore > 0
                ? {
                    text: `${fmtPrice(collBeforeValue)} ${b}`,
                    info: inBorrowedProv(said("The collateral just before this transaction", ownColl), b, beforeParts),
                  }
                : undefined,
        tip: ownColl ? TIPS.ownBefore(c) : said(TIPS.collBefore(c), ownColl),
      }
    : undefined;

  const afterParts = [
    { label: "collateral", value: `${formatExactDecimal(String(collAfter))} ${c}` },
    { label: "converted", value: `${formatExactDecimal(String(convAfter))} ${b}` },
    ...(p != null ? [{ label: `${c} price`, value: `${p} ${b}` }] : []),
  ];
  const collValue = p != null ? collAfter * p + convAfter : null;
  const collSide: SheetSide = {
    side: "collateral",
    icons: [c, ...(convAfter > 0 || convBefore > 0 ? [b] : [])],
    carry: collCarry,
    before: collBeforeRow,
    rows: collRows,
    total:
      collValue == null
        ? { none: WORDS.noPrice }
        : usdMarket
          ? cellOf(
              usdOf(
                "The collateral after this transaction",
                [collAt(collAfter), crv(convAfter)],
                ownColl,
                ownNote(ownColl, "after", convAfter),
              ),
            )
          : {
              text: `${fmtPrice(collValue)} ${b}`,
              info: inBorrowedProv(said("The collateral after this transaction", ownColl), b, afterParts),
            },
    // One asset where the AMM holds none of the borrowed token (decision 0042, point 9).
    totalAmount:
      convAfter > 0
        ? undefined
        : collAmt(
            fmtColl(collAfter),
            ctx.collateralAfter != null
              ? afterImageProv(c, "collateral", coords, ctx.raw?.collateralAfter, !!place)
              : stateAtBlockProv(
                  `${c} collateral`,
                  "Controller.user_state(user)[0]",
                  block,
                  coords,
                  state.after.collateralRaw,
                ),
            exactAbs(collAfterExact, collAfter),
          ),
    totalTip: said(TIPS.collTotal(c, b), ownColl),
    ...sideWords(ownColl, collAfterExact !== collBeforeExact || convAfter !== convBefore),
  };

  // ── Debt ──
  const debtRows: SheetRow[] = [];
  const emittedDebt = ctx.debtDelta != null ? Number(ctx.debtDelta) : null;
  const debtMove = emittedDebt != null && emittedDebt !== 0 ? (isLiq ? -Math.abs(emittedDebt) : emittedDebt) : 0;
  if (debtMove !== 0)
    debtRows.push({
      key: "event-debt",
      label: ownRow(
        isLiq ? (isSelf ? WORDS.selfLiq : WORDS.cleared) : debtMove > 0 ? WORDS.borrow : WORDS.repay,
        ownDebt,
      ),
      amount: borAmt(
        `${debtMove < 0 ? "−" : ""}${formatNumber(Math.abs(debtMove))}`,
        debtDeltaProv(b, ctx.eventType, coords, ctx.raw?.debtDelta),
        `${debtMove < 0 ? "−" : "+"}${exactAbs(ctx.debtDelta, debtMove)}`,
      ),
      usd: usdMarket ? cellOf(usdOf(ownSaid(`The ${b} this transaction moved`), [crv(debtMove)])) : undefined,
      tip: ownSaid(TIPS.debtEvent(b)),
    });
  const debtBeforeProv = ownDebt
    ? beforeOwnProv(`${b} debt`, coords, `${ownDebt.after} ${b}`, `${ctx.debtDelta ?? "0"} ${b}`)
    : stateAtBlockProv(`${b} debt`, "Controller.user_state(user)[2]", before, coords, state.before.debtRaw);
  const debtAfterProv =
    ctx.debtAfter != null
      ? afterImageProv(b, "debt", coords, ctx.raw?.debtAfter, !!place)
      : stateAtBlockProv(`${b} debt`, "Controller.user_state(user)[2]", block, coords, state.after.debtRaw);
  // The debt carry: what the previous row stated, and the interest since.
  const debtCarry: SheetSide["carry"] = [];
  const lastDebt = previousStated?.debt;
  if (lastDebt && lastDebt.amount > 0 && hadLoan && carries(ownDebt)) {
    debtCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: borAmt(
        formatNumber(lastDebt.amount),
        {
          kind: "chain",
          pclass: "state",
          summary: `${b} owed at the last event. The previous row's UserState after-image on ${formatDayMonth(lastDebt.timestamp)}, the position's debt ${lastRan}.`,
          via: "the previous row's UserState after-image",
        },
        formatExactDecimal(String(lastDebt.amount)),
      ),
      usd: usdMarket ? cellOf(usdOf("The debt at the last event", [crv(lastDebt.amount)])) : undefined,
      tip: place ? TIPS.ownLast(`${b} debt`) : TIPS.debtLast(b),
    });
    const interest = debtBefore - lastDebt.amount;
    if (interest > 1e-9)
      debtCarry.push({
        key: "interest",
        label: SHEET_WORDS.interest,
        amount: borAmt(
          formatNumber(interest),
          {
            kind: "chain-derived",
            pclass: "state",
            summary: `Interest on the ${b} debt since the ${formatDayMonth(lastDebt.timestamp)} event. ${ownDebt ? "The debt just before this event (its log's balance after it, less what it moved)" : `Controller.user_state(user)[2] at ${before != null ? `block ${before}` : "the block before"}`}, less the debt that row stated.`,
            formula: ownDebt
              ? "debt just before − debt at the last event"
              : "debt at block − 1 − debt at the last event",
          },
          formatExactDecimal(String(interest)),
        ),
        usd: usdMarket ? cellOf(usdOf("The interest since the last event", [crv(interest)])) : undefined,
        tip: ownDebt ? TIPS.ownInterest(b) : TIPS.debtInterest(b),
      });
  }
  const debtSide: SheetSide = {
    side: "debt",
    icons: debtAfter > 0 || debtBefore > 0 ? [b] : [],
    carry: debtCarry,
    before: hadLoan
      ? {
          key: "before",
          label: beforeLabel(ownDebt),
          amount: borAmt(formatNumber(debtBefore), debtBeforeProv, exactAbs(debtBeforeExact, debtBefore)),
          usd: usdMarket
            ? cellOf(
                usdOf("The debt just before this transaction", [crv(debtBefore)], ownDebt, ownNote(ownDebt, "before")),
              )
            : undefined,
          tip: ownDebt ? TIPS.ownBefore(b) : said(TIPS.debtBefore(b), ownDebt),
        }
      : undefined,
    rows: debtRows,
    total: usdMarket
      ? cellOf(usdOf("The debt after this transaction", [crv(debtAfter)], ownDebt, ownNote(ownDebt, "after")))
      : SHEET_NO_USD,
    totalAmount: borAmt(formatNumber(debtAfter), debtAfterProv, exactAbs(debtAfterExact, debtAfter)),
    totalTip: ownDebt ? TIPS.ownAfter(b) : said(TIPS.debtTotal(b), ownDebt),
    ...sideWords(ownDebt, debtAfterExact !== debtBeforeExact),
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
      tip: place ? TIPS.health.replace("this transaction", "this block") : TIPS.health,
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
          ? { text: changeText(hA - hB, healthPts), info: stateChangeProv("health", coords, !!place) }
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
              value: String(pUp),
            }
          : { none: closed ? WORDS.noLoan : WORDS.unreadAtBlock },
      change:
        pUp != null && pUpBefore != null
          ? {
              text: changeText(pUp - pUpBefore, (x) => `${fmtBandPrice(x)} ${b}`),
              info: stateChangeProv("the price at the top of the first band", coords, !!place),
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
          info={stateAtBlockProv("Health", "Controller.health(user, true)", block, coords)}
          value={`${f.healthStart * 100}%`}
        >
          {fmtHealth(f.healthStart)}
        </Prov>{" "}
        at the start of this block.
      </span>,
    );

  // ── Limits ──
  const held = place ? (f.collAfter ?? 0) : collAfter;
  const heldExact = place ? scaledRaw(state.after, state.after.collateralRaw, ctx.collateralDecimals) : collAfterExact;
  const heldConv = f.convAfter ?? 0;
  const holdings: SheetStat = {
    key: "amm-holdings",
    label: WORDS.holdings,
    tip: TIPS.holdings(c, b),
    value: f.hasLoan
      ? {
          text: (
            <>
              <Prov
                info={
                  ctx.collateralAfter != null && !place
                    ? afterImageProv(c, "collateral", coords, ctx.raw?.collateralAfter)
                    : stateAtBlockProv(
                        `${c} collateral`,
                        "Controller.user_state(user)[0]",
                        block,
                        coords,
                        state.after.collateralRaw,
                      )
                }
                value={exactAbs(heldExact, held)}
              >
                {fmtColl(held)}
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
                value={formatExactDecimal(String(heldConv))}
              >
                {formatNumber(heldConv)}
              </Prov>{" "}
              {b}
            </>
          ),
        }
      : { none: WORDS.noLoan },
  };
  const limits: SheetStat[] = [
    holdings,
    { key: "borrow-rate", label: WORDS.rate, tip: TIPS.rate, value: { none: UNREAD } },
  ];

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
      tip: TIPS.bands,
      value:
        n1 != null && n2 != null && f.hasLoan
          ? {
              text: `${n1} … ${n2} · ${Math.abs(n2 - n1) + 1} bands`,
              info:
                ctx.n1 != null && ctx.n2 != null && !place
                  ? tickPairProv(coords, ctx.n1, ctx.n2)
                  : stateAtBlockProv("Band ticks", "AMM.read_user_tick_numbers(user)", block, coords),
              value: `${n1} … ${n2}`,
            }
          : { none: closed ? WORDS.noLoan : WORDS.unreadAtBlock },
      change:
        bandsMoved && n1 != null
          ? {
              text: changeText(n1 - (f.n1Before ?? 0), (x) => `${x} ${x === 1 ? "tick" : "ticks"}`),
              info: stateChangeProv("the band ticks", coords, !!place),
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
    { key: "loan-discount", label: WORDS.loanDiscount, tip: TIPS.loanDiscount, value: { none: UNREAD } },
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
              info: stateChangeProv("the liquidation discount", coords, !!place),
            }
          : null,
    },
  ];

  // A side that is the block's says why.
  const ofBlock = [...(ownColl ? [] : ["Collateral"]), ...(ownDebt ? [] : ["Debt"])];
  const unstated =
    place && ofBlock.length > 0
      ? ` ${ofBlock.join(" and ")} ${ofBlock.length > 1 ? "are" : "is"} the whole block’s too, because this event’s log does not state ${ofBlock.length > 1 ? "them" : "it"} in full.`
      : "";

  return {
    sides: [collSide, debtSide],
    panels: [
      { panel: "risk", rows: risk, caption: captions.length > 0 ? <>{captions}</> : undefined },
      { panel: "limits", rows: limits, breakdown: params },
    ],
    ...(place
      ? {
          note: `Risk and Limits are read after the whole block, which holds ${place.events} of this position’s events.${unstated}`,
        }
      : {}),
  };
}
