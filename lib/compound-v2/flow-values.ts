// A Compound V2 account's life by day as the server values it
// (`/api/compound-v2/flows/daily?part=values`), as the charts and the bars draw
// it in place of a replay of every event (lib/shared/ctoken-flows.ts
// `CTokenLifeDays`). A line's receipt states a day's total by asset, with the
// number of events in it. Pure.

import type { CompoundV2Days } from "@/lib/compound-v2/flow-days";
import { compoundV2DayRow } from "@/lib/compound-v2/flow-days";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import {
  ACCRUAL_KEYS,
  ctokenBucketsUsed,
  ctokenLifeTimeline,
  dayWords,
  indexesToNow,
  nearestPriceNote,
  type CTokenFlowOptions,
  type CTokenLifeDays,
} from "@/lib/shared/ctoken-flows";
import { addCents, sumLeg, type FlowDayRow, type FlowSide, type FlowTimeline } from "@/lib/shared/flows-timeline";
import { NATIVE } from "@/lib/shared/asset-roster";
import type { IndexKnot } from "@/lib/shared/ctoken-index";

/** One day with events. The lines run over the life so far, their dollars
 *  without the events that have no price; the balances are the day's last, by
 *  side (0 supply, 1 debt). */
export type CompoundV2ValueDay = [
  day: number,
  events: number,
  block: number,
  at: number,
  /** The most the collateral was worth after one of its events. */
  high: number | null,
  /** `usd` null where an event behind it has no price within 7 days. */
  lines: [line: string, market: string, usd: number | null, tokens: number, events: number, unpriced: number][],
  balances: [market: string, side: 0 | 1, amount: number, index: number | null][],
  prices: [market: string, usd: number, block: number, at: number][],
  /** Events valued at another block's price: that block, or 0 for none. */
  others: [market: string, side: 0 | 1, block: number, priceBlock: number][],
  /** The priced part of each null line. */
  pricedLines?: [line: string, market: string, usd: number][],
  /** The markets for want of whose price `high` is null. */
  noHigh?: string[],
];

export interface CompoundV2Values {
  totalEvents: number;
  /** The rule's days, where the answer keeps it: an older server's price is the
   *  nearest one however far. */
  priceDays?: number;
  days: CompoundV2ValueDay[];
  /** Each market's index at the first and last event of each day. */
  indexes: Record<string, { supply: IndexKnot[]; debt: IndexKnot[] }>;
}

const SIDE: readonly FlowSide[] = ["collateral", "debt"];
const symbolOf = (market: string) => COMPOUND_V2_MARKET_BY_KEY[market]?.symbol ?? market.toUpperCase();

/** The day rows, each beside the strip's row of its day. */
function dayRows(v: CompoundV2Values, keys: readonly string[], strip: CompoundV2Days): FlowDayRow[] {
  const marks = new Map(strip.days.map((d) => [d[0], compoundV2DayRow(d)]));
  const cum: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  const byAsset = new Map<string, number>();
  const was = new Map<string, readonly [usd: number, tokens: number, events: number, unpriced: number]>();
  return v.days.map(([day, events, , at, high, lines, balances, prices, others, pricedLines, noHigh]): FlowDayRow => {
    const pricedPart = new Map(pricedLines?.map(([line, market, usd]) => [`${line}|${market}`, usd]));
    const cells = new Map<string, { bucket: string; symbol: string }>();
    const legs = lines.map(([line, market, value, ...rest]) => {
      const k = `${line}|${market}`;
      const now = [value ?? pricedPart.get(k) ?? 0, ...rest] as const;
      const [usd0, tokens0, events0, unpriced0] = was.get(k) ?? [0, 0, 0, 0];
      was.set(k, now);
      const [usd, tokens, n, unpriced] = now;
      const bucket = `ct-${line}`;
      const symbol = symbolOf(market);
      const moved = addCents(usd, -usd0);
      const count = n - events0;
      if (count > unpriced - unpriced0) {
        const cell = `${bucket}|${symbol}`;
        cum[bucket] = addCents(cum[bucket], moved);
        byAsset.set(cell, addCents(byAsset.get(cell) ?? 0, moved));
        cells.set(cell, { bucket, symbol });
      }
      return {
        ...sumLeg({
          bucket,
          symbol,
          amount: tokens - tokens0,
          usd: count > unpriced - unpriced0 ? moved : null,
          ...(unpriced > unpriced0 ? { leftOut: unpriced - unpriced0 } : {}),
          sumOf: { events: count, which: `on ${dayWords(day)}`, whose: "the day's" },
          ...(ACCRUAL_KEYS.has(bucket) ? { accrual: true } : {}),
        }),
        ts: at,
      };
    });
    const unsure = new Map<string, NonNullable<FlowDayRow["unsure"]>[number]>();
    for (const [market, side, block, priceBlock] of others) {
      const why = priceBlock
        ? `${nearestPriceNote(priceBlock, block)}: no price is read at this block.`
        : v.priceDays != null
          ? `no price is read at this block, nor within ${v.priceDays} days of it.`
          : "no price is read at this block, nor at any row on its market.";
      unsure.set(`${side}|${market}|${why}`, { side: SIDE[side], why, symbol: symbolOf(market), held: true });
    }
    return {
      ...(marks.get(day) ?? { day, tick: "collateral" }),
      events,
      cum: { ...cum },
      balances: balances.map(([asset, side, amount, index]) => ({
        asset,
        symbol: symbolOf(asset),
        side: SIDE[side],
        amount: Math.max(0, amount),
        ...(index != null ? { index } : {}),
      })),
      prices: prices.map(([asset, usd, block, ts]) => ({ asset, usd, ts, block })),
      cumAsset: [...cells].map(([k, c]) => ({ ...c, usd: byAsset.get(k)! })),
      ...(unsure.size ? { unsure: [...unsure.values()] } : {}),
      legs,
      ...(high != null
        ? { collateralHigh: high }
        : noHigh?.length
          ? { noHigh: [...new Set(noHigh.map(symbolOf))] }
          : {}),
    };
  });
}

