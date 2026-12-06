// The Aave V4 maps' fixtures (ui-jobs 963, 982): made-up answers built to the
// rail answer's contract (scripts/fixtures/aave-v4-rail-map/ on Ethereum,
// scripts/fixtures/aave-v4-base-rail-map/ on Base), read in place
// of the route on a preview and in local dev, and never in production, under
// the rail maps' gate (lib/shared/rail-map/fixture.ts). The build's exclude
// of the fixture files (next.config.ts) applies only when VERCEL_ENV is
// "production" at build time.
//
// The fixture addresses are 0x963...0001 to 0x963...0008 on Ethereum and
// 0x982...0001 to 0x982...0006 on Base. A fixture carries
// the positions list the position page reads (`_positions`), which names its
// reserves, so nothing else is read; its `_http_status` stands for the
// route's: 404 the route not served, any other failure the index not
// answering.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { AAVE_RAIL_UNSERVED } from "../aave-v3/rail-map";
import type { AaveRailRead } from "../aave-v3/rail-map-load";
import {
  aaveV4AnswerMarkets,
  aaveV4RailAnswer,
  aaveV4RailCoverage,
  aaveV4RailTokens,
  type AaveV4NameSources,
  type AaveV4RailCoverage,
} from "./rail-map";
import { AAVE_V4_ETHEREUM_RAIL, type AaveV4RailSetting } from "./rail-map-family";

/** The map's read: the answer, its spokes, its reserves' tokens and names. */
export interface AaveV4RailRead extends Omit<AaveRailRead, "roster"> {
  roster: null;
  markets: string[];
  /** Each reserve's symbol, "Reserve <id>" where nothing names it. */
  symbols: Record<string, string>;
  /** Base's lane coverage, where the answer carries it. */
  coverage?: AaveV4RailCoverage | null;
}

/** Each fixture's made-up address, by its file's name. */
export const AAVE_V4_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x9630000000000000000000000000000000000001": "borrower",
  "0x9630000000000000000000000000000000000002": "supplier",
  "0x9630000000000000000000000000000000000003": "acting",
  "0x9630000000000000000000000000000000000004": "settings",
  "0x9630000000000000000000000000000000000005": "too-heavy",
  "0x9630000000000000000000000000000000000006": "error",
  "0x9630000000000000000000000000000000000007": "twins",
  "0x9630000000000000000000000000000000000008": "own-swap",
};

/** Each Base fixture's made-up address, by its file's name. */
export const AAVE_V4_BASE_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x9820000000000000000000000000000000000001": "borrower",
  "0x9820000000000000000000000000000000000002": "supplier",
  "0x9820000000000000000000000000000000000003": "acting",
  "0x9820000000000000000000000000000000000004": "settings",
  "0x9820000000000000000000000000000000000005": "too-heavy",
  "0x9820000000000000000000000000000000000006": "error",
};

/** Each chain's fixtures: their addresses, folder and the variable that
 *  names a file for any address. */
const FIXTURES: Record<AaveV4RailSetting["chain"], { addresses: Record<string, string>; dir: string; env: string }> = {
  ethereum: { addresses: AAVE_V4_RAIL_FIXTURE_ADDRESSES, dir: "aave-v4-rail-map", env: "AAVE_V4_RAIL_FIXTURE" },
  base: {
    addresses: AAVE_V4_BASE_RAIL_FIXTURE_ADDRESSES,
    dir: "aave-v4-base-rail-map",
    env: "AAVE_V4_BASE_RAIL_FIXTURE",
  },
};

/** The fixture file an address reads, or null: the file
 *  `AAVE_V4_RAIL_FIXTURE` (on Base `AAVE_V4_BASE_RAIL_FIXTURE`) names (any
 *  address), else the made-up address's own; null in production and for
 *  every real address. */
export function aaveV4RailFixturePath(
  address: string,
  env: RailFixtureEnv,
  cwd: string,
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): string | null {
  if (!railFixturesAllowed(env)) return null;
  const f = FIXTURES[setting.chain];
  const named = env[f.env];
  if (named) return named;
  const name = f.addresses[address];
  return name ? path.join(cwd, "scripts/fixtures", f.dir, `${name}.json`) : null;
}

/** The read of an answer's JSON and the sources that name its reserves. */
export function aaveV4ReadOf(
  json: unknown,
  sources: AaveV4NameSources,
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): AaveV4RailRead {
  const markets = aaveV4AnswerMarkets(json, setting);
  const answer = aaveV4RailAnswer(json, setting);
  const coverage = aaveV4RailCoverage(json);
  return {
    answer,
    markets,
    roster: null,
    ...aaveV4RailTokens(answer, markets, sources, setting),
    ...(coverage === undefined ? {} : { coverage }),
  };
}

/** The unserved read: the route answered 404. */
export const AAVE_V4_RAIL_UNSERVED: AaveV4RailRead = {
  answer: AAVE_RAIL_UNSERVED,
  markets: [],
  roster: null,
  tokens: {},
  symbols: {},
};

/** A fixture's JSON as the page's read. */
export function aaveV4FixtureRead(
  json: Record<string, unknown>,
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): AaveV4RailRead | null {
  const status = typeof json._http_status === "number" ? json._http_status : 200;
  if (status === 404) return AAVE_V4_RAIL_UNSERVED;
  if (status !== 200) return null;
  return aaveV4ReadOf(json, { positions: (json._positions ?? []) as AaveV4NameSources["positions"] }, setting);
}

/** The fixture's read, or undefined where the file cannot be read (a build
 *  that did not trace it): the caller then goes to the live route. */
export async function tryReadAaveV4Fixture(
  file: string,
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): Promise<AaveV4RailRead | null | undefined> {
  try {
    const { readFile } = await import("node:fs/promises");
    return aaveV4FixtureRead(JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>, setting);
  } catch (err) {
    console.error("aave v4 map fixture unreadable:", err);
    return undefined;
  }
}
