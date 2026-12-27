// The Dolomite proxy routes' reads, callable from a route handler and from
// the position page's loader alike (lib/shared/proxy-answer.ts). Each takes the
// proxy's query and a hop to the box, and answers what the route answers; the
// routes' header comments carry the argument for each shape. SERVER-ONLY.

import { leaveOutContracts } from "@/lib/shared/listed-contracts";
import { timelineCacheHeaders } from "@/lib/shared/decimals-unread";
import { forwardStored, withStoredValues, type StoredAge } from "@/lib/shared/stored-listing";
import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import { buildDolomitePositionRows, type RawDolomiteAccountRow } from "@/lib/sources/api/dolomite-positions";
import { withRowCeiling } from "@/lib/shared/timeline-row-ceiling";
import { buildDolomiteTimeline, type DolomiteMvRow } from "@/lib/sources/api/dolomite-timeline";
import { resolveDolomiteMarketState } from "@/lib/sources/chain/dolomite-markets";
import { toTimelineWire } from "@/lib/shared/timeline-wire";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { resolveOpeningAssetKeys, type UpstreamOpeningBalance } from "@/lib/shared/timeline-opening-balance-wire";
import { proxyFail, proxyOk, type ProxyAnswer } from "@/lib/shared/proxy-answer";
import type { SsrHop } from "@/lib/shared/listing-ssr";

interface PositionsRawResponse extends StoredAge {
  rows: RawDolomiteAccountRow[];
  total: number;
  limit: number;
  offset: number;
}

/** The backend's max page size. */
const PAGE_LIMIT = 5000;
/** Hard stop on the cursor walk — if it ever trips, events.length <
 *  totalEvents states the truncation plainly rather than looping unbounded. */
const MAX_PAGES = 20;

interface TimelineRowsResponse {
  owner: string;
  accountNumber: string | null;
  rows: DolomiteMvRow[];
  totalEvents: number;
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  /** Where `?recent=N` drew the line — see the fetch loop below. Null (or
   *  absent, on a backend that predates it) means the pages ARE the whole
   *  history. */
  cutoffBlock?: number | null;
}

/** Answers `/api/dolomite/positions`. */
export async function readDolomitePositions(
  sp: URLSearchParams,
  hop: SsrHop,
  signal?: AbortSignal,
): Promise<ProxyAnswer<unknown>> {
  const qs = new URLSearchParams();
  if (sp.get("owner")) qs.set("owner", sp.get("owner")!);
  if (sp.get("accountNumber")) qs.set("accountNumber", sp.get("accountNumber")!);
  if (sp.get("status")) qs.set("status", sp.get("status")!);
  if (sp.get("hasDebt")) qs.set("hasDebt", sp.get("hasDebt")!);
  if (sp.get("noDebt")) qs.set("noDebt", sp.get("noDebt")!);
  if (sp.get("hasLiquidations")) qs.set("hasLiquidations", sp.get("hasLiquidations")!);
  // A transaction-count or USD bound travels only as a whole number.
  for (const k of ["minTx", "maxTx", "minDebtUsd", "maxDebtUsd", "minCollUsd", "maxCollUsd"]) {
    const v = sp.get(k);
    if (v != null && /^\d+$/.test(v)) qs.set(k, v);
  }
  if (sp.get("kind")) qs.set("kind", sp.get("kind")!);
  // Market ids are the core's numeric ids: a CSV of whole numbers or nothing.
  for (const k of ["supplyMarkets", "borrowMarkets"]) {
    const v = sp.get(k);
    if (v && /^\d+(,\d+)*$/.test(v)) qs.set(k, v);
  }
  // Allowlist, like sortOrder: an unrecognised value is dropped rather than
  // forwarded verbatim, so rails-server's own default (recent) decides it —
  // same "unrecognised ⇒ default, no error" stance the route takes throughout.
  const sortBy = sp.get("sortBy");
  if (sortBy === "debt" || sortBy === "coll") qs.set("sortBy", sortBy);
  qs.set("sortOrder", sp.get("sortOrder") === "asc" ? "asc" : "desc");
  if (sp.get("limit") != null) qs.set("limit", sp.get("limit")!);
  if (sp.get("offset") != null) qs.set("offset", sp.get("offset")!);
  const stored = forwardStored(sp, qs);

  leaveOutContracts(qs);
  const url = `${hop.baseUrl}/api/dolomite/positions?${qs.toString()}`;
  const response = await fetch(url, { signal, headers: hop.headers });
  if (!response.ok) {
    console.error(`Backend API error: ${response.status} ${response.statusText}`);
    return proxyFail(response.status, { success: false, error: `Backend error: ${response.statusText}` });
  }
  const raw = (await response.json()) as PositionsRawResponse;
  const rows = await buildDolomitePositionRows(raw.rows, stored ? "stored" : undefined);
  const data = stored ? withStoredValues(rows, raw.rows, raw) : rows;
  return proxyOk(
    {
      success: true,
      data,
      pagination: { total: raw.total, limit: raw.limit, offset: raw.offset },
    },
    proxyCacheControl(response, LISTING_CACHE_CONTROL),
  );
}

