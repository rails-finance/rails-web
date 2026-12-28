// Lifetime flows over the whole life, per bin: the Lifetime view's series
// (components/shared/lifetime-flows-over-time.tsx; rails-ops
// reference/lifetime-flows-scrubber.md, "The two views").
// ----------------------------------------------------------------------------
// The Next routes GET /api/{aave-v3,spark,aave-v4}/flows/series?bin=day|week|month
// read the index's day rows (the daily route's replay and price reads) and
// answer with this, at most 366 points by day and about 52 a year by week per
// side, so the browser never needs the whole history for this view. Sky Savings holds its day rows on
// the page and bins them here.
//
// Each bin states what was held and owed at its last day: the balances the
// replay left by then (grown by interest to that day where the route serves
// the reserves' indexes, as the scrubber grows them), each asset at the
// index's daily price on the bin's last day that recorded one. Where a held asset records no price inside the
// bin, that side is null and the chart draws a gap, but for collateral under a cent (`smallWithout`).
//
// Pure: tested offline in scripts/verify/verify-lifetime-flows-state.ts.

import type { FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import {
  grownBalance,
  type FlowIndexes,
  type FlowModel,
  type FlowSide,
  type FlowTimeline,
} from "@/lib/shared/flows-timeline";
import type { DayObs } from "@/lib/shared/price-series";
import { smallWithout } from "@/lib/shared/near-price";
import { centsOf, shownUsd } from "@/lib/shared/shown-usd";

export type SeriesBin = "day" | "week" | "month";

/** The bars cover this many active days (days with events) back from today. */
export const WINDOW_ACTIVE_DAYS = 300;

/** A life of more than three years is drawn by month, else by week.
 *  `spanDays` is today less the first event's day. */
export function lifetimeBinFor(spanDays: number): SeriesBin {
  return spanDays > 3 * 365 ? "month" : "week";
}

/** The longest life a tied page's line draws by day (the Aave and Liquity
 *  families): today at most this many days after the first event's day, 366
 *  points at most. A Liquity Trove's daily points carry its events' prices
 *  between them (`carry`), as its weekly points did. */
export const DAILY_LINE_MAX_DAYS = 365;

/** The line on a page that ties the panel to its timeline: by day up to
 *  DAILY_LINE_MAX_DAYS, then as lifetimeBinFor. */
export function seriesRouteBinFor(spanDays: number): SeriesBin {
  return spanDays <= DAILY_LINE_MAX_DAYS ? "day" : lifetimeBinFor(spanDays);
}

/** The first active day the bars show: the WINDOW_ACTIVE_DAYS-th from the
 *  end, or the first when there are no more than that. `activeDays` ascending. */
export function windowFromDay(activeDays: readonly number[]): number {
  if (activeDays.length === 0) return 0;
  return activeDays[Math.max(0, activeDays.length - WINDOW_ACTIVE_DAYS)];
}

/** What binning reads: the replay's day rows (balances after each active
 *  day), each asset's daily prices ([day, usd, block?] on each day one was recorded),
 *  and the symbols. Days are UTC day numbers. */
export interface BinInput {
  days: { day: number; balances: { side: FlowSide; asset: string; amount: number; index?: number }[] }[];
  prices: Record<string, DayObs[]>;
  symbols: Record<string, string>;
  today: number;
  /** False on a token unit's timeline, where `smallWithout` has no cent to test. */
  dollars: boolean;
  /** Prices are recorded only on some days (a family's events): a bin keeps
   *  the last one recorded by its end, however old. */
  carry?: boolean;
  /** The most days before a bin's end its price may be (the route's `priceDays`). */
  priceDays?: number;
  /** The reserves' indexes at each held day's close (the Aave family's route). */
  indexes?: FlowIndexes;
}

/** [first day, last day, held, owed]; null where a held asset has no price in the bin. */
export type SeriesPoint = [from: number, to: number, collateral: number | null, debt: number | null];

export interface FlowBinSeries {
  bin: SeriesBin;
  /** The first active day and today (UTC day numbers). */
  first: number;
  today: number;
  /** The bars' window: its first active day and how many active days it holds. */
  window: { from: number; activeDays: number };
  points: SeriesPoint[];
  /** [point index, side, symbol]: a held asset with no price in that bin. */
  gaps: [number, FlowSide, string][];
}

const DAY_MS = 86_400_000;

/** Monday of the UTC week `day` falls in (day 0, 1 Jan 1970, was a Thursday). */
export const weekStart = (day: number): number => day - ((day + 3) % 7);

function monthStart(day: number): number {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS;
}

function nextMonth(day: number): number {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY_MS;
}

/** The calendar bins from the day (week, month) of `first` to today's. The
 *  first bin starts at `first`, the last ends today. */
export function binRanges(first: number, today: number, bin: SeriesBin): [number, number][] {
  const out: [number, number][] = [];
  let from = bin === "day" ? first : bin === "week" ? weekStart(first) : monthStart(first);
  while (from <= today) {
    const next = bin === "day" ? from + 1 : bin === "week" ? from + 7 : nextMonth(from);
    out.push([Math.max(from, first), Math.min(next - 1, today)]);
    from = next;
  }
  return out;
}

/** Held and owed at the end of each bin, from the open to today. */
export function binSeries(input: BinInput, bin: SeriesBin): FlowBinSeries | null {
  const days = [...input.days].sort((a, b) => a.day - b.day);
  if (days.length === 0) return null;
  const first = days[0].day;
  const today = Math.max(input.today, days[days.length - 1].day);
  const obs = new Map<string, DayObs[]>();
  for (const [asset, list] of Object.entries(input.prices))
    obs.set(
      asset,
      list.filter(([, usd]) => usd > 0).sort((a, b) => a[0] - b[0]),
    );
  const cursor = new Map<string, number>();
  /** The asset's last price recorded in [from, to], or null. */
  const priceIn = (asset: string, from: number, to: number): number | null => {
    const list = obs.get(asset);
    if (!list || list.length === 0) return null;
    let i = cursor.get(asset) ?? -1;
    while (i + 1 < list.length && list[i + 1][0] <= to) i++;
    cursor.set(asset, i);
    const since = Math.max(from, to - (input.priceDays ?? Infinity));
    return i >= 0 && (input.carry || list[i][0] >= since) ? list[i][1] : null;
  };

  /** Its last price recorded by the bin `priceIn` read last. */
  const lastPrice = (asset: string): number | undefined => obs.get(asset)?.[cursor.get(asset) ?? -1]?.[1];

  const held = new Map<string, { side: FlowSide; asset: string; amount: number; index?: number; day: number }>();
  const points: SeriesPoint[] = [];
  const gaps: FlowBinSeries["gaps"] = [];
  let di = 0;
  for (const [from, to] of binRanges(first, today, bin)) {
    while (di < days.length && days[di].day <= to) {
      for (const b of days[di].balances) held.set(`${b.side}:${b.asset}`, { ...b, day: days[di].day });
      di++;
    }
    const sum: Record<FlowSide, number | null> = { collateral: 0, debt: 0 };
    const none: { side: FlowSide; asset: string; amount: number; last: number | undefined }[] = [];
    for (const h of held.values()) {
      if (!(h.amount > 0)) continue;
      const amount = grownBalance(input.indexes, h.asset, h.side, h.amount, h.day, h.index, to).amount;
      const p = priceIn(h.asset, from, to);
      if (p == null) none.push({ side: h.side, asset: h.asset, amount, last: lastPrice(h.asset) });
      else sum[h.side] = centsOf((sum[h.side] as number) + shownUsd(amount, p));
    }
    const small = input.dollars && smallWithout(none.filter((x) => x.side === "collateral"));
    for (const x of none) {
      if (small && x.side === "collateral") continue;
      sum[x.side] = null;
      gaps.push([points.length, x.side, input.symbols[x.asset] ?? x.asset]);
    }
    points.push([from, to, sum.collateral, sum.debt]);
  }
  const active = days.map((d) => d.day);
  const from = windowFromDay(active);
  return {
    bin,
    first,
    today,
    window: { from, activeDays: active.filter((d) => d >= from).length },
    points,
    gaps,
  };
}

/** A point of the flows line: its bin's last day (UTC day number) and what
 *  was held and owed then; null a break. */
export type LinePoint = { to: number; collateral: number | null; debt: number | null };

/** The flows line's points, the last at the live figures. A side breaks on
 *  each point whose day the model holds an asset there with no price, as its
 *  bar does (ui-jobs 743), and at the live point where a live asset has none. */
export function flowLinePoints(model: FlowModel, series: FlowBinSeries | null): LinePoint[] {
  const startDay = model.start / DAY_MS;
  const points: LinePoint[] = (series?.points ?? []).map(([, to, collateral, debt]) => {
    const gap = model.heldUnpriced.get(to - startDay);
    return {
      to,
      collateral: gap?.collateral.length ? null : collateral,
      debt: gap?.debt.length ? null : debt,
    };
  });
  const tail = points[points.length - 1];
  if (tail) {
    const liveGap = (side: FlowSide) => model.liveHeld.some((h) => h.side === side && h.unpriced);
    tail.collateral = liveGap("collateral") ? null : model.live.collateralUsd;
    tail.debt = liveGap("debt") ? null : model.live.debtUsd;
  }
  return points;
}

/** The dots [UTC day number, figure] for balances no line reaches. A point of
 *  the line with a break on both sides, or the first with one after it, takes
 *  its dot on the point. Where a bin's point is a break, a day in it known
 *  between two that are not takes one on that day. */
export function loneDays(
  model: Pick<FlowModel, "start" | "valued" | "heldUnpriced">,
  points: LinePoint[],
  side: FlowSide,
): [day: number, figure: number][] {
  const startDay = model.start / DAY_MS;
  const known = (day: number) =>
    model.valued[day - startDay] != null && !model.heldUnpriced.get(day - startDay)?.[side].length;
  const out: [number, number][] = [];
  points.forEach((p, i) => {
    const v = p[side];
    if (v != null) {
      const alone = i + 1 < points.length && points[i + 1][side] == null && (i === 0 || points[i - 1][side] == null);
      if (v > 0 && alone) out.push([p.to, v]);
      return;
    }
    for (let day = i === 0 ? startDay : points[i - 1].to + 1; day < p.to; day++) {
      const figure = model.valued[day - startDay]?.[side] ?? 0;
      if (figure > 0 && known(day) && !known(day + 1) && !(day > startDay && known(day - 1))) out.push([day, figure]);
    }
  });
  return out;
}

/** The daily route's answer as binning input. */
export function binInputFromWire(s: FlowSeries): BinInput {
  return {
    days: s.days.map(([day, , , , balances]) => ({
      day,
      balances: balances.map(([side, asset, amount, index]) => ({
        side,
        asset,
        amount,
        ...(index != null ? { index } : {}),
      })),
    })),
    prices: Object.fromEntries(Object.entries(s.prices).map(([a, p]) => [a, p.obs])),
    symbols: Object.fromEntries(Object.entries(s.assets).map(([a, x]) => [a, x.symbol])),
    today: s.today,
    dollars: true,
    ...(s.priceDays != null ? { priceDays: s.priceDays } : {}),
    ...(s.indexes ? { indexes: s.indexes } : {}),
  };
}

/** A timeline's day rows and daily prices as binning input (the families
 *  whose rows are on the page). Null without a daily price series. */
export function binInputFromTimeline(t: FlowTimeline): BinInput | null {
  if (!t.dailyPrices || t.today == null) return null;
  const symbols: Record<string, string> = {};
  for (const d of t.days) for (const b of d.balances) symbols[b.asset] = b.symbol;
  return {
    days: t.days.map((d) => ({ day: d.day, balances: d.balances })),
    prices: t.dailyPrices,
    symbols,
    today: t.today,
    dollars: !t.unit && !t.sideUnits,
    ...(t.seriesCarry ? { carry: true } : {}),
    // A family that grows its balances by an index on the page (Compound V3, the Compound V2 family).
    ...(t.indexes ? { indexes: t.indexes } : {}),
  };
}
