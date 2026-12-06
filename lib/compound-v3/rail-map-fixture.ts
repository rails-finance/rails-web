// The Compound V3 map's fixtures (ui-jobs 963): made-up answers built to the
// rail answer's contract (scripts/fixtures/compound-v3-rail-map/), read in
// place of the route on a preview and in local dev, and never in production,
// under the rail maps' gate (lib/shared/rail-map/fixture.ts). The build's
// exclude of the fixture files (next.config.ts) applies only when VERCEL_ENV
// is "production" at build time.
//
// The fixture addresses are 0x963...c301 to 0x963...c308. A fixture carries
// the token names the load reads for its collateral (`_tokens`, the shape of
// the api's POST /api/reference/erc20 `tokens`), so nothing else is read; its
// `_http_status` stands for the route's: 404 the route not served, any other
// failure the index not answering.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import {
  COMPOUND_RAIL_UNSERVED,
  compoundRailAnswer,
  type CompoundRailAnswer,
  type CompoundRailToken,
} from "./rail-map";

/** The map's read: the answer and its collateral tokens' names. */
export interface CompoundRailRead {
  answer: CompoundRailAnswer;
  tokens: Record<string, CompoundRailToken>;
}

/** Each fixture's made-up address, by its file's name. */
export const COMPOUND_V3_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x963000000000000000000000000000000000c301": "borrower",
  "0x963000000000000000000000000000000000c302": "supplier",
  "0x963000000000000000000000000000000000c303": "acting",
  "0x963000000000000000000000000000000000c304": "transfers",
  "0x963000000000000000000000000000000000c305": "crossing",
  "0x963000000000000000000000000000000000c306": "too-heavy",
  "0x963000000000000000000000000000000000c307": "error",
  "0x963000000000000000000000000000000000c308": "bad-debt",
};

/** The fixture file an address reads, or null: the file
 *  `COMPOUND_V3_RAIL_FIXTURE` names (any address), else the made-up
 *  address's file; null in production and for every real address. */
export function compoundV3RailFixturePath(address: string, env: RailFixtureEnv, cwd: string): string | null {
  if (!railFixturesAllowed(env)) return null;
  const named = env.COMPOUND_V3_RAIL_FIXTURE;
  if (named) return named;
  const name = COMPOUND_V3_RAIL_FIXTURE_ADDRESSES[address];
  return name ? path.join(cwd, "scripts/fixtures/compound-v3-rail-map", `${name}.json`) : null;
}

/** Token names in the api's `token_meta` shape, by address: a symbol, else
 *  none; decimals where stored. */
export function compoundTokensOf(raw: unknown): Record<string, CompoundRailToken> {
  const out: Record<string, CompoundRailToken> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [addr, row] of Object.entries(raw as Record<string, unknown>)) {
    const r = (row ?? {}) as { symbol?: unknown; decimals?: unknown };
    const a = addr.toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(a) || typeof r.symbol !== "string" || !r.symbol) continue;
    out[a] = { symbol: r.symbol, ...(typeof r.decimals === "number" ? { decimals: r.decimals } : {}) };
  }
  return out;
}

/** The unserved read: the route answered 404. */
export const COMPOUND_V3_RAIL_UNSERVED: CompoundRailRead = { answer: COMPOUND_RAIL_UNSERVED, tokens: {} };

/** A fixture's JSON as the page's read. */
export function compoundV3FixtureRead(json: Record<string, unknown>): CompoundRailRead | null {
  const status = typeof json._http_status === "number" ? json._http_status : 200;
  if (status === 404) return COMPOUND_V3_RAIL_UNSERVED;
  if (status !== 200) return null;
  const answer = compoundRailAnswer(json);
  return { answer, tokens: { ...answer.tokens, ...compoundTokensOf(json._tokens) } };
}

/** The fixture's read, or undefined where the file cannot be read (a build
 *  that did not trace it): the caller then goes to the live route. */
export async function tryReadCompoundV3Fixture(file: string): Promise<CompoundRailRead | null | undefined> {
  try {
    const { readFile } = await import("node:fs/promises");
    return compoundV3FixtureRead(JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>);
  } catch (err) {
    console.error("compound v3 map fixture unreadable:", err);
    return undefined;
  }
}
