// Interest over an account's life at the prices it built up at (ui-jobs 1258):
// each stretch between two of a balance's events is valued at the oracle price
// of the day that ended it, or the nearest within 7 days. The day rows of the
// Lifetime flows read state each balance with its reserve's index, so they
// cover rows the page does not hold; the page's own rows state it exactly.

import type { FlowSeries } from "../api/fetch-aave-v3-flow-series";
import type { AaveLaneInterest } from "./lane-interest";
import { NEAR_DAYS } from "../shared/near-price";

/** One balance's interest up to its last event, in token units. */
export interface PastInterest {
  /** The part with a price, and its value. */
  amount: number;
  usd: number;
  /** The part whose event has no price within 7 days. */
  unpriced: number;
  /** The lowest and highest price on the days the balance moved, where each
   *  of them has one. The day rows leave out interest inside a day. */
  dayPrices?: [number, number] | null;
}

export type InterestAxis = AaveLaneInterest["axis"];
/** By `${axis}:${reserve}`. */
export type PastInterestByLane = ReadonlyMap<string, PastInterest>;

export const interestKey = (axis: InterestAxis, reserve: string): string => `${axis}:${reserve.toLowerCase()}`;

/** What of a balance's past interest was found may differ from the api's sum by
 *  this much: stretches inside one day are not in the day rows. */
const SAME_DAY = 0.01;

/** Interest built up inside a day takes the middle of its days' prices where
 *  that is within this share of any of them, or within half a dollar in all. */
const SAME_PRICE = 0.01;

/** The day rows' interest, or undefined where they state no indexes. */
export function interestFromSeries(series: FlowSeries): PastInterestByLane | undefined {
  const out = new Map<string, PastInterest>();
  const last = new Map<string, { amount: number; index: number | undefined }>();
  const skipped = new Set<string>();
  const priceOn = (asset: string, day: number, own: [string, number, number][]): number | null => {
    const at = own.find(([a]) => a === asset)?.[1];
    if (at != null && at > 0) return at;
    let best: [number, number] | null = null;
    for (const [d, usd] of series.prices[asset]?.obs ?? [])
      if (usd > 0 && (!best || Math.abs(d - day) < Math.abs(best[0] - day))) best = [d, usd];
    return best && Math.abs(best[0] - day) <= NEAR_DAYS ? best[1] : null;
  };
  let indexed = false;
  for (const [day, , , , balances, prices] of series.days)
    for (const [side, asset, amount, index] of balances) {
      const key = interestKey(side === "collateral" ? "supply" : "debt", asset);
      const from = last.get(key);
      last.set(key, { amount, index });
      const price = priceOn(asset, day, prices);
      const cur = out.get(key) ?? { amount: 0, usd: 0, unpriced: 0 };
      out.set(key, cur);
      if (price == null) cur.dayPrices = null;
      else if (cur.dayPrices !== null)
        cur.dayPrices = [Math.min(cur.dayPrices?.[0] ?? price, price), Math.max(cur.dayPrices?.[1] ?? price, price)];
      if (index) indexed = true;
      if (!from || !(from.amount > 0)) continue;
      if (!from.index || !index) {
        skipped.add(key);
        continue;
      }
      const grown = from.amount * (index / from.index - 1);
      if (!(grown > 0)) continue;
      if (price == null) cur.unpriced += grown;
      else {
        cur.amount += grown;
        cur.usd += grown * price;
      }
    }
  if (!indexed) return undefined;
  for (const k of skipped) out.delete(k);
  return out;
}

/** An interest line's value. `unpriced`: tokens left out of `usd`; `why` says
 *  whether no price is near their events or the price was not read. */
export interface InterestValue {
  /** Null where what has built up since the last event has no price now. */
  usd: number | null;
  unpriced?: { amount: number; why: "no-near" | "not-read" };
}

/**
 * Values `amount` of interest: up to the balance's last event at its events'
 * prices, since then at `now`, the price now.
 *
 * `toLast` is the interest up to the last event, where the api states it. Of
 * the two reads the one nearer to it is taken. Without it, what the read did
 * not count is what has built up since, where `whole` (the read covers every
 * event); else it was not read.
 */
export function valueInterest(o: {
  amount: number;
  toLast: number | null;
  rows: PastInterest | undefined;
  days: PastInterest | undefined;
  /** The page's rows are the whole history. */
  rowsWhole: boolean;
  now: number | null;
}): InterestValue {
  const found = (p: PastInterest) => p.amount + p.unpriced;
  const zero: PastInterest = { amount: 0, usd: 0, unpriced: 0 };
  const days = o.days && found(o.days) > 0 ? o.days : undefined;
  let past = days ?? o.rows ?? zero;
  let toLast: number;
  if (o.toLast != null) {
    toLast = Math.min(Math.max(o.toLast, 0), o.amount);
    const off = (p: PastInterest) => Math.abs(found(p) - toLast);
    if (o.rows && off(o.rows) <= off(past)) past = o.rows;
  } else toLast = days || o.rowsWhole ? Math.min(found(past), o.amount) : o.amount;
  const since = o.amount - toLast;

  const got = found(past);
  const near = got > 0 && Math.abs(toLast - got) <= toLast * SAME_DAY;
  // Within the allowance the whole takes the found part's average price.
  const scale = got > toLast || near ? toLast / got : 1;
  const missed = near || got > toLast ? 0 : toLast - got;
  const noNear = past.unpriced * scale;
  const sinceUsd = since <= 1e-9 ? 0 : o.now != null ? since * o.now : null;
  // The day rows hold every day the balance moved, so interest they do not
  // count built up inside one of those days, at a price between their lowest and highest.
  const [low, high] = o.days?.dayPrices ?? [0, 0];
  const inDays = low > 0 && (high - low <= low * SAME_PRICE || (high - low) * missed <= 0.5) ? missed : 0;
  const usd = sinceUsd == null ? null : past.usd * scale + (inDays * (low + high)) / 2 + sinceUsd;
  const unread = missed - inDays;
  const out = noNear + unread;
  // Under half a dollar now, the text would name nothing a reader can see.
  if (out <= 1e-9 || (o.now != null && out * o.now < 0.5)) return { usd };
  return { usd, unpriced: { amount: out, why: unread > noNear ? "not-read" : "no-near" } };
}