/** The life as the Lifetime flows panel draws it; null with no event. */
export function compoundV2ValuesTimeline(
  v: CompoundV2Values,
  strip: CompoundV2Days,
  o: CTokenFlowOptions,
): FlowTimeline | null {
  if (v.days.length === 0) return null;
  const borrower = strip.markets.some((m) => m.lastDebtBlock != null);
  const buckets = ctokenBucketsUsed(
    v.days.flatMap((d) => d[5].map((l) => `ct-${l[0]}`)),
    borrower,
    o.vocab,
  );
  const last = new Map<string, CTokenLifeDays["last"][number]>();
  const priced = new Map<string, { firstDay: number; first: number | null; byDay: Map<number, number> }>();
  for (const { market, firstAt } of [...strip.markets].sort((a, b) => a.firstAt - b.firstAt)) {
    last.set(market, { market, symbol: symbolOf(market), supply: 0, supplyIndex: null, debt: 0, debtIndex: 1 });
    priced.set(market, { firstDay: Math.floor(firstAt / 86_400), first: null, byDay: new Map() });
  }
  for (const [day, , , , , , balances, prices] of v.days) {
    for (const [market, side, amount, index] of balances) {
      const m = last.get(market);
      if (!m) continue;
      if (side === 0) Object.assign(m, { supply: amount, supplyIndex: index });
      else Object.assign(m, { debt: amount, debtIndex: index ?? 1 });
    }
    for (const [market, usd] of prices) {
      const p = priced.get(market);
      if (!p) continue;
      p.first ??= usd;
      p.byDay.set(day, usd);
    }
  }
  const knots = (side: "supply" | "debt") => {
    const out = new Map<string, [number, number][]>();
    for (const [m, k] of Object.entries(v.indexes))
      if (k[side].length)
        out.set(
          m,
          k[side].map(([ts, index]) => [ts, index]),
        );
    return out;
  };
  const addresses: Record<string, string> = {};
  for (const m of last.keys()) {
    const { symbol, underlying } = COMPOUND_V2_MARKET_BY_KEY[m] ?? {};
    // cETH has no underlying token: it holds native ETH.
    if (symbol) addresses[symbol] ??= underlying ?? NATIVE;
  }
  const timeline = ctokenLifeTimeline(
    {
      days: dayRows(
        v,
        buckets.map((b) => b.key),
        strip,
      ),
      buckets,
      borrower,
      indexes: indexesToNow(knots("supply"), knots("debt"), (m) => last.get(m)?.debt ?? 0, o),
      last: [...last.values()],
      priced,
      endTs: v.days[v.days.length - 1][3],
      addresses,
    },
    o,
  );
  return timeline && v.priceDays != null ? { ...timeline, near: true } : timeline;
}