/** Answers `/api/dolomite/timeline`. */
export async function readDolomiteTimeline(sp: URLSearchParams, hop: SsrHop): Promise<ProxyAnswer<unknown>> {
  const owner = sp.get("owner");
  const accountNumber = sp.get("accountNumber");
  if (!owner || !accountNumber) {
    return proxyFail(400, { error: "owner and accountNumber are required" });
  }
  // Passed straight through, validated upstream: rails-server owns the shape of
  // `recent` and answers a bad one with its own 400. Sent on the FIRST page
  // only — the window and the cursor compose upstream, and page one's cursor
  // already sits at or past the cutoff, so re-sending it would let a fresh
  // event move a recomputed cutoff up mid-drain.
  const recent = sp.get("recent");

  const rows: DolomiteMvRow[] = [];
  let totalEvents = 0;
  let cursor: string | null = null;
  let cutoffBlock: number | null = null;
  let lastResponse: Response | null = null;
  // True when the walk hit MAX_PAGES with the backend still saying `hasMore`
  // — the drained rows are then a prefix of the history, and the page's
  // row-ceiling disclosure states it rather than a cut list passing as whole.
  let stoppedShort = false;

  // Market identity is NOT on the rows (the roster grows by governance and
  // nothing hardcodes it) — resolve it from the core's own roster at head,
  // concurrently with the first backend page. Rows whose market can't be
  // resolved state no amount, and the answer is not cached.
  const marketStatePromise = resolveDolomiteMarketState();

  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({ owner, accountNumber, limit: String(PAGE_LIMIT) });
    if (recent && page === 0) qs.set("recent", recent);
    if (cursor) qs.set("cursor", cursor);
    const response = await fetch(`${hop.baseUrl}/api/dolomite/timeline?${qs.toString()}`, { headers: hop.headers });
    if (!response.ok) {
      console.error(`Backend API error: ${response.status} ${response.statusText}`);
      return proxyFail(response.status, { error: `Backend error: ${response.statusText}` });
    }
    const json = (await response.json()) as TimelineRowsResponse;
    rows.push(...json.rows);
    totalEvents = json.totalEvents;
    if (page === 0) cutoffBlock = json.cutoffBlock ?? null;
    lastResponse = response;
    if (!json.hasMore || !json.nextCursor) break;
    cursor = json.nextCursor;
    stoppedShort = page === MAX_PAGES - 1;
  }

  const { state } = await marketStatePromise;
  const data = {
    ...withRowCeiling(buildDolomiteTimeline(rows, owner, accountNumber, state, totalEvents), {
      totalEvents,
      truncated: stoppedShort,
    }),
    cutoffBlock,
  };
  return proxyOk(
    toTimelineWire(data, MAINNET_CHAIN_ID),
    lastResponse
      ? timelineCacheHeaders(data.events, proxyCacheControl(lastResponse, LISTING_CACHE_CONTROL))
      : undefined,
  );
}

/** Answers `/api/dolomite/timeline/summary`. */
export async function readDolomiteOpeningBalance(sp: URLSearchParams, hop: SsrHop): Promise<ProxyAnswer<unknown>> {
  const owner = sp.get("owner");
  const accountNumber = sp.get("accountNumber");
  const cutoffBlock = sp.get("cutoffBlock");
  if (!owner || !accountNumber) {
    return proxyFail(400, { error: "owner and accountNumber are required" });
  }
  if (!cutoffBlock) return proxyFail(400, { error: "cutoffBlock is required" });

  const qs = new URLSearchParams({ owner, accountNumber, cutoffBlock });
  const url = `${hop.baseUrl}/api/dolomite/timeline/summary?${qs.toString()}`;
  const [response, marketState] = await Promise.all([
    fetch(url, { headers: hop.headers }),
    resolveDolomiteMarketState(),
  ]);
  if (!response.ok) {
    console.error(`Backend API error: ${response.status} ${response.statusText}`);
    return proxyFail(response.status, { error: `Backend error: ${response.statusText}` });
  }
  const upstream = (await response.json()) as UpstreamOpeningBalance;
  const { state } = marketState;
  const marketOf = (key: string) => (/^\d+$/.test(key) ? state.get(Number(key)) : undefined);
  const opening = resolveOpeningAssetKeys(
    upstream,
    (key) => marketOf(key)?.symbol,
    (key) => marketOf(key)?.decimals,
  );
  const unread = opening.flows?.some((f) => f.decimals == null) ?? false;
  return proxyOk(opening, timelineCacheHeaders([], proxyCacheControl(response, LISTING_CACHE_CONTROL), unread));
}
