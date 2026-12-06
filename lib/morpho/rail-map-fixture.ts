// The Morpho map's fixtures (ui-jobs 963): made-up answers built to the
// rail answer's contract (scripts/fixtures/morpho-rail-map/), read in place
// of the route on a preview and in local dev, and never in production. The
// runtime gate (`railFixturesAllowed`, lib/shared/rail-map/fixture.ts)
// keeps production off the fixtures: the page and the loader import this
// module in every build, and in production the gate returns no path. The build's exclude of the fixture files
// (next.config.ts) applies only when VERCEL_ENV is "production" at build time
// and is a size measure.
//
// The fixture addresses are 0x963...0001 to 0x963...0007. A fixture's
// `_http_status` stands for the route's: 404 the route not served, any other
// failure the index not answering.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import {
  MORPHO_RAIL_UNSERVED,
  morphoRailAnswer,
  type MorphoRailAnswer,
  type MorphoRailAnswerJson,
} from "./rail-map-answer";

/** Each fixture's made-up address, by its file's name. */
export const MORPHO_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x9630000000000000000000000000000000000001": "borrower",
  "0x9630000000000000000000000000000000000002": "supplier",
  "0x9630000000000000000000000000000000000003": "vault",
  "0x9630000000000000000000000000000000000004": "too-heavy",
  "0x9630000000000000000000000000000000000005": "error",
  "0x9630000000000000000000000000000000000006": "slots",
  "0x9630000000000000000000000000000000000007": "liquidator",
};

type Env = RailFixtureEnv;

/** The fixture file an address reads, or null: the file `MORPHO_RAIL_FIXTURE`
 *  names (any address), else the made-up address's own; null in production
 *  and for every real address. */
export function morphoRailFixturePath(address: string, env: Env, cwd: string): string | null {
  if (!railFixturesAllowed(env)) return null;
  if (env.MORPHO_RAIL_FIXTURE) return env.MORPHO_RAIL_FIXTURE;
  const name = MORPHO_RAIL_FIXTURE_ADDRESSES[address];
  return name ? path.join(cwd, "scripts/fixtures/morpho-rail-map", `${name}.json`) : null;
}

export async function readMorphoFixture(file: string): Promise<MorphoRailAnswer | null> {
  const { readFile } = await import("node:fs/promises");
  const json = JSON.parse(await readFile(file, "utf8")) as MorphoRailAnswerJson & { _http_status?: number };
  const status = typeof json._http_status === "number" ? json._http_status : 200;
  if (status === 404) return MORPHO_RAIL_UNSERVED;
  return status === 200 ? morphoRailAnswer(json) : null;
}

/** The fixture's answer, or undefined where the file cannot be read (a build
 *  that did not trace it): the caller then goes to the live route. */
export async function tryReadMorphoFixture(file: string): Promise<MorphoRailAnswer | null | undefined> {
  try {
    return await readMorphoFixture(file);
  } catch (err) {
    console.error("morpho map fixture unreadable:", err);
    return undefined;
  }
}
