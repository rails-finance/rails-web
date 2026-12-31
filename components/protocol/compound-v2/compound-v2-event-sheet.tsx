"use client";

// Compound V2's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330), from the
// page's replay of the account (lib/shared/ctoken-flows.ts `ctokenEventStates`,
// handed down through `CTokenLedgerContext`): the figures the ledger cells
// state (components/shared/ctoken-event-ledger.tsx), laid out as the shared
// sheet (components/shared/event-sheet.tsx) the way Moonwell's sheet lays out
// the same cToken model.
//
// Per side: the account's total once the previous transaction had run ("Last
// event"), each market's interest since it, the market move between them (the
// rest of the change in the side's dollars), the total before this
// transaction, each market the transaction moved, and the total after. With
// the breakdown on, the Debt side lists every market owed and the ones repaid.
// The replay states a transaction whole, so a liquidation and its seize legs
// draw one sheet. Risk (how far the collateral can fall) and
// Limits (borrow limit used, account liquidity, each collateral factor) need
// the collateral factors at the event's block, which the page does not read:
// each row stands with its label and tip and says so, or that nothing is owed.
// The cToken figures (the cToken balance, a liquidation's seized cTokens)
// leave the body; the liquidation breakdown under the sheet keeps the seized
// cTokens.

import { AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import { balanceNote, ROW_PRICE_NOTES } from "@/lib/shared/event-notes";
import { amountRow } from "@/lib/shared/leg-rows";
import { sumRows } from "@/lib/shared/sum-receipt";
import type { Provenance } from "@/components/shared/provenance";
import { leftOutRows } from "@/components/shared/partial-total";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import {
  debtUnseen,
  restsOnUnseen,
  SHEET_WORDS,
  wholeTransaction,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { useContext } from "react";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { CTokenLedgerContext } from "@/components/shared/ctoken-event-ledger";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import { fmtPositionAmount } from "@/components/shared/position-row";
import type { CTokenEventState } from "@/lib/shared/ctoken-flows";
import { assetsMovedTo, txEventsOf, type AssetBalance } from "@/lib/shared/flow-focus";
import { REPLAY_VIA as VIA, replayNotes, replayTotals } from "@/lib/shared/replay-totals";
import { movedBalances, moveOf, txMoves, type TxLine, type TxMoves } from "@/lib/shared/tx-lines";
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
import { balanceAt, grownSince, movedAt, pricesText } from "@/lib/shared/market-balances";
import type { CompoundV2Context } from "@/lib/shared/types/event-shape";
import { COMPOUND_V2_WORDS, PROSE } from "@/lib/compound-v2/event-templates";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import {
  assetsDeltaProv,
  liqDebtRepaidProv,
  supplyChangeProv,
  type CompoundV2Coords,
} from "@/lib/compound-v2/event-provenance";
import { decimalSub, DIFFERENCE_NOTE, differenceValue } from "@/lib/utils/format";
import { printCount } from "@/lib/shared/plural";

// Each dollar cell is its rows' cents, shown to the dollar, each price named
// with its block (lib/shared/sheet-usd-rows.ts, ui-jobs 743).
const INTEREST_NOTE = "the balance just before this transaction less the balance once the previous one had run";

const DUST = 1e-9;
const W = COMPOUND_V2_WORDS;
const { fillText } = PROSE;

/** Each row's read-more (the strings file's words, tip_*). */
const TIPS: Record<
  FlowSide,
  Record<"last" | "interest" | "market" | "before" | "total", string> & {
    event: (symbol: string) => string;
    line: (symbol: string) => string;
    interestAsset: (symbol: string) => string;
  }
> = {
  collateral: {
    last: W.tip_coll_last,
    interest: W.tip_coll_interest,
    market: W.tip_coll_market,
    before: W.tip_coll_before,
    total: W.tip_coll_total,
    event: (symbol) => fillText(COMPOUND_V2_WORDS.tip_coll_event, { market_symbol: symbol }),
    line: (symbol) => fillText(COMPOUND_V2_WORDS.tip_coll_line, { market_symbol: symbol }),
    interestAsset: (symbol) => fillText(COMPOUND_V2_WORDS.tip_coll_interest_asset, { market_symbol: symbol }),
  },
  debt: {
    last: W.tip_debt_last,
    interest: W.tip_debt_interest,
    market: W.tip_debt_market,
    before: W.tip_debt_before,
    total: W.tip_debt_total,
    event: (symbol) => fillText(COMPOUND_V2_WORDS.tip_debt_event, { market_symbol: symbol }),
    line: (symbol) => fillText(COMPOUND_V2_WORDS.tip_debt_line, { market_symbol: symbol }),
    interestAsset: (symbol) => fillText(COMPOUND_V2_WORDS.tip_debt_interest_asset, { market_symbol: symbol }),
  },
};

/** A market's balance change across the transaction. */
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
  summary: `${sym} ${side === "collateral" ? "supplied" : "owed"} after this transaction. The market's ${side === "collateral" ? "supply (the cToken balance × the exchange rate at the block)" : "debt (the emitted accountBorrows)"} as the row states it.`,
});

