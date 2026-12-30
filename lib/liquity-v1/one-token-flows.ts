// Lifetime flows for a Liquity V1 position held in one token, the Stability
// Pool deposit (sp-flow-timelines.ts) and the LQTY stake
// (staking-flow-timelines.ts): the page's events replayed into the day rows the
// charts read (lib/shared/flows-timeline.ts), in that token, with nothing priced.
// Days on which the balance is not known (`gap`) state none, with the reason.

import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowNouns } from "@/lib/shared/flow-notes";
import type { FlowBucket, FlowDayRow, FlowEvent, FlowTimeline } from "@/lib/shared/flows-timeline";
import type { DayObs } from "@/lib/shared/price-series";
import { daysFromEvents, unitScaleFor, unreadToday } from "@/lib/shared/flows-timeline";
import { units } from "./sp-math";

const DAY_S = 86_400;
const DUST = 1e-12;
const ZERO = BigInt(0);
const A = "a";

export interface TokenFlows {
  timeline: FlowTimeline;
  focus: FocusEvent[];
}

/** One event, or one day's last event: its amounts by bucket, the balance after
 *  it, and why the balance between the one before and this one is not known. */
export interface TokenEvent {
  id: string;
  ts: number;
  block: number;
  tx: string;
  legs: Record<string, bigint>;
  held: bigint;
  gap: string | null;
}

/** `sums`: each bucket's running total after the day. */
export interface TokenDay {
  day: number;
  ts: number;
  events: number;
  txs: number;
  sums: Record<string, bigint>;
  held: bigint;
  gap: string | null;
}

/** Today's reason where the chain has an event the index has not read. */
export const BEHIND_WHY = "it has a newer event that the page has not read yet";

export interface TokenFlowsInput {
  symbol: string;
  address: string;
  /** The balance's name on the chart. */
  label: string;
  /** The receipts' nouns (`FlowWords.nouns`). */
  nouns: FlowNouns;
  /** What the drawn balance is, for its tip. */
  heldBasis: string;
  /** What `pending` is, for its tip. */
  rest?: string;
  /** What `rest` holds, for the sum's words and its receipt. */
  restNote?: string;
  /** The Totals' word for what came in (`FlowWords.inflow`). */
  inflow?: string;
  buckets: FlowBucket[];
  open: boolean;
  nowSec: number;
  /** The balance now; null where it is not known. */
  now: bigint | null;
  /** What the contract has done since the last event, by bucket. */
  pending?: Record<string, bigint>;
  /** The block `pending` was read at. */
  readAt?: number;
  /** Why the days since the last event are not known; null where they are. */
  sinceGap: string | null;
  /** Why today alone is not known, where the days before it are. */
  todayGap?: string | null;
}

const sideOf = (b: FlowBucket) => (b.dir === "out" ? -1 : 1);

/** The days of a stretch that is not known, as one row on the day after the
 *  event it starts at. None where the next event is within a day. */
function gapRow(at: FlowDayRow, nextDay: number, why: string, symbol: string): FlowDayRow[] {
  if (nextDay <= at.day + 1) return [];
  return [
    {
      day: at.day + 1,
      events: at.events,
      ...(at.txs != null ? { txs: at.txs } : {}),
      tick: at.tick,
      cum: at.cum,
      balances: [{ asset: A, symbol, side: "collateral", amount: 0, unread: why }],
      prices: [],
      legs: [],
    },
  ];
}

const scaleOf = (o: TokenFlowsInput, paidIn: number) => {
  const scale = unitScaleFor(paidIn);
  return { scale, G: 10 ** scale };
};

/** The position's events, oldest first. Null without one. */
export function tokenFlows(eventsAsc: TokenEvent[], o: TokenFlowsInput): TokenFlows | null {
  if (eventsAsc.length === 0) return null;
  const paidIn = o.buckets
    .filter((b) => b.dir === "in")
    .reduce((sum, b) => sum + eventsAsc.reduce((s, e) => s + units(e.legs[b.key] ?? ZERO), 0), 0);
  const { scale, G } = scaleOf(o, paidIn);
  const events: FlowEvent[] = eventsAsc.map((e) => ({
    id: e.id,
    ts: e.ts,
    block: e.block,
    tick: "collateral",
    legs: Object.entries(e.legs)
      .filter(([, v]) => v > ZERO)
      .map(([bucket, v]) => ({ bucket, usd: units(v) * G, symbol: o.symbol })),
    tx: e.tx,
    balances: [{ asset: A, symbol: o.symbol, side: "collateral", amount: units(e.held) }],
    prices: [{ asset: A, usd: G }],
  }));
  const known = daysFromEvents(
    o.buckets.map((b) => b.key),
    events,
  );
  const gaps = eventsAsc.flatMap((e, i) => {
    if (i === 0 || !e.gap) return [];
    const at = known.findLast((d) => d.day <= Math.floor(eventsAsc[i - 1].ts / DAY_S));
    return at ? gapRow(at, Math.floor(e.ts / DAY_S), e.gap, o.symbol) : [];
  });
  const dirs = new Map(o.buckets.map((b) => [b.key, sideOf(b)]));
  const focus: FocusEvent[] = events.map((e) => {
    const move = e.legs.reduce((s, l) => s + (dirs.get(l.bucket) ?? 1) * (l.usd ?? 0), 0);
    const held = e.balances[0].amount;
    return {
      id: e.id,
      ts: e.ts,
      ...(e.tx ? { tx: e.tx } : {}),
      legs: e.legs.map((l) => ({ ...l, amount: (l.usd ?? 0) / G })),
      sides: {
        collateral: {
          before: Math.max(0, held * G - move),
          after: held * G,
          amount: move / G,
          symbol: o.symbol,
          held,
        },
        debt: { before: 0, after: 0, amount: 0, symbol: o.symbol, held: 0 },
      },
    };
  });
  return { timeline: tokenTimeline(known, gaps, eventsAsc[eventsAsc.length - 1].held, scale, o), focus };
}

