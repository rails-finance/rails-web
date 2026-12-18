// The Liquity V2 map's fixture switch, a dev aid (ui-jobs 997): `?fixture=<name>`
// on the map page reads scripts/fixtures/liquity-v2-rail-map/<name>.json
// in place of the route, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the route. The fixture's `_unserved_parties` are the third parties the answer
// does not serve yet, which the one map draws dotted.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { liquityRailAnswer, type LiquityRailAnswer } from "./rail-map";
import type { LiquityUnservedParty } from "./rail-one-map";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const LIQUITY_ONE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "rate-now",
  "one-map",
  "trove-page",
  "trove-page-2",
]);

/** The fixture file `name` names, or null. */
export function liquityOneFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !LIQUITY_ONE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/liquity-v2-rail-map", `${name}.json`);
}

/** The fixture's answer, its unserved parties and the address it is made
 *  for; null where the file cannot be read (a build that did not trace it). */
export async function readLiquityOneFixture(
  file: string,
): Promise<{ answer: LiquityRailAnswer; unserved: LiquityUnservedParty[]; address: string | null } | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as { _unserved_parties?: unknown; address?: unknown };
    const unserved = Array.isArray(json._unserved_parties)
      ? json._unserved_parties
          .map((x) => x as Partial<LiquityUnservedParty>)
          .filter((x): x is LiquityUnservedParty => typeof x.branch === "string" && typeof x.role === "string")
      : [];
    const address = typeof json.address === "string" ? json.address.toLowerCase() : null;
    return { answer: liquityRailAnswer(json), unserved, address };
  } catch (err) {
    console.error("liquity one map fixture unreadable:", err);
    return null;
  }
}
