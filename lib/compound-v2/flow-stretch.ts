// A stretch of a Compound V2 account's life replayed from where the server says
// the account stood before it (`/api/compound-v2/timeline/state`), so an event's
// Figures need the events round it and not the history before them
// (lib/shared/ctoken-flows.ts `CTokenOpening`). Pure.

import { NATIVE } from "@/lib/shared/asset-roster";
import type { CTokenFlowRow, CTokenOpening, CTokenRead } from "@/lib/shared/ctoken-flows";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { compoundV2FlowRows } from "@/lib/compound-v2/flows";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { compoundV2EthFactor, ETH_FACTOR, USDC_ETH } from "@/lib/compound-v2/at-block-prices";

/** An ETH-year price's two parts, else null: the market's in ETH, and USDC's. */
type EthParts = [market: number, usdc: number] | null;
type Knot = [at: number, index: number];

export interface CompoundV2State {
  /** Events before the stretch. */
  before: number;
  /** Each market as the last event before the stretch left it. */
  markets: [
    market: string,
    supply: number,
    supplyIndex: number | null,
    debt: number,
    debtIndex: number,
    price: number | null,
    priceBlock: number,
    supplyAt: number | null,
    debtAt: number | null,
    parts: EthParts,
    own: [price: number, block: number, at: number, parts: EthParts] | null,
  ][];
  /** Each line's running total; the dollars leave out the events with no
   *  price. */
  lines: [line: string, market: string, tokens: number, usd: number | null, events: number, unpriced: number][];
  /** The priced part of each null line. */
  pricedLines?: [line: string, market: string, usd: number][];
  next: Record<string, { supply: Knot | null; debt: Knot | null }>;
  /** Each market's first price after the stretch, within 7 days of its last event. */
  after?: Record<string, [price: number, block: number, at: number, parts: EthParts] | null>;
  /** One per event of the stretch, in order; a price of 0, or null, is none. */
  prices: [event: string, price: number | null, block: number, parts: EthParts][];
}

const factorOf = (parts: EthParts) => (parts ? { factor: { eth: parts[0], usdcEth: parts[1] } } : {});
const readOf = (usd: number | null, block: number, parts: EthParts): CTokenRead | null =>
  usd != null && usd > 0 ? { usd, block, ...factorOf(parts) } : null;
const symbolOf = (market: string) => COMPOUND_V2_MARKET_BY_KEY[market]?.symbol ?? market.toUpperCase();

/** The account before the stretch, of no events where it opens the life. */
export function compoundV2Opening(s: CompoundV2State, borrower: boolean): CTokenOpening {
  const pricedPart = new Map(s.pricedLines?.map(([line, market, usd]) => [`${line}|${market}`, usd]));
  return {
    events: s.before,
    ts: Math.max(0, ...s.markets.map((m) => Math.max(m[7] ?? 0, m[8] ?? 0))),
    borrower,
    markets: s.markets.map(
      ([market, supply, supplyIndex, debt, debtIndex, price, block, supplyTs, debtTs, parts, own]) => ({
        market,
        symbol: symbolOf(market),
        underlying: COMPOUND_V2_MARKET_BY_KEY[market] ? (COMPOUND_V2_MARKET_BY_KEY[market].underlying ?? NATIVE) : null,
        supply,
        supplyIndex,
        supplyTs,
        debt,
        debtIndex,
        debtTs,
        price: readOf(price, block, parts),
        own: own && { usd: own[0], block: own[1], ts: own[2], ...factorOf(own[3]) },
      }),
    ),
    lines: s.lines.map(([line, market, amount, usd, events, unpriced]) => ({
      bucket: `ct-${line}`,
      market,
      symbol: symbolOf(market),
      amount,
      usd: unpriced >= events ? null : (usd ?? pricedPart.get(`${line}|${market}`) ?? 0),
      events,
      ...(unpriced > 0 ? { leftOut: unpriced } : {}),
    })),
    next: s.next,
    ...(s.after
      ? {
          after: Object.entries(s.after).flatMap(([market, a]) =>
            a ? [{ market, usd: a[0], block: a[1], ts: a[2], ...factorOf(a[3]) }] : [],
          ),
        }
      : {}),
  };
}

/** The stretch's events as the replay reads them, with the server's prices;
 *  null where it holds other events than these. */
