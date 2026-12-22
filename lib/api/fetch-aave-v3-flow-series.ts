// ============================================================================
// FETCH A LIFETIME FLOWS SERIES
// ============================================================================
//
// The Lifetime flows scrubber's day rows for one position, from rails-server
// GET /api/{aave-v3,spark,aave-v4}/flows/daily through the Next hops
// (app/api/{aave-v3,spark,aave-v4}/flows/route.ts). One shape for every family
// (the server's `FlowSeriesWire`, services/aave-v3-flow-series.ts); rails-ops
// reference/lifetime-flows-scrubber.md states it.

import type { FlowEvent, FlowIndexes } from "@/lib/shared/flows-timeline";
import type { FlowBinSeries, SeriesBin } from "@/lib/shared/flows-series";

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
   *  after any event that day in USD (null or absent where unknown)] */
  days: [
    number,
    number,
    FlowEvent["tick"],
    number[],
    ["collateral" | "debt", string, number, number?][],
    [string, number, number][],
    number?,
    [number, string, number][]?,
    (number | null)?,
  ][];
  assets: Record<string, { symbol: string; decimals: number }>;
  /** Per held asset: [day, usd, block] on each day a new price was recorded
   *  (the block absent on an older server, null where none was stored), and
   *  the longest run of held days that recorded none. */
  prices: Record<string, { obs: [number, number, (number | null)?][]; maxGapDays: number }>;
  live: { collateralUsd: number; debtUsd: number };
  unpricedLegs: number;
  /** The Aave V3 Pool family: the whole history per [bucket, asset, token
   *  units, USD at the legs' prices], counted as the bars count it. */
  lifetime?: [string, string, number, number][];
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
  return (await res.json()) as FlowSeries;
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
 *  browser each URL is read once for the life of the tab: the panel asks
 *  again whenever the page hands it a new timeline, and that ask waits on the
 *  first request or takes its answer. A caller's abort drops only its own
 *  wait. A failed read is not kept. */
export async function fetchFlowBinSeries(
  path: string,
  params: Record<string, string>,
  bin: SeriesBin,
  signal?: AbortSignal,
): Promise<FlowBinSeries> {
  const url = `${path}?${new URLSearchParams({ ...params, bin }).toString()}`;
  if (typeof window === "undefined") return readFlowBinSeries(url, path, signal);
  let shared = binSeriesRead.get(url);
  if (!shared) {
    shared = readFlowBinSeries(url, path);
    binSeriesRead.set(url, shared);
    shared.catch(() => binSeriesRead.delete(url));
  }
  const series = await shared;
  if (signal?.aborted) throw new DOMException("The read was aborted.", "AbortError");
  return series;
}

const binSeriesRead = new Map<string, Promise<FlowBinSeries>>();

async function readFlowBinSeries(url: string, path: string, signal?: AbortSignal): Promise<FlowBinSeries> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`fetchFlowBinSeries ${path} failed: ${res.status} ${res.statusText}`);
  return (await res.json()) as FlowBinSeries;
}
