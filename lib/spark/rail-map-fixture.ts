// The SparkLend map's fixtures (ui-jobs 963): made-up answers built to the
// rail answer's contract (scripts/fixtures/spark-rail-map/), read in place
// of the route on a preview and in local dev, and never in production, under
// the Morpho map's rule (lib/shared/rail-map/fixture.ts). The build's exclude
// of the fixture files (next.config.ts) applies only when VERCEL_ENV is
// "production" at build time and is a size measure.
//
// The fixture addresses are 0x963...0001 to 0x963...0007. A fixture carries
// its tokens (`_tokens`) and its roster (`_markets`), so nothing calls a
// chain; its `_http_status` stands for the route's: 404 the route not
// served, any other failure the index not answering.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { AAVE_RAIL_UNSERVED } from "../aave-v3/rail-map";
import type { AaveRailRead } from "../aave-v3/rail-map-load";
import type { AaveRailRoster } from "../aave-v3/rail-map-layout";
import { sparkRailAnswer } from "./rail-map";

/** Each fixture's made-up address, by its file's name. */
export const SPARK_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x9630000000000000000000000000000000000001": "borrower",
  "0x9630000000000000000000000000000000000002": "supplier",
  "0x9630000000000000000000000000000000000003": "delegate",
  "0x9630000000000000000000000000000000000004": "settings",
  "0x9630000000000000000000000000000000000005": "too-heavy",
  "0x9630000000000000000000000000000000000006": "error",
  "0x9630000000000000000000000000000000000007": "transfers",
};

/** The fixture file an address reads, or null: the file `SPARK_RAIL_FIXTURE`
 *  names (any address), else the made-up address's own; null in production
 *  and for every real address. */
export function sparkRailFixturePath(address: string, env: RailFixtureEnv, cwd: string): string | null {
  if (!railFixturesAllowed(env)) return null;
  if (env.SPARK_RAIL_FIXTURE) return env.SPARK_RAIL_FIXTURE;
  const name = SPARK_RAIL_FIXTURE_ADDRESSES[address];
  return name ? path.join(cwd, "scripts/fixtures/spark-rail-map", `${name}.json`) : null;
}

/** A fixture's JSON as the page's read: the answer, its tokens and roster. */
export function sparkFixtureRead(json: Record<string, unknown>): AaveRailRead | null {
  const status = typeof json._http_status === "number" ? json._http_status : 200;
  const roster = (json._markets as AaveRailRoster | undefined) ?? null;
  if (status === 404) return { answer: AAVE_RAIL_UNSERVED, tokens: {}, roster };
  if (status !== 200) return null;
  return { answer: sparkRailAnswer(json), tokens: (json._tokens ?? {}) as AaveRailRead["tokens"], roster };
}

/** The fixture's read, or undefined where the file cannot be read (a build
 *  that did not trace it): the caller then goes to the live route. */
export async function tryReadSparkFixture(file: string): Promise<AaveRailRead | null | undefined> {
  try {
    const { readFile } = await import("node:fs/promises");
    return sparkFixtureRead(JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>);
  } catch (err) {
    console.error("spark map fixture unreadable:", err);
    return undefined;
  }
}
