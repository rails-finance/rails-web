// ============================================================================
// FETCH A LIFETIME FLOWS SERIES
// ============================================================================
//
// The Lifetime flows scrubber's day rows for one position, from rails-server
// GET /api/{aave-v3,spark,aave-v4}/flows/daily through the Next hops
// (app/api/{aave-v3,spark,aave-v4}/flows/route.ts). One shape for every family
// (the server's `FlowSeriesWire`, services/aave-v3-flow-series.ts); rails-ops
// reference/lifetime-flows-scrubber.md states it. The hops ask with `near=1`: a
// figure behind which an event has no price within 7 days is null, its priced part
// beside it. An older server answers without either.

import type { FlowEvent, FlowIndexes } from "@/lib/shared/flows-timeline";
import { binInputFromWire, binSeries, type FlowBinSeries, type SeriesBin } from "@/lib/shared/flows-series";

/** The priced part of a day's null figures: `cum` by [bucket index, USD],
 *  `cumAsset` by [bucket index, symbol, USD]; `high`, the addresses behind a null
 *  collateral high. */
export interface FlowDayPart {
  cum?: [number, number][];
  cumAsset?: [number, string, number][];
  high?: string[];
}

export interface FlowSeries {
  wallet: string;
  /** The Aave V3 market, "spark", or the Aave V4 spoke key. */
  market: string;
  /** The buckets the position fills, in drawing order; each day's `cum` aligns to it. */
  buckets: string[];
  /** Today's UTC day number. */
  today: number;
  totalEvents: number;
  /** Transactions with an event other than a liquidation: the position card's count. */
  totalTxs?: number;
  /** [UTC day, events through it, tick, cum per bucket, balances stated
   *  [side, asset, amount, the side's index at the event that recorded it?],
   *  prices carried, transactions through it, the running USD of each
   *  [bucket index, symbol] the day moved, the most the collateral side held
   *  after any event that day in USD (null or absent where unknown), the priced
   *  part of each null figure] */
  days: [
    number,
    number,
    FlowEvent["tick"],
    (number | null)[],
    ["collateral" | "debt", string, number, number?][],
    [string, number, number][],
    number?,
    [number, string, number | null][]?,
    (number | null)?,
    FlowDayPart?,
  ][];
  /** The rule's days, where the answer keeps it. */
  priceDays?: number;
  /** The events left out of the figures, a line's of one day and asset together. */
  leftOut?: { day: number; bucket: string; asset: string; symbol: string; events: number }[];
  assets: Record<string, { symbol: string; decimals: number }>;
  /** Per held asset: [day, usd, block] on each day a new price was recorded
   *  (the block absent on an older server, null where none was stored), and
   *  the longest run of held days that recorded none. */
  prices: Record<
    string,
    {
      obs: [number, number, (number | null)?][];
      maxGapDays: number;
      /** The held days whose last price is over 7 days old: [first, last, the
       *  day it was recorded]. */
      old?: [number, number, number | null][];
    }
  >;
  /** A side is null where an asset on it has no price within 7 days (`old`). */
  live: {
    collateralUsd: number | null;
    debtUsd: number | null;
    pricedCollateralUsd?: number;
    pricedDebtUsd?: number;
    old?: [string, number | null][];
  };
  unpricedLegs: number;
  /** The Aave V3 Pool family: the whole history per [bucket, asset, token
   *  units, USD at the legs' prices], counted as the bars count it. */
  lifetime?: [string, string, number, number | null][];
  /** The priced part of each null value in `lifetime`: [bucket, asset, USD]. */
  pricedLifetime?: [string, string, number][];
  /** Of the liquidated collateral, what the treasury took: [asset, token units]. */
  treasuryFees?: [string, number][];
  /** Per held asset, the reserve's indexes at each completed held day's close
   *  (served from 1 Oct 2026; an older server leaves it out). */
  indexes?: FlowIndexes;
}

export type AaveV3FlowSeries = FlowSeries;