export function compoundV2StretchRows(
  events: readonly BaseActivityEvent[],
  s: CompoundV2State,
): CTokenFlowRow[] | null {
  const at = new Map(s.prices.map((p) => [p[0], p]));
  if (at.size !== events.length || events.some((e) => !at.has(e.id))) return null;
  return compoundV2FlowRows(events, null).map((row) => {
    const [, price, block, parts] = at.get(row.id)!;
    // The server has no price for the market at any event of the life.
    if (price == null || !(price > 0)) return { ...row, noPrice: "unread" as const };
    if (block !== row.block) return { ...row, nearest: readOf(price, block, parts)! };
    return { ...row, price, ...(parts ? { ethFactor: { eth: parts[0], usdcEth: parts[1] } } : {}) };
  });
}

/** What the price reads answered: USD by `${block}:${market}`, and the pairs the
 *  oracle gave no price. */
export interface CompoundV2PricesRead {
  prices: ReadonlyMap<string, number>;
  none: ReadonlySet<string>;
}

const pairOf = (r: CTokenFlowRow) => `${r.block}:${r.market}`;

/** A transaction's (block, market) pairs with no price of their own. */
export const compoundV2UnpricedPairs = (rows: readonly CTokenFlowRow[], tx: string): string[] => [
  ...new Set(rows.flatMap((r) => (r.tx === tx && r.price == null ? [pairOf(r)] : []))),
];

/** Those rows with what the read answered: their own price, or why they have
 *  none. `whole`: no other source prices the rows, so one outside `asked` was
 *  not asked for. */
export function compoundV2PricedRows(
  rows: readonly CTokenFlowRow[],
  asked: ReadonlySet<string>,
  got: CompoundV2PricesRead,
  whole = false,
): CTokenFlowRow[] {
  return rows.map((r) => {
    const pair = pairOf(r);
    if (r.price != null) return r;
    if (!asked.has(pair)) return whole ? { ...r, noPrice: "unasked" as const } : r;
    const price = got.prices.get(pair);
    if (price == null) return { ...r, noPrice: got.none.has(pair) ? ("none" as const) : ("unread" as const) };
    const { nearest: _, ...own } = r;
    const ethFactor = compoundV2EthFactor(got.prices, r.block, r.market);
    return { ...own, price, ...(ethFactor ? { ethFactor } : {}) };
  });
}

/** Each event's own price by `${block}:${market}`, as the price read keys it. */
export function compoundV2StretchPrices(rows: readonly CTokenFlowRow[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) {
    if (r.price == null) continue;
    out.set(`${r.block}:${r.market}`, r.price);
    if (!r.ethFactor) continue;
    out.set(`${r.block}:${r.market}${ETH_FACTOR}`, r.ethFactor.eth);
    out.set(`${r.block}:${USDC_ETH}`, r.ethFactor.usdcEth);
  }
  return out;
}

/** Events read so far, by id, with their number in the life. */
export type NumberedEvents = ReadonlyMap<number, BaseActivityEvent>;

/** The most events a read takes on each side of the one asked for. */
const ROUND = 60;

/** The days of daily prices a stretch needs. */
export interface PriceDays {
  from: number;
  to: number;
}

/** Days read either side of a stretch. A price stands for an event within 7
 *  days, and a block past the days read is dated by a steady 7,200 a day; at
 *  the slowest the chain has made them (about 4,900), 14 days keep it out. */
const PRICE_DAYS = 14;

export function compoundV2PriceDays(events: readonly BaseActivityEvent[]): PriceDays {
  const days = events.map((e) => Math.floor(e.timestamp / 86_400));
  return { from: Math.min(...days) - PRICE_DAYS, to: Math.max(...days) + PRICE_DAYS };
}

/** The events round one, oldest first: those that follow on by number, whole
 *  transactions at both ends. */
export function eventsRound(held: NumberedEvents, n: number, round = ROUND): BaseActivityEvent[] {
  const same = (a: number, b: number) => held.get(a)!.txHash === held.get(b)!.txHash;
  const end = (dir: 1 | -1) => {
    let i = n;
    while (held.has(i + dir) && (Math.abs(i - n) < round || same(i, i + dir))) i += dir;
    return i;
  };
  const out: BaseActivityEvent[] = [];
  for (let i = end(-1), to = end(1); i <= to; i++) out.push(held.get(i)!);
  return out;
}
