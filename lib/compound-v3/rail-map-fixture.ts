// The Compound V3 maps' fixtures (ui-jobs 963): made-up answers built to the
// rail answer's contract (scripts/fixtures/compound-v3-rail-map/ on Ethereum,
// scripts/fixtures/compound-v3-base-rail-map/ on Base,
// scripts/fixtures/compound-v3-arbitrum-rail-map/ on Arbitrum), read in
// place of the route on a preview and in local dev, and never in production,
// under the rail maps' gate (lib/shared/rail-map/fixture.ts). The build's
// exclude of the fixture files (next.config.ts) applies only when VERCEL_ENV
// is "production" at build time.
//
// The fixture addresses are 0x963...c301 to 0x963...c309 on Ethereum and
// 0x982c...01 to 0x982c...07 on Base, 0x963a...01 to 0x963a...08 on
// Arbitrum. A fixture carries
// the token names the load reads for its collateral (`_tokens`, the shape of
// the api's POST /api/reference/erc20 `tokens`), so nothing else is read; its
// `_http_status` stands for the route's: 404 the route not served, any other
// failure the index not answering.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { railLaneCoverage, type RailLaneCoverage } from "../shared/rail-map/coverage";
import { COMPOUND_V3_ETHEREUM_RAIL, type CompoundV3RailSetting } from "./rail-map-family";
import {
  COMPOUND_RAIL_UNSERVED,
  compoundRailAnswer,
  type CompoundRailAnswer,
  type CompoundRailToken,
} from "./rail-map";
import type { CompoundRailRoster } from "./rail-one-map";

/** The map's read: the answer and its collateral tokens' names; on Base,
 *  the lane's coverage where the answer carries it; each Comet's reserves
 *  and their target where they were read (the one map's band lines,
 *  ui-jobs 998). */
export interface CompoundRailRead {
  answer: CompoundRailAnswer;
  tokens: Record<string, CompoundRailToken>;
  coverage?: RailLaneCoverage | null;
  roster?: CompoundRailRoster | null;
}

/** Each fixture's made-up address, by its file's name. */
export const COMPOUND_V3_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x963000000000000000000000000000000000c301": "borrower",
  "0x963000000000000000000000000000000000c302": "supplier",
  "0x963000000000000000000000000000000000c303": "funded",
  "0x963000000000000000000000000000000000c304": "transfers",
  "0x963000000000000000000000000000000000c305": "crossing",
  "0x963000000000000000000000000000000000c306": "too-heavy",
  "0x963000000000000000000000000000000000c307": "error",
  "0x963000000000000000000000000000000000c308": "bad-debt",
  "0x963000000000000000000000000000000000c309": "one-map",
};

/** Each Base fixture's made-up address, by its file's name. */
export const COMPOUND_V3_BASE_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x982c000000000000000000000000000000000001": "borrower",
  "0x982c000000000000000000000000000000000002": "supplier",
  "0x982c000000000000000000000000000000000003": "funded",
  "0x982c000000000000000000000000000000000004": "crossing",
  "0x982c000000000000000000000000000000000005": "transfers",
  "0x982c000000000000000000000000000000000006": "too-heavy",
  "0x982c000000000000000000000000000000000007": "error",
};

/** Each Arbitrum fixture's made-up address, by its file's name. */
export const COMPOUND_V3_ARBITRUM_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x963a000000000000000000000000000000000001": "borrower",
  "0x963a000000000000000000000000000000000002": "supplier",
  "0x963a000000000000000000000000000000000003": "funded",
  "0x963a000000000000000000000000000000000004": "crossing",
  "0x963a000000000000000000000000000000000005": "not-stored",
  "0x963a000000000000000000000000000000000006": "too-heavy",
  "0x963a000000000000000000000000000000000007": "error",
  "0x963a000000000000000000000000000000000008": "unconfirmed",
};

/** Each chain's fixtures: their addresses, folder and the variable that
 *  names a file for any address. */
const FIXTURES: Record<
  CompoundV3RailSetting["chain"],
  { addresses: Record<string, string>; dir: string; env: string }
> = {
  ethereum: {
    addresses: COMPOUND_V3_RAIL_FIXTURE_ADDRESSES,
    dir: "compound-v3-rail-map",
    env: "COMPOUND_V3_RAIL_FIXTURE",
  },
  base: {
    addresses: COMPOUND_V3_BASE_RAIL_FIXTURE_ADDRESSES,
    dir: "compound-v3-base-rail-map",
    env: "COMPOUND_V3_BASE_RAIL_FIXTURE",
  },
  arbitrum: {
    addresses: COMPOUND_V3_ARBITRUM_RAIL_FIXTURE_ADDRESSES,
    dir: "compound-v3-arbitrum-rail-map",
    env: "COMPOUND_V3_ARBITRUM_RAIL_FIXTURE",
  },
};

/** The fixture file an address reads, or null: the file
 *  `COMPOUND_V3_RAIL_FIXTURE` (on Base `COMPOUND_V3_BASE_RAIL_FIXTURE`, on
 *  Arbitrum `COMPOUND_V3_ARBITRUM_RAIL_FIXTURE`) names
 *  (any address), else the made-up address's file; null in production and
 *  for every real address. */
export function compoundV3RailFixturePath(
  address: string,
  env: RailFixtureEnv,
  cwd: string,
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): string | null {
  if (!railFixturesAllowed(env)) return null;
  const f = FIXTURES[setting.chain];
  const named = env[f.env];
  if (named) return named;
  const name = f.addresses[address];
  return name ? path.join(cwd, "scripts/fixtures", f.dir, `${name}.json`) : null;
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

/** A fixture's roster (`_markets`: `{ <market>: { reserves, target } }`,
 *  in base units), so a fixture's map reads no Comet; null where it has
 *  none. */
function fixtureRoster(raw: unknown): CompoundRailRoster | null {
  if (!raw || typeof raw !== "object") return null;
  const out: CompoundRailRoster = {};
  for (const [k, v] of Object.entries(raw as Record<string, { reserves?: unknown; target?: unknown }>))
    if (typeof v?.reserves === "number" && typeof v?.target === "number")
      out[k] = { reserves: v.reserves, target: v.target };
  return out;
}

/** The unserved read: the route answered 404. */
export const COMPOUND_V3_RAIL_UNSERVED: CompoundRailRead = { answer: COMPOUND_RAIL_UNSERVED, tokens: {} };

/** A fixture's JSON as the page's read, on its deployment. */
export function compoundV3FixtureRead(
  json: Record<string, unknown>,
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): CompoundRailRead | null {
  const status = typeof json._http_status === "number" ? json._http_status : 200;
  if (status === 404) return COMPOUND_V3_RAIL_UNSERVED;
  if (status !== 200) return null;
  const answer = compoundRailAnswer(json, setting);
  const coverage = railLaneCoverage(json);
  const roster = fixtureRoster(json._markets);
  return {
    answer,
    tokens: { ...answer.tokens, ...compoundTokensOf(json._tokens) },
    ...(coverage === undefined ? {} : { coverage }),
    ...(roster ? { roster } : {}),
  };
}

/** The fixture's read, or undefined where the file cannot be read (a build
 *  that did not trace it): the caller then goes to the live route. */
export async function tryReadCompoundV3Fixture(
  file: string,
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): Promise<CompoundRailRead | null | undefined> {
  try {
    const { readFile } = await import("node:fs/promises");
    return compoundV3FixtureRead(JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>, setting);
  } catch (err) {
    console.error("compound v3 map fixture unreadable:", err);
    return undefined;
  }
}
