// A wallet's BPT in one Balancer V3 pool over time, as the Chart tab reads it
// (lib/shared/flows-timeline.ts): the BPT held, in the wallet and staked
// together, with the pool's value per BPT under it. Nothing is priced. BPT is
// drawn in its own units, and the value per BPT is the change since the first
// reading, that reading being 100%: the pool states it in units of its own.
//
// The BPT is drawn where the wallet's events add up to what it holds now, and
// the days after an event whose BPT is not recorded yet have no figure.

import type { FocusEvent } from "@/lib/shared/flow-focus";
import {
  daysFromEvents,
  unitScaleFor,
  type FlowBucket,
  type FlowEvent,
  type FlowTimeline,
} from "@/lib/shared/flows-timeline";
import type { DayObs, PricePoint, PriceSeries } from "@/lib/shared/price-series";
import { bringsIn, BPT } from "./explorer";
import { units } from "./position";
import {
  heldNowRaw,
  readingNow,
  readingThen,
  type BalEvent,
  type BalEventKind,
  type BalHistory,
  type BalReading,
} from "./position-events";
import type { BalPositionRead } from "./types";

const DAY_S = 86_400;
const HELD = "bpt";

const BUCKETS: FlowBucket[] = [
  { key: "added", label: "Added", event: "Add liquidity", side: "collateral", dir: "in", totalWord: "deposited" },
  { key: "received", label: "Received", event: "Received", side: "collateral", dir: "in", hatch: "grid" },
  { key: "removed", label: "Removed", event: "Remove liquidity", side: "collateral", dir: "out", hatch: "reverse" },
  { key: "sent", label: "Sent", event: "Sent", side: "collateral", dir: "out", hatch: "dots" },
];

const BUCKET_OF: Partial<Record<BalEventKind, string>> = {
  add: "added",
  minted: "added",
  received: "received",
  remove: "removed",
  burned: "removed",
  sent: "sent",
};

/** Said of the balance after an event above the index's reach. */
export const NOT_RECORDED = "The BPT of an event is not in Rails's record yet, so what was held after it is not known.";

export interface BalFlows {
  timeline: FlowTimeline | null;
  /** The events as the page shares them beside the chart, oldest first. */
  focus: FocusEvent[];
  /** The chart's unit in powers of ten (`FlowUnit`). */
  scale: number;
}

const n = (v: number) => v.toLocaleString("en-US");
const dayOf = (ts: number) => Math.floor(ts / DAY_S);

/** The BPT an event moved, by the line of the chart it is on. */
const moved = (e: BalEvent): { bucket: string; amount: number } | null => {
  const bucket = BUCKET_OF[e.kind];
  return bucket && e.sharesRaw != null && e.sharesRaw !== "0" ? { bucket, amount: units(e.sharesRaw, 18) } : null;
};

/** `readings`: the value per BPT at the wallet's events, oldest first; empty
 *  while they are read. */
