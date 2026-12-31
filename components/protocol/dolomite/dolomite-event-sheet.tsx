"use client";

// Dolomite's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330), from the
// page's replay of the account (lib/dolomite/flows.ts over lib/shared/
// ctoken-flows.ts `ctokenEventStates`, handed down through
// `CTokenLedgerContext`): the figures the account cells state, laid out as the
// shared sheet (components/shared/event-sheet.tsx) the way Moonwell's
// replay-driven sheet lays them out. A Dolomite balance is signed per market:
// above zero it sits on the Collateral side, below zero on the Debt side.
//
// Per side: the account's total once the previous transaction had run ("Last
// event"), each market's interest since it, the market move between them, the
// total before this transaction, each market the transaction moved, and the
// total after. With the breakdown on, the Debt side lists every market owed
// and the ones repaid. Risk (margin ratio, how far the collateral can fall)
// and Limits (borrowing limit used, still borrowable, the minimum margin and
// each market's margin premium) need the core's adjusted values at the
// event's block, which the page does not read: their rows stand with their
// labels and tips, unread.

import { amountRow } from "@/lib/shared/leg-rows";
import { sumRows } from "@/lib/shared/sum-receipt";
import { useContext } from "react";
import { leftOutRows } from "@/components/shared/partial-total";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import type { Provenance } from "@/components/shared/provenance";
import {
  SHEET_WORDS,
  wholeTransaction,
  debtUnseen,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { CTokenLedgerContext } from "@/components/shared/ctoken-event-ledger";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import { fmtPositionAmount } from "@/components/shared/position-row";
import type { CTokenEventState } from "@/lib/shared/ctoken-flows";
import { assetsMovedTo, txEventsOf, type AssetBalance } from "@/lib/shared/flow-focus";
import { REPLAY_VIA as VIA, replayNotes, replayTotals } from "@/lib/shared/replay-totals";
import { moveOf, txMoves, type TxLine, type TxMoves } from "@/lib/shared/tx-lines";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import {
  amountsUsd,
  cellOf,
  grownNote,
  grownProv,
  marketMoveUsd,
  oldPriceOf,
  type PricedAmount,
} from "@/lib/shared/sheet-usd-rows";
import { priceText } from "@/lib/shared/shown-usd";
import type { DolomiteContext } from "@/lib/shared/types/event-shape";
import { balanceChangeProv, type DolomiteCoords } from "@/lib/dolomite/event-provenance";
import type { DolomiteEvent } from "@/lib/dolomite/explainer-clauses";
import { decimalSub, DIFFERENCE_NOTE, differenceValue, formatExactDecimal } from "@/lib/utils/format";
import { AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import { balanceNote, ROW_PRICE_NOTES } from "@/lib/shared/event-notes";
import { printCount } from "@/lib/shared/plural";

// Each dollar cell is its rows' cents, shown to the dollar, each price named
// with its block (lib/shared/sheet-usd-rows.ts, ui-jobs 743).
const INTEREST_NOTE = "the balance just before this transaction less the balance once the previous one had run";

const DUST = 1e-9;

const WORDS = {
  margin: "Margin ratio",
  fall: "Collateral can fall",
  limit_used: "Borrowing limit used",
  borrowable: "Still borrowable",
  min_margin: "Minimum margin",
  premium: (sym: string) => `${sym} margin premium`,
  unread: "Not read on this page",
  no_price: "A market here has no price",
};

const sideWords = (side: FlowSide) =>
  side === "collateral"
    ? { name: "collateral", act: "earned", held: "supplied", bal: "its par times the market's supply index" }
    : { name: "debt", act: "accrued", held: "borrowed", bal: "its par below zero times the market's borrow index" };

/** Each row's read-more: what the figure is and where it is read. */
const TIPS = {
  last: (side: FlowSide) =>
    `The ${sideWords(side).name}'s total in dollars once the previous transaction on this timeline had run, from the balance rows the page replays.`,
  interest: (side: FlowSide) =>
    `The interest every ${sideWords(side).held} market ${sideWords(side).act} between the previous event and this one, at Dolomite's latest oracle prices by this event.`,
  interestAsset: (side: FlowSide, sym: string) =>
    `The ${sym} the ${side === "collateral" ? "supply earned" : "debt accrued"} since the previous event: the balance just before this transaction less the balance after the previous one.`,
  market: (side: FlowSide) =>
    `The change Dolomite's oracle prices made to the dollar value of the ${sideWords(side).name} held between the previous event and this one.`,
  before: (side: FlowSide) =>
    `The ${sideWords(side).name}'s total in dollars just before this transaction, each market's balance at Dolomite's latest oracle price by this event.`,
  event: (side: FlowSide, sym: string) =>
    `The ${sym} this transaction moved on the ${sideWords(side).held} side, the balance after less before at this block's index, at Dolomite's latest ${sym} oracle price by this event.`,
  line: (side: FlowSide, sym: string) =>
    `The ${sym} moved under this name in this transaction, which moved ${sym} both ways on the ${sideWords(side).held} side, at Dolomite's latest ${sym} oracle price by this event.`,
  asset: (sym: string) =>
    `The ${sym} owed after this transaction, its par below zero times the market's borrow index, at Dolomite's latest ${sym} oracle price by this event.`,
  repaid: "The assets this account once borrowed and owes none of after this transaction.",
  total: (side: FlowSide) =>
    `The ${sideWords(side).name}'s total in dollars after this transaction: each ${side === "collateral" ? "balance above zero" : "balance below zero"}, ${sideWords(side).bal}, at Dolomite's latest oracle price by this event. Where the side holds one market, its amount stands beside the dollars.`,
  margin:
    "The account's supply over its debt after this transaction, each adjusted by its market's margin premium, as the core's getAdjustedAccountValues states them; at the minimum margin the account can be liquidated.",
  fall: "How far the collateral's total value can fall, the debt's value held, before the margin ratio reaches the minimum margin: one less the minimum over the margin ratio.",
  limit_used:
    "The adjusted debt as a share of the borrowing limit, the adjusted supply over the minimum margin; Dolomite liquidates the account at 100%.",
  borrowable:
    "What the account could still borrow in dollars after this transaction before its margin ratio reaches the minimum margin, the markets' margin premiums counted.",
  min_margin:
    "The lowest margin ratio the account may hold: one plus the core's getMarginRatioForAccount, the account's risk override where one is set.",
  premium: (sym: string) =>
    `The ${sym} market's margin premium from the core's getMarketMarginPremium, set by governance: it raises the margin a ${sym} balance needs on either side.`,
};

/** A market's balance change across the transaction, where no single leg
 *  states it. */
const changeProv = (side: FlowSide, sym: string, b: AssetBalance): Provenance => ({
  kind: "chain-derived",
  words: AAVE_EVENT_NOTES.acrossTransaction,
  summary: `${sym} ${side === "collateral" ? "supply" : "debt"} change in this transaction. The balance once the transaction had run less the balance just before it, as the market's rows state them.`,
  formula: "after − before",
  inputs: [amountRow("after", b.amount, sym), amountRow("before", b.before, sym)],
});

/** What one of the transaction's lines moved, where it moved the market both ways. */
const lineProv = (side: FlowSide, sym: string, word: string, n: number): Provenance => ({
  kind: "chain-derived",
  words: AAVE_EVENT_NOTES.line,
  summary: `${sym} moved by ${word} in this transaction. ${
    n > 1
      ? `The sum of its ${printCount(n)} events, each the market's ${side === "collateral" ? "supply" : "debt"} after the event less before it, as its row states them.`
      : `The market's ${side === "collateral" ? "supply" : "debt"} after its event less before it, as its row states it.`
  }`,
  formula: "Σ (after − before)",
  inputs: sumRows({ events: n, within: "one transaction" }),
});

/** A market's balance once the transaction had run. */
const balanceProv = (side: FlowSide, sym: string): Provenance => ({
  kind: "chain-derived",
  words: balanceNote(side === "collateral" ? "supply" : "debt", "after", "transaction", "account"),
  summary: `${sym} ${side === "collateral" ? "supplied" : "owed"} after this transaction. The market's balance ${side === "collateral" ? "above zero (the par × the supply index at the block)" : "below zero (the par × the borrow index at the block)"} as the row states it.`,
});

const interestProv = (side: FlowSide, sym: string, before: number, last: number): Provenance => ({
  kind: "chain-derived",
  words: side === "collateral" ? AAVE_EVENT_NOTES.earnedSince : AAVE_EVENT_NOTES.chargedSince,
  summary: `${sym} interest since the last event. The ${side === "collateral" ? "supply" : "debt"} just before this transaction less the ${side === "collateral" ? "supply" : "debt"} once the previous transaction had run, as the market's rows state them; a market neither transaction touched is grown along its index. ${DIFFERENCE_NOTE}`,
  formula: "before this transaction − after the last event",
  inputs: [amountRow("before this transaction", before, sym), amountRow("after the last event", last, sym)],
});

const mag = (v: string) => v.replace(/^-/, "");

/** The exact change one leg of the transaction states for its market, where
 *  that leg alone moved the market on this side by the replay's figure: the
 *  cell's receipt and digits. */
function legChange(
  legs: DolomiteContext[],
  side: FlowSide,
  sym: string,
  change: number,
  coords: DolomiteCoords,
): { info: Provenance; value: string } | null {
  const on = legs.filter((c) => c.marketSymbol === sym);
  if (on.length !== 1) return null;
  const c = on[0];
  if (c.balanceAfter == null || c.balanceBefore == null) return null;
  const a = Number(c.balanceAfter);
  const b = Number(c.balanceBefore);
  let exact: string | null;
  if (side === "collateral" && a >= 0 && b >= 0) exact = decimalSub(c.balanceAfter, c.balanceBefore);
  else if (side === "debt" && a <= 0 && b <= 0) exact = decimalSub(mag(c.balanceAfter), mag(c.balanceBefore));
  else return null;
  if (exact == null) return null;
  const n = Number(exact);
  if (!Number.isFinite(n) || Math.abs(n - change) > Math.max(1e-6, Math.abs(change) * 1e-6)) return null;
  return {
    info: balanceChangeProv(
      sym,
      { ...coords, marketId: c.marketId },
      side === "debt"
        ? { after: mag(c.balanceAfter), before: mag(c.balanceBefore) }
        : { after: c.balanceAfter, before: c.balanceBefore },
    ),
    value: `${n < 0 ? "−" : "+"}${formatExactDecimal(mag(exact))}`,
  };
}

/** One side's panel. */
function sheetSide(
  side: FlowSide,
  state: CTokenEventState,
  prev: CTokenEventState | null,
  legs: { id: string; ctx: DolomiteContext; label: string }[],
  label: string,
  coords: DolomiteCoords,
  addresses: Record<string, string> | undefined,
  repaid: string[] | undefined,
  moves: ReadonlyMap<string, TxMoves>,
  eventId: string,
): SheetSide {
  const balances = state.balances[side];
  const addr = (sym: string) => addresses?.[sym] ?? legs.find((l) => l.ctx.marketSymbol === sym)?.ctx.marketToken;
  const sideWord = side === "collateral" ? "Collateral" : "Debt";
  const ctxs = legs.map((l) => l.ctx);

  const { acted, before: beforeCell, after: heldCell } = replayTotals(side, state, moves);
  const named = (word: string, sym: string) => (acted.length > 1 ? `${word} · ${sym}` : word);
  // A market the transaction moved both ways draws each line under its word
  // and sign; the balances before and after stay the transaction's.
  const lineRow = (b: AssetBalance, l: TxLine): SheetRow => {
    const own = legs.find((x) => x.id === eventId && l.ids.includes(x.id));
    const exact = legChange(
      legs.filter((x) => l.ids.includes(x.id)).map((x) => x.ctx),
      side,
      b.symbol,
      l.amount,
      coords,
    );
    const word = (own ?? legs.find((x) => l.ids.includes(x.id)))?.label ?? l.word;
    return {
      key: `event-${b.symbol}-${l.bucket}`,
      label: named(word, b.symbol),
      move: { word: l.word, amount: l.amount, own: own != null },
      amount: {
        text: `${l.amount < 0 ? "−" : "+"}${fmtPositionAmount(Math.abs(l.amount))}`,
        symbol: b.symbol,
        address: addr(b.symbol),
        info: exact?.info ?? lineProv(side, b.symbol, word, l.ids.length),
        value: exact?.value,
      },
      usd: cellOf(
        amountsUsd(`The ${b.symbol} moved by ${word} in this transaction, in USD`, [{ ...b, amount: l.amount }], {
          amountNote: "what this line's events moved",
          via: VIA,
          signed: true,
          words: ROW_PRICE_NOTES.moved,
        }),
      ),
      tip: TIPS.line(side, b.symbol),
    };
  };
  const rows: SheetRow[] = acted.flatMap((b) => {
    const m = moves.get(b.symbol);
    if (m?.both) return m.lines.map((l) => lineRow(b, l));
    const c = b.amount - b.before;
    const exact = legChange(ctxs, side, b.symbol, c, coords);
    // The row takes the word of the leg that moved its market.
    const word = legs.find((l) => l.ctx.marketSymbol === b.symbol)?.label ?? label;
    return {
      key: `event-${b.symbol}`,
      label: named(word, b.symbol),
      move: moveOf(m, eventId, word, c),
      amount: {
        text: `${c < 0 ? "−" : ""}${fmtPositionAmount(Math.abs(c))}`,
        symbol: b.symbol,
        address: addr(b.symbol),
        info: exact?.info ?? changeProv(side, b.symbol, b),
        value: exact?.value,
      },
      usd: cellOf(
        amountsUsd(`The ${b.symbol} this transaction moved, in USD`, [{ ...b, amount: c }], {
          amountNote: "the balance once the transaction had run less the balance just before it",
          via: VIA,
          signed: false,
          words: ROW_PRICE_NOTES.moved,
        }),
      ),
      tip: TIPS.event(side, b.symbol),
    };
  });

  // The carry-forward layer, where the page holds the previous transaction.
  const carry: SheetSide["carry"] = [];
  // A side with no price draws its rows with "—" naming the asset.
  const heldThen = prev?.balances[side].some((b) => b.amount > DUST) ?? false;
  const heldBeforeAny = balances.some((b) => b.before > DUST);
  if (prev && (heldThen || heldBeforeAny)) {
    const lastCell = amountsUsd(
      `${sideWord} at the last event, in USD`,
      prev.balances[side],
      replayNotes(side)("at the last event"),
    );
    carry.push({
      key: "last",
      label: SHEET_WORDS.last,
      usd: cellOf(lastCell),
      tip: TIPS.last(side),
    });
    const then = new Map(prev.balances[side].map((b) => [b.symbol, b]));
    const legs: PricedAmount[] = [];
    const sub: SheetRow[] = [];
    for (const b of balances) {
      const p = then.get(b.symbol);
      if (!p) continue;
      const i = b.before - p.amount;
      if (!(Math.abs(i) > Math.max(DUST, Math.abs(b.before) * 1e-9))) continue;
      legs.push({ ...b, amount: i });
      sub.push({
        key: `interest-${b.symbol}`,
        label: b.symbol,
        note: b.price != null ? priceText(b.price) : undefined,
        amount: {
          text: `${i < 0 ? "−" : ""}${fmtPositionAmount(Math.abs(i))}`,
          symbol: b.symbol,
          address: addr(b.symbol),
          info: interestProv(side, b.symbol, b.before, p.amount),
          ...differenceValue(i, b.before),
        },
        usd: cellOf(
          amountsUsd(`Interest on ${b.symbol} since the last event, in USD`, [{ ...b, amount: i }], {
            amountNote: INTEREST_NOTE,
            via: VIA,
            words: ROW_PRICE_NOTES.interest,
          }),
        ),
        tip: TIPS.interestAsset(side, b.symbol),
      });
    }
    const interestCell =
      sub.length > 0
        ? amountsUsd(`Interest on the ${side} since the last event, in USD`, legs, {
            amountNote: INTEREST_NOTE,
            via: VIA,
            words: legs.length > 1 ? ROW_PRICE_NOTES.interestAll : ROW_PRICE_NOTES.interest,
          })
        : null;
    if (interestCell)
      carry.push({
        key: "interest",
        label: SHEET_WORDS.interest,
        usd: cellOf(interestCell),
        tip: TIPS.interest(side),
        sub,
      });
    // The market move: the rest of the change in the side's dollars, which
    // the prices moved; the difference of the totals' shown products.
    const move = marketMoveUsd(`Market move on the ${side} since the last event`, beforeCell, lastCell, interestCell);
    if (move.usd == null || Math.abs(move.usd) >= 0.005)
      carry.push({
        key: "market",
        label: SHEET_WORDS.market,
        usd: cellOf(move),
        tip: TIPS.market(side),
      });
  }
  const before: SheetRow | undefined =
    carry.length > 0
      ? {
          key: "before",
          label: SHEET_WORDS.before,
          usd: cellOf(beforeCell),
          tip: TIPS.before(side),
        }
      : undefined;

  const after = balances.filter((b) => b.amount > DUST);
  const assets: SheetRow[] | undefined =
    side === "debt"
      ? after.map((b) => ({
          key: `asset-${b.symbol}`,
          label: b.symbol,
          note: b.price != null ? priceText(b.price) : undefined,
          amount: {
            text: fmtPositionAmount(b.amount),
            symbol: b.symbol,
            address: addr(b.symbol),
            info: (b.grown ? grownProv : balanceProv)(side, b.symbol),
          },
          usd: cellOf(
            amountsUsd(`The ${b.symbol} owed after this transaction, in USD`, [b], {
              amountNote: "the debt once the transaction had run",
              grownNote: grownNote(side),
              via: VIA,
              words: ROW_PRICE_NOTES.held,
            }),
          ),
          tip: TIPS.asset(b.symbol),
        }))
      : undefined;

  // The collateral the total leaves out has its row; the rest is in the total.
  const leftOut = leftOutRows(heldCell, (symbol, amount) => ({
    text: fmtPositionAmount(amount),
    symbol,
    address: addr(symbol),
    info: (after.find((b) => b.symbol === symbol)?.grown ? grownProv : balanceProv)(side, symbol),
  }));

  // One market held after the transaction, or none after it emptied the one it
  // moved: the total states its amount (decision 0042, point 9).
  const sole = after.length === 1 ? after[0] : after.length === 0 && acted.length === 1 ? acted[0] : undefined;

  return {
    side,
    icons: after.map((b) => b.symbol),
    carry,
    before,
    rows,
    ...(side === "debt" ? { assets, repaid, repaidTip: TIPS.repaid } : { assets: leftOut }),
    total: cellOf(heldCell),
    oldPrice: oldPriceOf(after),
    totalAmount: sole && {
      text: fmtPositionAmount(sole.amount > DUST ? sole.amount : 0),
      symbol: sole.symbol,
      address: addr(sole.symbol),
      info: (sole.grown ? grownProv : balanceProv)(side, sole.symbol),
    },
    totalTip: TIPS.total(side),
  };
}

/** The sheet of a Dolomite event: `undefined` where the page does not tie its
 *  timeline to the Lifetime flows panel, on a protocol call (it moves no
 *  balance) or where the replay holds no state for the row (the cells
 *  stand), `null` while the replay is on its way. */
export function useDolomiteSheet({
  event,
  siblings,
  coords,
}: {
  event: DolomiteEvent;
  /** The transaction's legs on this account, this one included. */
  siblings: DolomiteEvent[];
  coords: DolomiteCoords;
}): EventSheet | null | undefined {
  const focus = useFlowFocus();
  const data = useContext(CTokenLedgerContext);
  const pending = useFlowModelPending();
  const unseen = useUnseenDebt();
  const ctx = event.context.data;
  if (!focus || !data || ctx.eventType === "call") return undefined;
  const model = focus.model;
  // The skeleton while the model is on its way; the cells once the read has
  // ended without it.
  if (pending) return null;
  const { states } = data;
  if (!model || !states) return undefined;
  const state = states.get(event.id);
  if (!state) return undefined;

  return sheetOnRead(() => {
    // The previous transaction on the timeline, and the debt assets the page's
    // flows moved up to this event that the account owes none of after it.
    const tx = txEventsOf(focus.events, event.id);
    let prev: CTokenEventState | null = null;
    let repaid: string[] | undefined;
    if (tx) {
      prev = tx.prev ? (states.get(tx.prev.id) ?? null) : null;
      const owes = new Set(state.balances.debt.filter((b) => b.amount > DUST).map((b) => b.symbol));
      repaid = assetsMovedTo(model, focus.events, "debt", tx.last).filter((s) => !owes.has(s));
    }

    // The transaction's balance legs on this account, each with its word.
    const legs = siblings
      .filter((s) => s.txHash === event.txHash && s.context.data.eventType !== "call")
      .map((s) => ({ id: s.id, ctx: s.context.data, label: s.actionLabel }));
    if (!legs.some((l) => l.ctx === ctx)) legs.push({ id: event.id, ctx, label: event.actionLabel });

    // Each of the transaction's legs states its market's balance after it.
    const stated = (symbol: string) => legs.some((l) => l.ctx.marketSymbol === symbol);
    const sides = (["collateral", "debt"] as const).map((side) => {
      const drawn = sheetSide(
        side,
        state,
        prev,
        legs,
        event.actionLabel,
        coords,
        model.addresses,
        side === "debt" ? repaid : undefined,
        txMoves(model.buckets, tx?.events ?? [], side),
        event.id,
      );
      return side === "debt" && unseen ? debtUnseen(drawn, unseen, stated) : drawn;
    });

    // Risk and Limits: the core's adjusted values and margin parameters at the
    // event's block, which the page does not read.
    const unread = { none: WORDS.unread };
    const risk: SheetStat[] = [
      { key: "margin-ratio", label: WORDS.margin, tip: TIPS.margin, value: unread },
      { key: "collateral-can-fall", label: WORDS.fall, tip: TIPS.fall, value: unread },
    ];
    const limits: SheetStat[] = [
      { key: "limit-used", label: WORDS.limit_used, tip: TIPS.limit_used, value: unread },
      { key: "borrowable", label: WORDS.borrowable, tip: TIPS.borrowable, value: unread },
    ];
    const held = [...state.balances.collateral, ...state.balances.debt]
      .filter((b) => b.amount > DUST)
      .map((b) => b.symbol);
    const params: SheetStat[] = [
      { key: "minimum-margin", label: WORDS.min_margin, tip: TIPS.min_margin, value: unread },
      ...[...new Set(held)].map((sym) => ({
        key: `margin-premium-${sym}`,
        label: WORDS.premium(sym),
        tip: TIPS.premium(sym),
        value: unread,
      })),
    ];
    return wholeTransaction(
      {
        sides,
        tx: tx?.events[0].tx,
        panels: [
          { panel: "risk", rows: risk },
          { panel: "limits", rows: limits, breakdown: params },
        ],
      },
      tx?.events.length,
    );
  });
}
