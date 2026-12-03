// The Liquity V2 map's read, done on the server (ui-jobs 875, 947): the rail
// answer (GET /api/liquity-v2/rail/<address>, or one transaction's with
// `?tx=`) through the adapter
// (`liquityRailAnswer`). A 404 is the route not served yet: the map draws
// its gap state. Any other failure is null: the page says the index did not
// answer. In development, LIQUITY_RAIL_FIXTURE=<path to a JSON file> reads
// that file in place of the route (scripts/fixtures/liquity-v2-rail-map/).

import { cache } from "react";
import { boxHop, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import {
  LIQUITY_RAIL_UNSERVED,
  liquityBoxFromParam,
  liquityRailAnswer,
  liquityRailTxJson,
  liquityRouteTxs,
  type LiquityRailAnswer,
} from "@/lib/liquity-v2/rail-map";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

/** The rail answer for `query`, or the fixture; null where the read fails,
 *  the unserved answer on a 404. */
async function readRail(address: string, query: string, tx: string | null = null): Promise<LiquityRailAnswer | null> {
  const fixture = process.env.NODE_ENV !== "production" ? process.env.LIQUITY_RAIL_FIXTURE : undefined;
  if (fixture) {
    const { readFile } = await import("node:fs/promises");
    const json: unknown = JSON.parse(await readFile(fixture, "utf8"));
    return liquityRailAnswer(tx ? liquityRailTxJson(json, tx) : json);
  }
  try {
    const hop = await boxHop();
    if (!hop) return null;
    const res = await fetch(`${hop.baseUrl}/api/liquity-v2/rail/${address}?${query}`, {
      cache: "no-store",
      headers: hop.headers,
      signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
    });
    if (res.status === 404) return LIQUITY_RAIL_UNSERVED;
    if (!res.ok) return null;
    return liquityRailAnswer(await res.json());
  } catch (err) {
    console.error("liquity v2 map read failed:", err);
    return null;
  }
}

export const loadLiquityRail = cache(
  async (address: string): Promise<LiquityRailAnswer | null> => readRail(address, `limit=${RAIL_LIMIT}`),
);

/** One transaction's row of the rail answer (`?tx=<hash>`, ui-jobs 947),
 *  with the address's summary where the route carries it (ui-jobs 954):
 *  the event page's map. With the fixture, the fixture answered as the
 *  route answers `?tx=`. */
export const loadLiquityRailTx = cache(
  async (address: string, tx: string): Promise<LiquityRailAnswer | null> => readRail(address, `tx=${tx}`, tx),
);

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** A timeline's `?box=route:<id>&by=<address>` filter (ui-jobs 947) as the
 *  route's transactions, read from the map address's rail answer; with
 *  `troveId`, those on that Trove. Null where the query names no route or
 *  the read fails. */
export async function loadLiquityRouteTxs(
  query: { box?: string | string[]; by?: string | string[] } | undefined,
  fallbackBy: string | null,
  troveId: string | null,
): Promise<string[] | null> {
  const routeId = liquityBoxFromParam(one(query?.box));
  const raw = one(query?.by) ?? fallbackBy ?? "";
  if (!routeId || !/^0x[0-9a-fA-F]{40}$/.test(raw)) return null;
  const txs = liquityRouteTxs(await loadLiquityRail(raw.toLowerCase()), routeId, troveId);
  return txs.length > 0 ? txs : null;
}