/** GET one family's series: `path` is the Next hop ("/api/spark/flows"). */
export async function fetchFlowSeries(
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<FlowSeries> {
  const qs = new URLSearchParams(params);
  const res = await fetch(`${path}?${qs.toString()}`, { signal });
  if (!res.ok) throw new Error(`fetchFlowSeries ${path} failed: ${res.status} ${res.statusText}`);
  const series = (await res.json()) as FlowSeries;
  if (typeof window !== "undefined") dayRows = { key: readKey(path, params), series, at: Date.now() };
  return series;
}

/** The day rows the page read last. */
let dayRows: { key: string; series: FlowSeries; at: number } | null = null;

/** One position's read, whatever the order of its parameters. */
function readKey(path: string, params: Record<string, string>): string {
  const qs = new URLSearchParams(params);
  qs.sort();
  return `${path}?${qs.toString()}`;
}

export function fetchAaveV3FlowSeries(p: {
  wallet: string;
  market: string;
  signal?: AbortSignal;
}): Promise<FlowSeries> {
  return fetchFlowSeries("/api/aave-v3/flows", { wallet: p.wallet, market: p.market }, p.signal);
}

/** GET one family's Lifetime series: `path` is the series hop
 *  ("/api/spark/flows/series"; lib/api/flow-bin-series-route.ts). In the
 *  browser the panel asks again whenever the page hands it a new timeline:
 *  that ask waits on a request in flight for the same URL, or takes an
 *  answer that settled under BIN_SERIES_KEEP_MS ago. A series runs to the
 *  latest indexed day, so an older answer is read again. A caller's abort
 *  drops only its own wait. A failed read is not kept. Where the page read the
 *  position's day rows under BIN_SERIES_KEEP_MS ago, they are binned here as
 *  the route bins them, and nothing is asked. */
export async function fetchFlowBinSeries(
  path: string,
  params: Record<string, string>,
  bin: SeriesBin,
  signal?: AbortSignal,
): Promise<FlowBinSeries> {
  const url = `${path}?${new URLSearchParams({ ...params, bin }).toString()}`;
  if (typeof window === "undefined") return readFlowBinSeries(url, path, signal);
  const days = dayRows;
  if (days && Date.now() - days.at < BIN_SERIES_KEEP_MS && days.key === readKey(path.replace(/\/series$/, ""), params))
    return binDayRows(days.series, bin);
  const kept = binSeriesRead.get(url);
  let shared = kept && (kept.settledAt == null || Date.now() - kept.settledAt < BIN_SERIES_KEEP_MS) ? kept.read : null;
  if (!shared) {
    const entry: { read: Promise<FlowBinSeries>; settledAt: number | null } = {
      read: readFlowBinSeries(url, path),
      settledAt: null,
    };
    binSeriesRead.set(url, entry);
    entry.read.then(
      () => {
        entry.settledAt = Date.now();
      },
      () => {
        if (binSeriesRead.get(url) === entry) binSeriesRead.delete(url);
      },
    );
    shared = entry.read;
  }
  const series = await shared;
  if (signal?.aborted) throw new DOMException("The read was aborted.", "AbortError");
  return series;
}

const BIN_SERIES_KEEP_MS = 60_000;
const binSeriesRead = new Map<string, { read: Promise<FlowBinSeries>; settledAt: number | null }>();

async function readFlowBinSeries(url: string, path: string, signal?: AbortSignal): Promise<FlowBinSeries> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`fetchFlowBinSeries ${path} failed: ${res.status} ${res.statusText}`);
  return (await res.json()) as FlowBinSeries;
}

/** A position's day rows as its line: the series route's answer, with no
 *  points where the rows hold no active day. */
export function binDayRows(daily: FlowSeries, bin: SeriesBin): FlowBinSeries {
  const none = { bin, first: null, today: daily.today, window: null, points: [], gaps: [] };
  return binSeries(binInputFromWire(daily), bin) ?? (none as unknown as FlowBinSeries);
}
