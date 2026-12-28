// An Aave V4 position's interest at the prices it built up at (ui-jobs 1262),
// by the rule Aave V3's follows (lib/aave-v3/interest-at-events.ts): each
// stretch up to a balance's last event at the oracle price of the day that
// ended it, or the nearest within 7 days; what has built up since at the price
// now. The day rows of the Lifetime flows read state the balances and indexes.

import type { FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { interestFromSeries, interestKey, valueInterest, type PastInterest } from "@/lib/aave-v3/interest-at-events";
import { resolvePrice, type PriceEntry } from "@/lib/aave/prices";
import { indexAt, type FlowSide } from "@/lib/shared/flows-timeline";
import type { AaveV4InterestGap, AaveV4InterestPnl, ReserveStats } from "@/lib/aave-v4/spoke-cards";

const DAY = 86_400;

type Axis = "supply" | "debt";
type Prices = Record<string, PriceEntry | number>;

/** Amounts under this share of what moved are the shares' rounding. */
const ROUNDING = 1e-6;

/** What the day rows state of each balance: its interest between events, and
 *  the balance its last event left. */
export interface V4PastInterest {
  days: ReadonlyMap<string, PastInterest> | undefined;
  last: ReadonlyMap<string, number>;
}

/** The api states no index for a balance that ended its day at 0. It is worked
 *  out from the hub's at the closes either side of the day's last price of the
 *  asset, or carried on at the day before's pace where that day has no close. */
function withClosingIndexes(series: FlowSeries): FlowSeries {
  const { indexes } = series;
  if (!indexes) return series;
  const indexOn = (side: FlowSide, asset: string, day: number, at: number | undefined) => {
    const before = indexAt(indexes, asset, side, day - 1);
    if (!before) return undefined;
    const close = indexAt(indexes, asset, side, day);
    const prior = indexAt(indexes, asset, side, before.day - 1);
    // Closes stand at the end of their day; `at` is in seconds.
    const pace =
      close && close.day > before.day
        ? (close.index - before.index) / (close.day - before.day)
        : prior
          ? (before.index - prior.index) / (before.day - prior.day)
          : 0;
    return before.index + pace * ((at ?? day * DAY) / DAY - before.day - 1);
  };
  return {
    ...series,
    days: series.days.map((d) => {
      if (d[4].every(([, , amount, index]) => amount > 0 || index)) return d;
      const next: FlowSeries["days"][number] = [...d];
      next[4] = d[4].map((b) => {
        const [side, asset, amount, index] = b;
        if (amount > 0 || index) return b;
        const at = d[5].find(([a]) => a === asset)?.[2];
        const found = indexOn(side, asset, d[0], at);
        return found ? [side, asset, amount, found] : b;
      });
      return next;
    }),
  };
}

export function v4PastInterest(series: FlowSeries): V4PastInterest {
  const last = new Map<string, number>();
  for (const d of series.days)
    for (const [side, asset, amount] of d[4])
      last.set(interestKey(side === "collateral" ? "supply" : "debt", asset), amount);
  return { days: interestFromSeries(withClosingIndexes(series)), last };
}

type Valued = { usd: number; gap?: undefined } | { usd: null; gap: AaveV4InterestGap };

/** One balance's interest in dollars; null where a part of it has no price. */
function valued(axis: Axis, symbol: string, amount: number, now: number, past: V4PastInterest, prices: Prices): Valued {
  if (amount <= 0) return { usd: 0 };
  const key = interestKey(axis, symbol);
  const last = past.last.get(key);
  const v = valueInterest({
    amount,
    toLast: last == null ? null : amount - Math.min(Math.max(now - last, 0), amount),
    rows: undefined,
    days: past.days?.get(key),
    rowsWhole: false,
    now: resolvePrice(symbol, prices),
  });
  if (v.unpriced) return { usd: null, gap: v.unpriced.why };
  return v.usd == null ? { usd: null, gap: "no-price" } : { usd: v.usd };
}

/** One balance now, what its events put in, and the interest between them;
 *  null where the balance was not read. */
function legOf(r: ReserveStats, axis: Axis) {
  const [now, into, out] =
    axis === "supply"
      ? [r.currentSupplied, r.supplied, r.withdrawn + r.liquidatedCollateral]
      : [r.currentBorrowed, r.borrowed, r.repaid + r.liquidatedDebt];
  if (now == null) return null;
  const raw = now - into + out;
  const amount = Math.abs(raw) <= Math.max(into, now) * ROUNDING ? 0 : raw;
  // Less than its events left, or more than they ever put in: a move they do not hold.
  return { now, into, amount, accounted: amount >= 0 && amount <= into };
}

/** Each side's interest over the position's life, in dollars. Null for a side
 *  whose events do not account for its balances, or with a part of no price. */
export function v4LifetimeInterest(o: {
  reserves: readonly ReserveStats[];
  prices: Prices;
  past: V4PastInterest | null;
  /** The page holds every event, and the live balances are those they left. */
  complete: boolean;
}): Record<Axis, number | null> {
  const { past } = o;
  if (!past || !o.complete) return { supply: null, debt: null };
  const side = (axis: Axis): number | null => {
    let total = 0;
    for (const r of o.reserves) {
      const leg = legOf(r, axis);
      if (!leg?.accounted) return null;
      const { usd } = valued(axis, r.symbol, leg.amount, leg.now, past, o.prices);
      if (usd == null) return null;
      total += usd;
    }
    return total;
  };
  return { supply: side("supply"), debt: side("debt") };
}

/** The interest a position's card states, at the prices it built up at: an
 *  asset with a part of no price keeps its tokens and has no dollars, and so
 *  does every asset on a side the events do not account for, where
 *  `v4LifetimeInterest` states none either. A balance no event put in is the
 *  part `unattributed` names, and holds nothing else back. `past` null where
 *  the day rows were not read. */
export function v4InterestAtEvents(
  pnl: AaveV4InterestPnl,
  reserves: readonly ReserveStats[],
  prices: Prices,
  past: V4PastInterest | null,
  /** The live balances are those the events left. */
  sharesMatch: boolean,
): AaveV4InterestPnl {
  // The live shares never match the events' where a balance came with no event.
  const whole = sharesMatch || pnl.unattributed;
  const accounted = (axis: Axis) =>
    whole &&
    reserves.every((r) => {
      const leg = legOf(r, axis);
      return leg == null || leg.accounted || leg.into <= 0;
    });
  const sides = { supply: accounted("supply"), debt: accounted("debt") };
  const assets = pnl.assets.map((a) => {
    const r = reserves.find((x) => x.symbol === a.symbol);
    const of = (axis: Axis, amount: number): Valued => {
      if (amount <= 0) return { usd: 0 };
      if (!sides[axis]) return { usd: null, gap: "unaccounted" };
      const now = r && legOf(r, axis)?.now;
      return past && now != null ? valued(axis, a.symbol, amount, now, past, prices) : { usd: null, gap: "not-read" };
    };
    const supply = of("supply", a.supplyInterest);
    const debt = of("debt", a.borrowInterest);
    return {
      ...a,
      supplyInterestUsd: supply.usd,
      supplyGap: supply.gap,
      borrowInterestUsd: debt.usd,
      borrowGap: debt.gap,
    };
  });
  const netUsd = assets.reduce<number | null>(
    (s, a) =>
      s == null || a.supplyInterestUsd == null || a.borrowInterestUsd == null
        ? null
        : s + a.supplyInterestUsd - a.borrowInterestUsd,
    sides.supply && sides.debt ? 0 : null,
  );
  return { ...pnl, assets, netUsd };
}
