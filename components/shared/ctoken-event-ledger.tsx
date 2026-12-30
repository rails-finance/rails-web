"use client";

// A Compound V2-family event card's account cells (anatomy T2.1; rails-ops
// reference/lifetime-flows-scrubber.md, "Compound V2"), the ledger cells at
// the head of the card's `cells` slot (ui-jobs 309): Collateral and Debt,
// each the grid's full width and one row closed, that open into the side's
// ledger as of the end of the event's transaction. With one asset the closed
// cell states its tokens before → after (and its dollars after a thin divider
// where the Display switches show them); with several, the side's dollars
// before → after and the assets' icons. Opened: in the asset's token where the
// side holds one, one short ledger per asset with the side's total in dollars
// where it holds several (lib/shared/flow-focus.ts `eventAssetSum`).
//
// The account at each event comes from the page's replay
// (lib/shared/ctoken-flows.ts `ctokenEventStates`), handed down through
// `CTokenLedgerContext`. Until the flows model lands the cells stand as
// placeholder rows.

import { AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import { balanceNote, sideWorthNote } from "@/lib/shared/event-notes";
import type { AssetBalance } from "@/lib/shared/flow-focus";
import { lazyProv, sideBalancesProv } from "@/lib/shared/flows-timeline-provenance";
import { changeRows } from "@/lib/shared/leg-rows";
import { onePrice } from "@/lib/shared/market-balances";
import { createContext, useContext, useMemo } from "react";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { usdShown } from "@/lib/shared/usd-display";
import type { EventCardLedgers } from "@/components/shared/event-card";
import type { EventLedgerCellSpec } from "@/components/shared/event-cells";
import type { EventPriceChip } from "@/components/shared/event-price-row";
import type { AtBlockPricePill } from "@/components/shared/liquidation-forensics";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { LEDGER_PENDING, ROW_CELLS, type EventLedgerSource } from "@/components/shared/event-ledger-context";
import {
  AssetLedgers,
  usdAt,
  DayCloseNote,
  EventLedgerContext,
  LedgerTable,
  SIDE_NAME,
  dayStamp,
  useEventCum,
} from "@/components/shared/event-ledger";
import { fmtPositionAmount, fmtPositionUsd } from "@/components/shared/position-row";
import {
  assetSumDecimals,
  assetTokenSum,
  eventAssetSum,
  eventSideSumByAsset,
  fmtTokens,
  type AssetSum,
  focusEventOf,
  onRead,
  txEventsOf,
  type FocusEvent,
} from "@/lib/shared/flow-focus";
import { assetLedgers, tokenLedger } from "@/lib/shared/event-ledger";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { noTotalWords } from "@/lib/shared/sheet-usd-rows";
import { partialSide } from "@/components/shared/partial-total";
import type { CTokenEventState, CTokenEventStates } from "@/lib/shared/ctoken-flows";
import type { FlowModel, FlowSide } from "@/lib/shared/flows-timeline";
import { actedOn, movedBalances, txMoves } from "@/lib/shared/tx-lines";
import { unreadBalanceTip } from "@/lib/shared/flows-read";

/** Each event's account, by event id, from the page's replay; the family's
 *  brand for the receipts. */
export interface CTokenLedgerData {
  states: CTokenEventStates | null;
  brand: string;
  /** The receipt token's name, "cToken" by default ("mToken" on Moonwell). */
  receipt?: string;
  /** How a family's rows state each side's balance, where it is not a
   *  receipt token's (Dolomite's par × the market's index): `held` for the
   *  side's dollars, `token` for one market's tokens. */
  words?: { held: Record<FlowSide, string>; token: Record<FlowSide, string> };
  /** Each market's USD price at an event's block, keyed "block:market",
   *  where the page read it for the panel (Compound V2): the price row's. */
  pricesAt?: ReadonlyMap<string, number> | null;
  /** What a failed read did not get, where it is not the history. */
  unread?: string;
}
export const CTokenLedgerContext = createContext<CTokenLedgerData | null>(null);

/** The interest line of a side by asset: what each market's index added since
 *  its last event (the events' own interest is on its bucket). */
const SUM_OPTS = { interestLabel: "Interest since the last event", relDust: 1e-9 };

const atWords = (ts: number) => `this event (${dayStamp(ts)})`;

function heldProv(
  side: FlowSide,
  at: string,
  brand: string,
  before: boolean,
  receipt = "cToken",
  words?: CTokenLedgerData["words"],
  balances: readonly AssetBalance[] = [],
): Provenance {
  const what = side === "collateral" ? "held" : "owed";
  return lazyProv(
    {
      kind: "chain-derived",
      words: sideWorthNote(side === "collateral" ? "supply" : "debt", before ? "before" : "after", "transaction"),
      summary: `${side === "collateral" ? "Collateral" : "Debt"} ${before ? "before" : "after"} ${at}. What the account ${what} ${before ? "just before the transaction ran" : "once the transaction had run"}, in USD: each market's ${words ? words.held[side] : side === "collateral" ? `supply (${receipt}s × the exchange rate)` : "debt (accountBorrows)"} as its rows recorded it, a market the transaction left alone grown by its interest since its last event, each at ${brand}'s oracle price of its latest priced event.`,
      rule: balances.length > 1 ? "each amount × its price, added up" : "the amount × its price",
    },
    `${side}:${at}:${before}:${balances.map((b) => (before ? b.before : b.amount)).join()}`,
    () => sideBalancesProv("", at, balances, before ? "before" : "after").inputs ?? [],
  );
}

const REPLAY_VIA = "the page's replay of the account's rows · each market's amount × its price at its block";

/** The symbols the event's transaction moved on a side, as its sheet reads them. */
const movedSymbols = (
  model: FlowModel,
  events: FocusEvent[],
  eventId: string,
  state: CTokenEventState,
  side: FlowSide,
): string[] =>
  actedOn(
    state.balances[side],
    movedBalances(state, side),
    txMoves(model.buckets, txEventsOf(events, eventId)?.events ?? [], side),
  ).map((b) => b.symbol);

function tokenProv(
  side: FlowSide,
  symbol: string,
  at: string,
  before: boolean,
  receipt = "cToken",
  words?: CTokenLedgerData["words"],
): Provenance {
  return {
    kind: "chain-derived",
    words: balanceNote(
      side === "collateral" ? "supply" : "debt",
      before ? "before" : "after",
      "transaction",
      "account",
    ),
    summary: `${symbol} ${side === "collateral" ? "supplied" : "owed"} ${before ? "before" : "after"} ${at}. ${before ? "Just before the transaction ran" : "Once the transaction had run"}: the market's ${words ? words.token[side] : side === "collateral" ? `supply (the ${receipt} balance × the exchange rate at the block)` : "debt (the emitted accountBorrows, and that less the act before it)"} as the row states it.`,
  };
}

/** The opened cell: the side's ledger as of the event. */
function SideLedger({
  side,
  eventId,
  eventTs,
  state,
  sum,
}: {
  side: FlowSide;
  eventId: string;
  eventTs: number;
  state: CTokenEventState;
  sum: AssetSum;
}) {
  const focus = useFlowFocus();
  const cum = useEventCum(eventId);
  const ctx = useContext(CTokenLedgerContext);
  const brand = ctx?.brand ?? "the protocol";
  const receipt = ctx?.receipt;
  const words = ctx?.words;
  const model = focus?.model;
  if (!model || !cum || !focus) return null;
  const held = state.held[side];
  const at = atWords(eventTs);
  const ev = focusEventOf(focus.events, eventId);
  const name = SIDE_NAME[side];
  const note = <DayCloseNote cum={cum} eventTs={eventTs} />;
  // With an asset unpriced the side has no dollars: why, over its tokens.
  const missing = held == null && (
    <p className="mb-2 text-sm text-rb-500" data-ledger-missing={side}>
      {partialSide(side, state.balances[side], movedSymbols(model, focus.events, eventId, state, side), REPLAY_VIA)
        ?.note ?? noTotalWords(name, state.balances[side])}
    </p>
  );
  const shownFor = (sym: string) => {
    const b = sum.balances.find((x) => x.symbol === sym);
    return usdShown(b?.price != null ? b.amount * b.price : null);
  };
  const totalProv = heldProv(side, at, brand, false, receipt, words, state.balances[side]);
  const totalBeforeProv = heldProv(side, at, brand, true, receipt, words, state.balances[side]);
  const single = assetTokenSum(sum);
  if (single) {
    const dollars = held == null ? null : eventSideSumByAsset(model, sum, cum, held);
    const bal = sum.balances.find((x) => x.symbol === single.symbol);
    const ledger = tokenLedger({
      model,
      side,
      ev,
      sum: single,
      usd:
        dollars && shownFor(single.symbol)
          ? {
              lines: dollars.lines,
              dollars: dollars.total.dollars,
              before: state.heldBefore[side],
              ...(dollars.total.cents != null ? { cents: dollars.total.cents } : {}),
            }
          : null,
      price: onePrice(bal),
      ...(bal?.price != null
        ? {
            held: {
              amount: bal.amount,
              price: bal.price,
              block: bal.block ?? null,
              priceNote: bal.priceNote,
              markets: bal.markets,
            },
          }
        : {}),
    });
    return (
      <>
        {missing}
        <LedgerTable
          ledger={ledger}
          name={name}
          at={at}
          totalUsdProv={totalProv}
          totalUsdBeforeProv={totalBeforeProv}
          daily={model.daily}
        />
        {note}
      </>
    );
  }
  const { assets, usd } = assetLedgers({
    model,
    side,
    ev,
    sum,
    held: held ?? 0,
    heldBefore: state.heldBefore[side],
  });
  return (
    <>
      {missing}
      <AssetLedgers
        side={side}
        assets={assets}
        usd={held == null ? null : usd}
        at={at}
        totalUsdProv={totalProv}
        totalUsdBeforeProv={totalBeforeProv}
        usdShownFor={(l) => l.usd != null && l.symbol != null && shownFor(l.symbol)}
      />
      {note}
    </>
  );
}

/** One side's closed figures as a ledger cell: one asset's tokens before →
 *  after (and its dollars where shown), or several assets' dollars before →
 *  after behind their icons. */
function sideCell(
  side: FlowSide,
  state: CTokenEventState,
  eventTs: number,
  decimals: () => number | null,
  data: CTokenLedgerData,
  acted: () => string[],
): EventLedgerCellSpec {
  // The figures are put into words when the cell is drawn: a card whose event
  // draws a sheet never draws it.
  const cell = { kind: "ledger" as const, side, key: side, label: SIDE_NAME[side], changed: state.moved[side] };
  let made: CellFigures | null = null;
  const figures = () => (made ??= sideFigures(side, state, eventTs, decimals(), data, acted));
  onRead(cell, "value", () => figures().value);
  onRead(cell, "usd", () => figures().usd);
  return cell as typeof cell & CellFigures;
}

type CellFigures = Pick<EventLedgerCellSpec, "value" | "usd">;

function sideFigures(
  side: FlowSide,
  state: CTokenEventState,
  eventTs: number,
  decimals: number | null,
  data: CTokenLedgerData,
  acted: () => string[],
): CellFigures {
  const { brand, receipt, words } = data;
  const at = atWords(eventTs);
  const assets = state.balances[side];
  const moved = state.moved[side];
  const held = state.held[side];
  const before = state.heldBefore[side];
  if (assets.length === 0) return { value: { none: "None" } };
  const usdText = (v: number) => (v < 0.005 ? "$0" : fmtPositionUsd(v));
  if (assets.length === 1) {
    const a = assets[0];
    const fmt = (v: number) => (decimals != null && v < 1e6 ? fmtTokens(v, decimals) : fmtPositionAmount(v));
    const changed = moved && fmt(a.before) !== fmt(a.amount);
    const usd = a.price != null ? a.amount * a.price : null;
    const usdOn = usd != null && usdShown(usd);
    return {
      value: {
        before: changed
          ? { text: fmt(a.before), info: tokenProv(side, a.symbol, at, true, receipt, words) }
          : undefined,
        delta: changed
          ? {
              text: `${a.amount >= a.before ? "+" : "−"}${fmt(Math.abs(a.amount - a.before))}`,
              info: {
                kind: "chain-derived",
                words: AAVE_EVENT_NOTES.acrossTransaction,
                summary: `${a.symbol} ${side === "collateral" ? "supply" : "debt"} change at ${at}. The balance after the transaction less the balance before it.`,
                formula: "after − before",
                inputs: changeRows({ after: String(a.amount), before: String(a.before) }, a.symbol),
              },
            }
          : undefined,
        after: { text: fmt(a.amount), info: tokenProv(side, a.symbol, at, false, receipt, words) },
        icon: a.symbol,
      },
      usd:
        usdOn && held != null
          ? {
              before:
                changed && before != null ? (
                  <Prov info={heldProv(side, at, brand, true, receipt, words, assets)}>{usdText(before)}</Prov>
                ) : null,
              after: <Prov info={heldProv(side, at, brand, false, receipt, words, assets)}>{usdText(held)}</Prov>,
              ...usdAt({ price: onePrice(a), symbol: a.symbol, before: a.before, after: a.amount }),
            }
          : undefined,
    };
  }
  return {
    value: {
      cluster: assets.map((a) => a.symbol),
      ...(held == null
        ? (partialSide(side, assets, acted(), REPLAY_VIA)?.figures ?? {
            after: {
              text: NO_FIGURE,
              info: { kind: "derived", summary: noTotalWords(`${SIDE_NAME[side]} at ${at}`, assets) },
            },
          })
        : {
            before:
              moved && before != null && Math.round(before) !== Math.round(held)
                ? { text: usdText(before), info: heldProv(side, at, brand, true, receipt, words, assets) }
                : undefined,
            after: { text: usdText(held), info: heldProv(side, at, brand, false, receipt, words, assets) },
          }),
    },
  };
}

/** The card's Collateral and Debt ledger cells, for the head of its `cells`
 *  slot, and the ledgers they open into. None on a page that does not tie its
 *  timeline to the Lifetime flows panel; placeholder rows while the flows
 *  model is on its way, and "—" where the read ends without it or it does not
 *  hold this event: the account's balances come from the replay alone. */
export function useCTokenLedgerCells(
  eventId: string,
  eventTs: number,
): { cells: EventLedgerCellSpec[]; ledgers: EventCardLedgers } {
  const focus = useFlowFocus();
  const data = useContext(CTokenLedgerContext);
  const cum = useEventCum(eventId);
  const model = focus?.model ?? null;
  const state = model ? (data?.states?.get(eventId) ?? null) : null;
  const sums = useMemo(() => {
    if (!model || !state || !cum || !focus) return null;
    const of = (side: FlowSide) =>
      eventAssetSum(model, focus.events, side, cum, eventId, state.balances[side], SUM_OPTS);
    return { collateral: of("collateral"), debt: of("debt") };
  }, [model, state, cum, focus, eventId]);
  const ready = model != null && state != null;
  const pending = useFlowModelPending();
  const src = useMemo<EventLedgerSource>(
    () =>
      ready && sums
        ? {
            has: (side) => (sums[side]?.lines.length ?? 0) > 0,
            render: (side) => {
              const sum = sums[side];
              return sum ? (
                <SideLedger side={side} eventId={eventId} eventTs={eventTs} state={state} sum={sum} />
              ) : null;
            },
          }
        : pending
          ? LEDGER_PENDING
          : ROW_CELLS,
    [ready, pending, sums, eventId, eventTs, state],
  );
  if (!focus || !data)
    return {
      cells: [],
      ledgers: { off: "The page does not tie its timeline to the Lifetime flows panel.", standard: "S129" },
    };
  const ledgers: EventCardLedgers = {
    provider: (children) => <EventLedgerContext.Provider value={src}>{children}</EventLedgerContext.Provider>,
  };
  if (!ready)
    return {
      cells: (["collateral", "debt"] as const).map((side) => ({
        kind: "ledger" as const,
        side,
        key: side,
        label: SIDE_NAME[side],
        changed: pending,
        value: pending
          ? {}
          : { unread: unreadBalanceTip(model ? "done" : focus.read, focus.unread != null, data.unread) },
      })),
      ledgers,
    };
  const sides = (["collateral", "debt"] as const).filter(
    (s) => s === "collateral" || model.buckets.some((b) => b.side === "debt"),
  );
  return {
    cells: sides.map((side) => {
      const sum = sums?.[side] ?? null;
      return sideCell(
        side,
        state,
        eventTs,
        () => (sum ? assetSumDecimals(sum) : null),
        data,
        () => movedSymbols(model, focus.events, eventId, state, side),
      );
    }),
    ledgers,
  };
}

/** The market's USD price at the event's block, where the page read it for
 *  its Lifetime flows panel (`CTokenLedgerData.pricesAt`). */
export function useCTokenPriceAt(block: number | undefined, market: string): number | null {
  const p = useContext(CTokenLedgerContext)?.pricesAt?.get(`${block}:${market}`);
  return block != null && p != null && p > 0 ? p : null;
}

/** At-block price pills as the price row's chips: the receipt and the
 *  figure's precision kept, the oracle and its block in the tip. */
export function pillPriceChips(
  pills: AtBlockPricePill[],
  brand: string,
  display?: (n: number) => string,
): EventPriceChip[] {
  return pills.map((p) => ({
    symbol: p.symbol,
    usd: p.priceUsd,
    address: p.address,
    info: p.priceProv,
    display: display ? display(p.priceUsd) : p.display != null ? `$${p.display}` : undefined,
    title: `${p.symbol} price at this event: ${brand}'s ${p.note ?? "oracle at block"}`,
  }));
}

/** Whether a side holds exactly one market at the event, that market's
 *  symbol: the card's per-market balance cell would repeat the account cell. */
export function useCTokenSoleAsset(eventId: string, side: FlowSide): string | null {
  const data = useContext(CTokenLedgerContext);
  const focus = useFlowFocus();
  const state = focus?.model ? data?.states?.get(eventId) : undefined;
  if (!state) return null;
  const assets = state.balances[side];
  return assets.length === 1 ? assets[0].symbol : null;
}