export function balFlows(
  r: BalPositionRead,
  { events, undrawn }: BalHistory,
  readings: readonly BalReading[],
): BalFlows {
  if (events.length === 0 || undrawn) return { timeline: null, focus: [], scale: 0 };
  const now = units(heldNowRaw(r), 18);
  const open = now > 0;
  let into = 0;
  let peak = now;
  for (const e of events) {
    const m = moved(e);
    if (m && bringsIn(e)) into += m.amount;
    peak = Math.max(peak, into, e.after.heldRaw == null ? 0 : units(e.after.heldRaw, 18));
  }
  const scale = unitScaleFor(peak);
  const G = 10 ** scale;

  const flowEvents: FlowEvent[] = events.map((e) => {
    const m = moved(e);
    const unknown = e.after.heldRaw == null;
    return {
      id: e.id,
      ts: e.time,
      block: e.block,
      tick: "collateral",
      legs: m ? [{ bucket: m.bucket, usd: m.amount * G, symbol: BPT }] : [],
      tx: e.txHash,
      ...(e.kind === "received" ? { byOther: true } : {}),
      balances: [
        {
          asset: HELD,
          symbol: BPT,
          side: "collateral",
          amount: unknown ? 0 : units(e.after.heldRaw!, 18),
          ...(unknown ? { unread: NOT_RECORDED } : {}),
        },
      ],
      prices: [{ asset: HELD, usd: G }],
      ...(e.sharesWhy === "above_reach" ? { unsure: [{ side: "collateral" as const, why: NOT_RECORDED }] } : {}),
    };
  });
  const used = new Set(flowEvents.flatMap((e) => e.legs.map((l) => l.bucket)));
  const buckets = BUCKETS.filter((b) => used.has(b.key));
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    flowEvents,
  );
  const firstDay = dayOf(events[0].time);
  const lastDay = dayOf(events[events.length - 1].time);
  const today = open ? Math.max(dayOf(r.head.time), lastDay) : lastDay + 1;
  const span = Array.from({ length: today - firstDay + 1 }, (_, i) => firstDay + i);
  const line = valueLine(r, readings, { firstDay, today, open });

  const timeline: FlowTimeline = {
    unit: { symbol: BPT, scale },
    buckets,
    days,
    live: {
      collateralUsd: now * G,
      debtUsd: 0,
      assets: open ? [{ side: "collateral", symbol: BPT, amount: now, usd: now * G }] : [],
    },
    // One BPT is one of the unit.
    todayPrices: { [HELD]: G },
    dailyPrices: { [HELD]: span.map((day): DayObs => [day, G]) },
    ...(line ? { shareLine: { asset: HELD, series: line, unitLabel: "%", name: "BPT rate", digits: 2 } } : {}),
    seriesCarry: true,
    totalsSaid: true,
    today,
    totalEvents: events.length,
    labels: { collateral: "Holding", debt: "Debt" },
    addresses: { [BPT]: r.pool.toLowerCase() },
    words: {
      nouns: { position: "wallet", first: "pool tokens" },
      held: "Held",
      live: `At block ${n(r.head.block)}`,
      basis: { collateral: "Every figure is in BPT, in the wallet and staked together. A stake moves none of it." },
      heldBasis: { collateral: "the BPT this wallet's events add up to by then." },
      valueLine: "the BPT held",
      linePrices: `in ${BPT}`,
      moment: { tokensOnly: ["collateral"] },
    },
  };
  const focus: FocusEvent[] = events.map((e) => {
    const m = moved(e);
    return {
      id: e.id,
      ts: e.time,
      tx: e.txHash,
      legs: m ? [{ bucket: m.bucket, usd: m.amount * G, symbol: BPT, amount: m.amount }] : [],
    };
  });
  return { timeline, focus, scale };
}

/** The value per BPT against the first reading of the holding, one point on
 *  each day with a reading: the wallet's events', the one 30 days back and the
 *  page's block's. */
function valueLine(
  r: BalPositionRead,
  readings: readonly BalReading[],
  { firstDay, today, open }: { firstDay: number; today: number; open: boolean },
): PriceSeries | null {
  const now = open ? readingNow(r) : null;
  const then = readingThen(r);
  const all = [...readings, ...(then ? [then] : []), ...(now ? [now] : [])]
    .filter((x) => dayOf(x.time) >= firstDay && dayOf(x.time) <= today)
    .sort((a, b) => a.block - b.block);
  // One reading has nothing to be measured against.
  if (all.length < 2) return null;
  const base = all[0].rate;
  const byDay = new Map(all.map((x): [number, PricePoint] => [dayOf(x.time), [dayOf(x.time), x.rate / base, x.block]]));
  return {
    key: `balancer:${r.pool.toLowerCase()}:rate`,
    asset: { symbol: BPT, chain: r.chainId },
    unit: "ratio",
    grain: "daily",
    note: { says: "What one pool token was worth on this day, compared with its first day on the chart." },
    source: "the pool's value per BPT, at this wallet's events, 30 days back and at the page's block",
    points: [...byDay.values()],
    here: {
      live: "BPT rate — the pool's rate at the page's block {block}, against the first one read, which is 100%.",
      read: "BPT rate on {day} — the pool's rate at block {block}, against the first one read, which is 100%. A day with no reading keeps the last one.",
      formula: "getBptRate(pool) at the block ÷ the first one read",
    },
    help: "the pool's value per BPT at this wallet's events, 30 days ago and now, against the first one read, which is 100%. It grows with swap fees and the tokens' yield. A day with no reading keeps the last one, drawn dotted. In a pool with set weights it leaves out price moves between the tokens.",
  };
}