const interestProv = (side: FlowSide, sym: string, before: number, last: number): Provenance => ({
  kind: "chain-derived",
  words: side === "collateral" ? AAVE_EVENT_NOTES.earnedSince : AAVE_EVENT_NOTES.chargedSince,
  summary: `${sym} interest since the last event. The ${side === "collateral" ? "supply" : "debt"} just before this transaction less the ${side === "collateral" ? "supply" : "debt"} once the previous transaction had run, as the market's rows state them; a market neither transaction touched is grown along its index, interpolated between the rows that state it. ${DIFFERENCE_NOTE}`,
  formula: "before this transaction − after the last event",
  inputs: [amountRow("before this transaction", before, sym), amountRow("after the last event", last, sym)],
});

/** The exact change the event's row states, where the transaction moved
 *  its market by that amount alone: the cell's receipt and figure. */
function rowChange(
  ctx: CompoundV2Context,
  side: FlowSide,
  sym: string,
  change: number,
  coords: CompoundV2Coords,
): { info: Provenance; value: string } | null {
  if (sym !== ctx.marketSymbol) return null;
  const cSym = coords.marketLabel ?? `c${ctx.marketSymbol}`;
  let exact: string | null = null;
  let info: Provenance | null = null;
  if (side === "collateral" && ctx.side === "supply" && ctx.supplyAfter != null && ctx.supplyBefore != null) {
    exact = decimalSub(ctx.supplyAfter, ctx.supplyBefore);
    info = supplyChangeProv(ctx.marketSymbol, cSym, coords, {
      after: ctx.supplyAfter,
      before: ctx.supplyBefore,
    });
  } else if (side === "debt" && ctx.assetsDelta != null) {
    if (ctx.eventType === "borrow" || ctx.eventType === "repay") {
      exact = ctx.assetsDelta;
      info = assetsDeltaProv(ctx.marketSymbol, ctx.eventType, coords, ctx.raw?.amount);
    } else if (ctx.eventType === "liquidation") {
      exact = `-${ctx.assetsDelta.replace(/^-/, "")}`;
      info = liqDebtRepaidProv(ctx.marketSymbol, coords, ctx.raw?.amount);
    }
  }
  if (exact == null || info == null) return null;
  const n = Number(exact);
  if (!Number.isFinite(n) || Math.abs(n - change) > Math.max(1e-6, Math.abs(change) * 1e-6)) return null;
  return { info, value: exact.startsWith("-") ? `−${exact.slice(1)}` : `+${exact}` };
}

