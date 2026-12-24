// A Morpho Blue position's oracle price for each UTC day with events
// (lib/morpho/price-days.ts). On Ethereum the day's close comes from the shared
// daily price store (rails-ops reference/daily-prices.md), read once, as the
// series `morpho:<oracle>:<collateral>:<loan>` in the loan token; the chain
// answers for today and for a day the store has none for, at the block of the
// day's last event. A store that was not read twice ends the read: its days
// are not asked of the chain.

import {
  MORPHO_PRICE_DAYS,
  type MorphoClosePrice,
  morphoDayPriceMap,
  morphoPriceChunks,
  morphoPriceDayBlocks,
  type MorphoPriceRow,
  morphoUnstoredDays,
  utcDay,
} from "@/lib/morpho/price-days";
import type { MorphoCloses } from "@/lib/morpho/flows";
import type { MorphoPricesResponse } from "@/lib/sources/chain/morpho-prices";
import { type DailyAnswer, dailyBlocksFromAnswer, dailyPricesFromAnswer } from "@/lib/api/fetch-daily-prices";

export interface MorphoSeriesOf {
  oracle: string;
  collateral: string;
  loan: string;
}

export const morphoSeriesKey = (p: MorphoSeriesOf): string =>
  `morpho:${p.oracle}:${p.collateral}:${p.loan}`.toLowerCase();

/** The answer's closes: ascending, the rows whose unit is the loan token. */
export function morphoClosesOf(body: DailyAnswer, p: MorphoSeriesOf): MorphoClosePrice[] {
  const key = morphoSeriesKey(p);
  const inLoan = (unit: string) => unit.toLowerCase() === `token:${p.loan.toLowerCase()}`;
  const blocks = dailyBlocksFromAnswer(body, inLoan)[key];
  return (dailyPricesFromAnswer(body, inLoan)[key] ?? []).map(([day, price]) => [day, price, blocks?.[day] ?? null]);
}

/** The closes from `from` (a UTC day number) on, asked once more after a
 *  failure; null where both fail. An api that does not take the key (400), or
 *  that holds no such series, has none: an empty list. */
export async function fetchMorphoCloses(
  p: MorphoSeriesOf,
  from: number,
  wait = 800,
): Promise<MorphoClosePrice[] | null> {
  const qs = new URLSearchParams({ chain: "1", series: morphoSeriesKey(p), from: String(from) });
  const once = async (): Promise<MorphoClosePrice[] | null> => {
    try {
      const r = await fetch(`/api/prices/daily?${qs.toString()}`);
      if (r.status === 400) return [];
      return r.ok ? morphoClosesOf((await r.json()) as DailyAnswer, p) : null;
    } catch {
      return null;
    }
  };
  return (await once()) ?? (await new Promise((r) => setTimeout(r, wait)).then(once));
}

/** One request's prices by block, asked once more after a failure; a request
 *  that fails twice reads as none, and the days it held take the nearest
 *  priced day's price. */
async function loadMorphoPrices(
  marketId: string,
  chainId: number,
  blocks: number[],
  wait = 800,
): Promise<[number, number][]> {
  // The one spelling the route takes (`parseMorphoPricesQuery`), for one
  // edge-cache entry per set of blocks; `v=1` keys a changed answer away from an older one.
  const market = marketId.toLowerCase().replace(/^0x/, "");
  const url = `/api/chain/morpho/prices?chain=${chainId}&market=${market}&blocks=${blocks.join(",")}&v=1`;
  const once = async (): Promise<[number, number][] | null> => {
    try {
      const r = await fetch(url);
      const d = r.ok ? ((await r.json()) as MorphoPricesResponse) : null;
      return Array.isArray(d?.prices) ? d.prices : null;
    } catch {
      return null;
    }
  };
  return (await once()) ?? (await new Promise((r) => setTimeout(r, wait)).then(once)) ?? [];
}

/** Each row's day price by block, and the store's closes where it has any. */
export interface MorphoDayPrices {
  map: Map<number, number>;
  closes: MorphoCloses | null;
}

/** The days' prices: the store's closes where the market has a series, then
 *  the chain for the days left. "failed" where the store was not read. */
export async function readMorphoDayPrices(o: {
  bare: readonly MorphoPriceRow[];
  series: MorphoSeriesOf | undefined;
  marketId: string;
  chainId: number;
  going: () => boolean;
  /** Milliseconds before a failed read is asked again. */
  wait?: number;
}): Promise<MorphoDayPrices | "failed"> {
  const today = utcDay(Date.now() / 1000);
  const from = utcDay(o.bare[0].ts);
  let stored: MorphoClosePrice[] = [];
  if (o.series && from < today) {
    const got = await fetchMorphoCloses(o.series, from, o.wait);
    if (!got) return "failed";
    stored = got;
  }
  const byDay = new Map(stored.map(([day, price]) => [day, price]));
  const chunks = morphoPriceChunks(morphoPriceDayBlocks(o.bare, MORPHO_PRICE_DAYS, byDay));
  const reads = new Map<number, number>();
  let next = 0;
  const worker = async () => {
    while (o.going() && next < chunks.length) {
      const chunk = chunks[next++];
      for (const [b, price] of await loadMorphoPrices(o.marketId, o.chainId, chunk, o.wait))
        if (price > 0) reads.set(b, price);
    }
  };
  await Promise.all(Array.from({ length: Math.min(2, chunks.length) }, worker));
  return {
    map: morphoDayPriceMap(o.bare, reads, byDay),
    closes: stored.length > 0 ? { prices: stored, unstored: morphoUnstoredDays(o.bare, reads, byDay, today) } : null,
  };
}
