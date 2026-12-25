// A Morpho Blue position's oracle price for each UTC day with events
// (lib/morpho/price-days.ts). On Ethereum the day's close comes from the shared
// daily price store (rails-ops reference/daily-prices.md), read once, as the
// series `morpho:<oracle>:<collateral>:<loan>` in the loan token; the chain
// answers for today and for a day the store has none for, at the block of the
// day's last event. A store that was not read twice ends the read: its days
// are not asked of the chain. What a page has read it keeps (`MorphoPricesRead`),
// so an event that arrives later asks for its own day alone.

import {
  MORPHO_PRICE_DAYS,
  type MorphoClosePrice,
  type MorphoDayMiss,
  morphoDayPriceMap,
  morphoMissedDays,
  morphoPriceChunks,
  morphoPriceDayBlocks,
  type MorphoPriceRow,
  morphoUnstoredDays,
  utcDay,
} from "@/lib/morpho/price-days";
import type { MorphoCloses } from "@/lib/morpho/flows";
import type { MorphoPricesResponse } from "@/lib/sources/chain/morpho-prices";
import { type DailyAnswer, dailyBlocksFromAnswer, dailyPricesFromAnswer } from "@/lib/api/fetch-daily-prices";

/** A price request with no answer in this long has failed. */
const PRICE_WAIT_MS = 20_000;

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
      const r = await fetch(`/api/prices/daily?${qs.toString()}`, { signal: AbortSignal.timeout(PRICE_WAIT_MS) });
      if (r.status === 400) return [];
      return r.ok ? morphoClosesOf((await r.json()) as DailyAnswer, p) : null;
    } catch {
      return null;
    }
  };
  return (await once()) ?? (await new Promise((r) => setTimeout(r, wait)).then(once));
}

/** One request's prices by block, asked once more after a failure; null where
 *  both fail, and the days it held take the nearest price within 7 days. */
async function loadMorphoPrices(
  marketId: string,
  chainId: number,
  blocks: number[],
  wait = 800,
  timeout = PRICE_WAIT_MS,
): Promise<[number, number][] | null> {
  // The one spelling the route takes (`parseMorphoPricesQuery`), for one
  // edge-cache entry per set of blocks; `v=1` keys a changed answer away from an older one.
  const market = marketId.toLowerCase().replace(/^0x/, "");
  const url = `/api/chain/morpho/prices?chain=${chainId}&market=${market}&blocks=${blocks.join(",")}&v=1`;
  const once = async (): Promise<[number, number][] | null> => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
      const d = r.ok ? ((await r.json()) as MorphoPricesResponse) : null;
      return Array.isArray(d?.prices) ? d.prices : null;
    } catch {
      return null;
    }
  };
  return (await once()) ?? (await new Promise((r) => setTimeout(r, wait)).then(once));
}

/** What a page has read of one market's prices: the store's closes, once, and
 *  the chain's answer by block, null where it gave none. A block whose
 *  request failed is not kept, so the next read asks for it again. */
export interface MorphoPricesRead {
  store: Promise<MorphoClosePrice[] | null> | null;
  blocks: Map<number, number | null>;
}
export const morphoPricesRead = (): MorphoPricesRead => ({ store: null, blocks: new Map() });

/** Each row's day price by block, and the store's closes where it has any. */
export interface MorphoDayPrices {
  map: Map<number, number>;
  closes: MorphoCloses | null;
  /** Days whose request failed. */
  unread: number;
  /** Each day the read left without an answer, and why. */
  missed: ReadonlyMap<number, MorphoDayMiss>;
}

/** The days' prices: the store's closes where the market has a series, then
 *  the chain for the days left. "failed" where the store was not read. */
export async function readMorphoDayPrices(o: {
  bare: readonly MorphoPriceRow[];
  series: MorphoSeriesOf | undefined;
  marketId: string;
  chainId: number;
  going: () => boolean;
  /** What the page has read of this market so far; added to here. */
  had?: MorphoPricesRead;
  /** Milliseconds before a failed read is asked again. */
  wait?: number;
  /** Milliseconds a block request may take. */
  timeout?: number;
}): Promise<MorphoDayPrices | "failed"> {
  const today = utcDay(Date.now() / 1000);
  const from = utcDay(o.bare[0].ts);
  const had = o.had ?? morphoPricesRead();
  if (o.series && from < today) had.store ??= fetchMorphoCloses(o.series, from, o.wait);
  const answered = had.store ? await had.store : [];
  if (!answered) {
    had.store = null;
    return "failed";
  }
  // The running day's row is a price in progress, not a close.
  const stored = answered.filter(([day]) => day < today);
  const byDay = new Map(stored.map(([day, price]) => [day, price]));
  const wanted = morphoPriceDayBlocks(o.bare, MORPHO_PRICE_DAYS, byDay);
  const chunks = morphoPriceChunks(wanted.filter((b) => !had.blocks.has(b)));
  let next = 0;
  const worker = async () => {
    while (o.going() && next < chunks.length) {
      const chunk = chunks[next++];
      const answer = await loadMorphoPrices(o.marketId, o.chainId, chunk, o.wait, o.timeout);
      if (!answer) continue;
      const got = new Map(answer);
      for (const b of chunk) had.blocks.set(b, (got.get(b) ?? 0) > 0 ? got.get(b)! : null);
    }
  };
  await Promise.all(Array.from({ length: Math.min(2, chunks.length) }, worker));
  const unread = wanted.filter((b) => !had.blocks.has(b)).length;
  const reads = new Map([...had.blocks].filter((r): r is [number, number] => r[1] != null));
  return {
    map: morphoDayPriceMap(o.bare, reads, byDay),
    closes: stored.length > 0 ? { prices: stored, unstored: morphoUnstoredDays(o.bare, reads, byDay, today) } : null,
    unread,
    missed: morphoMissedDays(o.bare, wanted, (b) => had.blocks.has(b), byDay),
  };
}