/** A position too long to send whole, from its day rows. No focus events: the
 *  page lists only the newest events. */
export function tokenFlowsFromDays(rows: TokenDay[], o: TokenFlowsInput): TokenFlows | null {
  if (rows.length === 0) return null;
  const last = rows[rows.length - 1];
  const paidIn = o.buckets.filter((b) => b.dir === "in").reduce((s, b) => s + units(last.sums[b.key] ?? ZERO), 0);
  const { scale, G } = scaleOf(o, paidIn);
  let events = 0;
  let txs = 0;
  const known: FlowDayRow[] = rows.map((r) => {
    events += r.events;
    txs += r.txs;
    const cum = Object.fromEntries(o.buckets.map((b) => [b.key, units(r.sums[b.key] ?? ZERO) * G]));
    return {
      day: r.day,
      cumAsset: Object.entries(cum).map(([bucket, usd]) => ({ bucket, symbol: o.symbol, usd })),
      events,
      txs,
      tick: "collateral",
      cum,
      balances: [{ asset: A, symbol: o.symbol, side: "collateral", amount: units(r.held) }],
      prices: [{ asset: A, usd: G, ts: r.ts }],
    };
  });
  const gaps = rows.flatMap((r, i) => (i > 0 && r.gap ? gapRow(known[i - 1], r.day, r.gap, o.symbol) : []));
  return { timeline: tokenTimeline(known, gaps, last.held, scale, o), focus: [] };
}

function tokenTimeline(
  known: FlowDayRow[],
  gaps: FlowDayRow[],
  lastHeld: bigint,
  scale: number,
  o: TokenFlowsInput,
): FlowTimeline {
  const G = 10 ** scale;
  const firstDay = known[0].day;
  const lastRow = known[known.length - 1];
  const today = Math.floor(o.nowSec / DAY_S);
  const endDay = o.open ? Math.max(today, lastRow.day + 1) : lastRow.day + 1;
  const since = o.open && o.sinceGap ? gapRow(lastRow, today, o.sinceGap, o.symbol) : [];
  const unread = o.open && o.now == null ? (o.sinceGap ?? o.todayGap ?? null) : null;
  // The lines that stop at the last event read: every one where the page lacks a newer event, else those the
  // contract moves between events.
  const short = o.buckets.filter((b) => unread === BEHIND_WHY || b.flow === "movement").map((b) => b.key);
  const held = o.open && !unread ? units(o.now ?? lastHeld) : 0;
  const pending = Object.entries(o.pending ?? {})
    .filter(([, v]) => o.open && v > ZERO)
    .map(([bucket, v]) => ({ bucket, symbol: o.symbol, usd: units(v) * G }));
  const days: DayObs[] = [];
  for (let d = firstDay; d <= endDay; d++) days.push([d, G]);
  return {
    unit: { symbol: o.symbol, scale },
    buckets: o.buckets,
    days: [...known, ...gaps, ...since].sort((x, y) => x.day - y.day),
    live: {
      collateralUsd: held * G,
      debtUsd: 0,
      assets: unread
        ? [{ ...unreadToday("collateral", o.symbol), unreadWhy: unread }]
        : held > DUST
          ? [{ side: "collateral", symbol: o.symbol, amount: held, usd: held * G }]
          : [],
      ...(pending.length ? { pending, pendingFrom: { block: o.readAt } } : {}),
    },
    ...(unread && short.length > 0 ? { sinceUnread: { why: unread, keys: short } } : {}),
    todayPrices: { [A]: G },
    dailyPrices: { [A]: days },
    seriesCarry: true,
    today: o.open ? today : endDay,
    labels: { collateral: o.label, debt: "" },
    addresses: { [o.symbol]: o.address },
    words: {
      nouns: o.nouns,
      held: "Held",
      ...(o.inflow ? { inflow: o.inflow } : {}),
      ...(o.rest
        ? {
            restBySide: { collateral: o.rest },
            ...(o.restNote ? { restNote: { collateral: o.restNote } } : {}),
            restMoves: { collateral: true as const },
          }
        : {}),
      basis: { collateral: `Every figure is in ${o.symbol}.`, debt: "" },
      heldBasis: { collateral: o.heldBasis, debt: "" },
      moment: { tokensOnly: ["collateral"] },
    },
  };
}
