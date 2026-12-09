// The Aave V3 map's read, done on the server (ui-jobs 963): the rail answer
// (GET /api/aave-v3/rail/<address>?limit=500) through the adapter
// (`aaveRailAnswer`), and each reserve it names with its symbol and decimals
// (token metadata, `resolveV3Tokens`). A 404 is the route not served yet:
// the map draws its gap state. Any other failure is null: the page says the
// index did not answer. In development, AAVE_RAIL_FIXTURE=<path to a JSON
// file> reads that file in place of the route, its tokens from the file's
// `_tokens` (scripts/fixtures/aave-v3-rail-map/).

import { cache } from "react";
import { boxHop, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { resolveV3Tokens } from "@/lib/sources/chain/aave-v3-tokens";
import { AAVE_RAIL_UNSERVED, aaveRailAnswer, type AaveRailAnswer } from "@/lib/aave-v3/rail-map";
import { loadAaveRailRoster } from "@/lib/aave-v3/rail-map-markets";
import { railFetchCache, type RailReadFor } from "@/lib/shared/rail-map/fetch-cache";
import { AAVE_V3_RAIL, type AaveRailDeployment, type AaveRailRoster } from "@/lib/aave-v3/rail-map-layout";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

export interface AaveRailRead {
  answer: AaveRailAnswer;
  /** Each token the answer names, by lower-cased address. */
  tokens: Record<string, { symbol: string; decimals: number; address?: string }>;
  /** Each market's reserves, with their bonus and reserve factor, as the
   *  markets page reads them; null where that read failed. */
  roster: AaveRailRoster | null;
}

/** The tokens the answer names: its rows' legs and reserves, its footpaths
 *  and totals' reserves. */
function tokenAddresses(a: AaveRailAnswer): string[] {
  const out = new Set<string>();
  for (const r of a.rows ?? [])
    for (const h of r.routes) {
      if (h.reserve) out.add(h.reserve);
      for (const l of h.legs) if (/^0x[0-9a-f]{40}$/.test(l.reserve)) out.add(l.reserve);
    }
  for (const f of a.footpaths) out.add(f.reserve);
  for (const k of [...Object.keys(a.routeTotals ?? {}), ...Object.keys(a.signalTotals ?? {})]) {
    const reserve = k.split(":")[2];
    if (reserve && /^0x[0-9a-f]{40}$/i.test(reserve)) out.add(reserve.toLowerCase());
  }
  return [...out];
}

async function withTokens(answer: AaveRailAnswer): Promise<Omit<AaveRailRead, "roster">> {
  const addresses = tokenAddresses(answer);
  if (addresses.length === 0) return { answer, tokens: {} };
  const metas = await resolveV3Tokens(addresses, MAINNET_CHAIN_ID);
  const tokens: AaveRailRead["tokens"] = {};
  // A token whose decimals did not load carries no amount on the map.
  for (const m of metas.values()) if (!m.unresolved) tokens[m.address] = { symbol: m.symbol, decimals: m.decimals };
  return { answer, tokens };
}

/** The rail answer for `query` from the live route (`/api/<route>/rail`,
 *  answered in the deployment's markets); null where the read fails, the
 *  unserved answer on a 404. SparkLend's map reads its route through it. */
export async function readAaveFamilyRail(
  route: string,
  address: string,
  query: string,
  dep: AaveRailDeployment,
  use: RailReadFor = "map",
): Promise<Omit<AaveRailRead, "roster"> | null> {
  try {
    const hop = await boxHop();
    if (!hop) return null;
    const res = await fetch(`${hop.baseUrl}/api/${route}/rail/${address}?${query}`, {
      ...railFetchCache(use),
      headers: hop.headers,
      signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
    });
    if (res.status === 404) return { answer: AAVE_RAIL_UNSERVED, tokens: {} };
    if (!res.ok) return null;
    return await withTokens(aaveRailAnswer(await res.json(), dep));
  } catch (err) {
    console.error(`${dep.name} map read failed:`, err);
    return null;
  }
}

/** The rail answer for `query`, or the fixture; null where the read fails,
 *  the unserved answer on a 404. */
async function readRail(
  address: string,
  query: string,
  use: RailReadFor,
): Promise<Omit<AaveRailRead, "roster"> | null> {
  const fixture = process.env.NODE_ENV !== "production" ? process.env.AAVE_RAIL_FIXTURE : undefined;
  if (fixture) {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(fixture, "utf8")) as Record<string, unknown>;
    const tokens = (json._tokens ?? {}) as AaveRailRead["tokens"];
    return { answer: aaveRailAnswer(json), tokens };
  }
  return readAaveFamilyRail("aave-v3", address, query, AAVE_V3_RAIL, use);
}

/** `use` "strip": a position page's map strip, its rail answer read
 *  through Next's data cache for a minute (lib/shared/rail-map/fetch-cache.ts);
 *  a map page and a line filter read fresh. Each `use` is its own entry in
 *  the request's dedupe. */
export const loadAaveRail = cache(async (address: string, use: RailReadFor = "map"): Promise<AaveRailRead | null> => {
  const fixture = process.env.NODE_ENV !== "production" ? process.env.AAVE_RAIL_FIXTURE : undefined;
  const [read, roster] = await Promise.all([
    readRail(address, `limit=${RAIL_LIMIT}`, use),
    // The fixture carries its roster (`_markets`), so nothing calls a chain.
    fixture ? fixtureRoster(fixture) : loadAaveRailRoster(),
  ]);
  return read ? { ...read, roster } : null;
});

async function fixtureRoster(path: string): Promise<AaveRailRoster | null> {
  const { readFile } = await import("node:fs/promises");
  const json = JSON.parse(await readFile(path, "utf8")) as { _markets?: AaveRailRoster };
  return json._markets ?? null;
}
