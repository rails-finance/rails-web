// The Aave V3 map's fixture switch, a dev aid (ui-jobs 998): `?fixture=<name>`
// on the map page reads scripts/fixtures/aave-v3-rail-map/<name>.json in
// place of the route, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the route. A fixture carries its tokens (`_tokens`) and its roster
// (`_markets`), so nothing calls a chain.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { aaveRailAnswer } from "./rail-map";
import type { AaveRailRead } from "./rail-map-load";
import type { AaveRailRoster } from "./rail-map-layout";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each);
 *  `position-page` is the position page fixture's account (ui-jobs 1033). */
export const AAVE_V3_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "too-heavy", "position-page"]);

/** The fixture file `name` names, or null. */
export function aaveV3FixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !AAVE_V3_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/aave-v3-rail-map", `${name}.json`);
}

/** The read a page takes where `?fixture=` may name a file: the fixture's
 *  where `file` is set (null where it cannot be read), the roster its
 *  `_markets`, and `live` never called; `live` otherwise. A fixture page
 *  makes no chain read and no rail read. */
export async function readAaveV3FixtureOr<T>(
  file: string | null,
  live: () => Promise<T | null>,
): Promise<AaveRailRead | T | null> {
  return file ? readAaveV3Fixture(file) : live();
}

/** The fixture's read; null where the file cannot be read (a build that
 *  did not trace it). */
export async function readAaveV3Fixture(file: string): Promise<AaveRailRead | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
    return {
      answer: aaveRailAnswer(json),
      tokens: (json._tokens ?? {}) as AaveRailRead["tokens"],
      roster: (json._markets as AaveRailRoster | undefined) ?? null,
    };
  } catch (err) {
    console.error("aave v3 map fixture unreadable:", err);
    return null;
  }
}