/** One side's panel. */
function sheetSide(
  side: FlowSide,
  state: CTokenEventState,
  prev: CTokenEventState | null,
  ctx: CompoundV2Context,
  coords: CompoundV2Coords,
  name: (side: FlowSide, symbol: string) => string,
  label: string,
  addresses: Record<string, string> | undefined,
  repaid: string[] | undefined,
  moves: ReadonlyMap<string, TxMoves>,
  eventId: string,
): SheetSide {
  const balances = state.balances[side];
  const addr = (sym: string) => addresses?.[sym];
  const sideWord = side === "collateral" ? "Collateral" : "Debt";
  const { acted, before: beforeCell, after: heldCell } = replayTotals(side, state, moves);
  const named = (word: string, sym: string) => (acted.length > 1 ? `${word} · ${sym}` : word);
  // A market the transaction moved both ways draws each line under its word
  // and sign; the balances before and after stay the transaction's.
  const lineRow = (b: AssetBalance, l: TxLine): SheetRow => {
    const own = l.ids.includes(eventId);
    const exact = own ? rowChange(ctx, side, b.symbol, l.amount, coords) : null;
    const word = own && side === (ctx.side === "supply" ? "collateral" : "debt") ? label : l.word;
    return {
      key: `event-${b.symbol}-${l.bucket}`,
      label: named(word, b.symbol),
      move: { word: l.word, amount: l.amount, own },
      amount: {
        text: `${l.amount < 0 ? "−" : "+"}${fmtPositionAmount(Math.abs(l.amount))}`,
        symbol: b.symbol,
        address: addr(b.symbol),
        info: exact?.info ?? lineProv(side, b.symbol, word, l.ids.length),
        value: exact?.value,
      },
      usd: cellOf(
        amountsUsd(`The ${b.symbol} moved by ${word} in this transaction, in USD`, [movedAt(b, l)], {
          amountNote: "what this line's events moved",
          words: ROW_PRICE_NOTES.moved,
          via: VIA,
          signed: true,
        }),
      ),
      tip: TIPS[side].line(b.symbol),
    };
  };
  const rows: SheetRow[] = acted.flatMap((b) => {
    const m = moves.get(b.symbol);
    if (m?.both) return m.lines.map((l) => lineRow(b, l));
    const c = b.amount - b.before;
    const exact = rowChange(ctx, side, b.symbol, c, coords);
    return {
      key: `event-${b.symbol}`,
      label: named(name(side, b.symbol), b.symbol),
      move: moveOf(m, eventId, name(side, b.symbol), c),
      amount: {
        text: `${c < 0 ? "−" : ""}${fmtPositionAmount(Math.abs(c))}`,
        symbol: b.symbol,
        address: addr(b.symbol),
        info: exact?.info ?? changeProv(side, b.symbol, b),
        value: exact?.value,
      },
      usd: cellOf(
        amountsUsd(`The ${b.symbol} this transaction moved, in USD`, [balanceAt(b, (x) => x.amount - x.before)], {
          amountNote: "the balance once the transaction had run less the balance just before it",
          words: ROW_PRICE_NOTES.moved,
          via: VIA,
          signed: false,
        }),
      ),
      tip: TIPS[side].event(b.symbol),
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
      tip: TIPS[side].last,
    });
    const then = new Map(prev.balances[side].map((b) => [b.symbol, b]));
    const legs: PricedAmount[] = [];
    const sub: SheetRow[] = [];
    for (const b of balances) {
      const p = then.get(b.symbol);
      if (!p) continue;
      const i = b.before - p.amount;
      if (!(Math.abs(i) > Math.max(DUST, Math.abs(b.before) * 1e-9))) continue;
      const grew = grownSince(b, p);
      legs.push(grew);
      sub.push({
        key: `interest-${b.symbol}`,
        label: b.symbol,
        note: pricesText(b),
        amount: {
          text: `${i < 0 ? "−" : ""}${fmtPositionAmount(Math.abs(i))}`,
          symbol: b.symbol,
          address: addr(b.symbol),
          info: interestProv(side, b.symbol, b.before, p.amount),
          ...differenceValue(i, b.before),
        },
        usd: cellOf(
          amountsUsd(`Interest on ${b.symbol} since the last event, in USD`, [grew], {
            amountNote: INTEREST_NOTE,
            words: ROW_PRICE_NOTES.interest,
            via: VIA,
          }),
        ),
        tip: TIPS[side].interestAsset(b.symbol),
      });
    }
    const interestCell =
      sub.length > 0
        ? amountsUsd(`Interest on the ${side} since the last event, in USD`, legs, {
            amountNote: INTEREST_NOTE,
            words: legs.length > 1 ? ROW_PRICE_NOTES.interestAll : ROW_PRICE_NOTES.interest,
            via: VIA,
          })
        : null;
    if (interestCell)
      carry.push({
        key: "interest",
        label: SHEET_WORDS.interest,
        usd: cellOf(interestCell),
        tip: TIPS[side].interest,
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
        tip: TIPS[side].market,
      });
  }
  const before: SheetRow | undefined =
    carry.length > 0
      ? {
          key: "before",
          label: SHEET_WORDS.before,
          usd: cellOf(beforeCell),
          tip: TIPS[side].before,
        }
      : undefined;

  const after = balances.filter((b) => b.amount > DUST);
  const assets: SheetRow[] | undefined =
    side === "debt"
      ? after.map((b: AssetBalance) => ({
          key: `asset-${b.symbol}`,
          label: b.symbol,
          note: pricesText(b),
          amount: {
            text: fmtPositionAmount(b.amount),
            symbol: b.symbol,
            address: addr(b.symbol),
            info: (b.grown ? grownProv : balanceProv)(side, b.symbol),
          },
          usd: cellOf(
            amountsUsd(`The ${b.symbol} owed after this transaction, in USD`, [b], {
              amountNote: "the debt once the transaction had run",
              words: ROW_PRICE_NOTES.held,
              grownNote: grownNote(side),
              via: VIA,
            }),
          ),
          tip: fillText(COMPOUND_V2_WORDS.tip_debt_asset, { market_symbol: b.symbol }),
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
    ...(side === "debt" ? { assets, repaid, repaidTip: W.tip_debt_repaid } : { assets: leftOut }),
    total: cellOf(heldCell),
    oldPrice: oldPriceOf(after),
    totalAmount: sole && {
      text: fmtPositionAmount(sole.amount > DUST ? sole.amount : 0),
      symbol: sole.symbol,
      address: addr(sole.symbol),
      info: (sole.grown ? grownProv : balanceProv)(side, sole.symbol),
    },
    totalTip: TIPS[side].total,
  };
}

/** The sheet of a Compound V2 event: `undefined` where the page does not tie
 *  its timeline to the Lifetime flows panel or the transaction moved neither
 *  side (the cells stand), `null` while the replay is on its way. */
export function useCompoundV2Sheet({
  ctx,
  eventId,
  label,
  txHash,
  blockNumber,
  wallet,
}: {
  ctx: CompoundV2Context;
  eventId: string;
  /** The event's word ("Supply"), naming its rows. */
  label: string;
  txHash?: string;
  blockNumber?: number;
  wallet?: string;
}): EventSheet | null | undefined {
  const focus = useFlowFocus();
  const data = useContext(CTokenLedgerContext);
  const pending = useFlowModelPending();
  const unseen = useUnseenDebt();
  if (!focus || !data) return undefined;
  const model = focus.model;
  const { states } = data;
  const state = model ? states?.get(eventId) : undefined;
  // The skeleton while the model is on its way; the cells once the read has
  // ended without it.
  if (pending) return null;
  if (!model || !states || !state) return undefined;
  // A transaction that moved neither side has no row to draw: the cells state
  // the event's balances.
  const moves = (side: FlowSide) => txMoves(model.buckets, txEventsOf(focus.events, eventId)?.events ?? [], side);
  if (
    (["collateral", "debt"] as const).every(
      (s) => movedBalances(state, s).length === 0 && ![...moves(s).values()].some((m) => m.both),
    )
  )
    return undefined;

  return sheetOnRead(() => {
    const market = COMPOUND_V2_MARKET_BY_KEY[ctx.market];
    const coords: CompoundV2Coords = {
      txHash,
      blockNumber,
      ctoken: market?.ctoken,
      marketLabel: market?.cSymbol ?? `c${ctx.marketSymbol}`,
      account: wallet,
    };

    // The previous transaction on the timeline, and the debt assets the page's
    // flows moved up to this event that the account owes none of after it.
    const tx = txEventsOf(focus.events, eventId);
    let prev: CTokenEventState | null = null;
    let repaid: string[] | undefined;
    const words = new Map<string, Set<string>>();
    if (tx) {
      prev = tx.prev ? (states.get(tx.prev.id) ?? null) : null;
      const owes = new Set(state.balances.debt.filter((b) => b.amount > DUST).map((b) => b.symbol));
      repaid = assetsMovedTo(model, focus.events, "debt", tx.last).filter((s) => !owes.has(s));
      // The word of each flow line the transaction moved, by side and asset.
      const bucket = new Map(model.buckets.map((b) => [b.key, b]));
      for (const e of tx.events)
        for (const l of e.legs) {
          const b = bucket.get(l.bucket);
          if (!l.symbol || l.accrual || !b?.event) continue;
          const k = `${b.side}:${l.symbol}`;
          words.set(k, (words.get(k) ?? new Set()).add(b.event));
        }
    }

    // A row is named by the event's word on the card's market, else by the
    // word of the flow line that moved it in the transaction (a liquidation's
    // seize leg draws the repayment as "Liquidation", a swap of cTokens its
    // incoming side as "Transferred in").
    const home: FlowSide = ctx.side === "supply" ? "collateral" : "debt";
    const name = (side: FlowSide, symbol: string) => {
      if (side === home && symbol === ctx.marketSymbol) return label;
      const w = words.get(`${side}:${symbol}`);
      return w?.size === 1 ? [...w][0] : label;
    };
    const addresses = model.addresses;
    const owes = state.balances.debt.some((b) => b.amount > DUST);
    const sides = (["collateral", "debt"] as const).map((side) => {
      const drawn = sheetSide(
        side,
        state,
        prev,
        ctx,
        coords,
        name,
        label,
        addresses,
        side === "debt" ? repaid : undefined,
        moves(side),
        eventId,
      );
      // A borrow's, repay's or liquidation's log states the debt after it in its market.
      const stated = (symbol: string) => ctx.debtAfter != null && symbol === ctx.marketSymbol;
      return side === "debt" && unseen ? debtUnseen(drawn, unseen, stated) : drawn;
    });
    // Risk and Limits: the Comptroller at the event's block, which the page
    // does not read.
    const unread = { none: W.sheet_unread };
    const againstDebt = unseen ? restsOnUnseen(unseen.why) : owes ? unread : { none: W.sheet_no_debt };
    // The tip says why a past event has no figure; the event's copy says it once for the rows it holds for.
    const told = (tip: string, value: SheetStat["value"]) => ({
      tip: `${tip} ${W.sheet_unread_why}`,
      value,
      ...(value === unread && { absent: W.sheet_unread_why }),
    });
    // Compound's docs name no ratio for the account: no health factor row (ui-jobs 631).
    const risk: SheetStat[] = [{ key: "collateral-can-fall", label: W.sheet_fall, ...told(W.tip_fall, againstDebt) }];
    const limits: SheetStat[] = [
      { key: "limit-used", label: W.sheet_limit_used, ...told(W.tip_limit_used, againstDebt) },
      { key: "borrowable", label: W.sheet_borrowable, ...told(W.tip_borrowable, unseen ? againstDebt : unread) },
    ];
    const params: SheetStat[] = state.balances.collateral
      .filter((b) => b.amount > DUST)
      .map((b) => ({
        key: `collateral-factor-${b.symbol}`,
        label: fillText(COMPOUND_V2_WORDS.sheet_collateral_factor, { market_symbol: b.symbol }),
        tip: fillText(COMPOUND_V2_WORDS.tip_collateral_factor, { market_symbol: b.symbol }),
        value: unread,
      }));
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
