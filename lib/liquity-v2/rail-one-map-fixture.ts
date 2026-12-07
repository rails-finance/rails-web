// The one map mock's fixture switch (ui-jobs 997): `?one=1&fixture=<name>`
// on the Liquity V2 map page reads scripts/fixtures/liquity-v2-rail-map/<name>.json
// in place of the route, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the route. The fixture's `_mock_parties` are the third parties the answer
// does not serve yet, which the one map draws dotted.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { liquityRailAnswer, type LiquityRailAnswer } from "./rail-map";
import type { LiquityMockParty } from "./rail-one-map";

const NAMES = new Set(["sample", "rate-now", "one-map"]);

/** The fixture file `name` names, or null. */
export function liquityOneFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/liquity-v2-rail-map", `${name}.json`);
}

/** The fixture's answer and its unserved parties; null where the file
 *  cannot be read (a build that did not trace it). */
export async function readLiquityOneFixture(
  file: string,
): Promise<{ answer: LiquityRailAnswer; mock: LiquityMockParty[] } | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as { _mock_parties?: unknown };
    const mock = Array.isArray(json._mock_parties)
      ? json._mock_parties
          .map((x) => x as Partial<LiquityMockParty>)
          .filter((x): x is LiquityMockParty => typeof x.branch === "string" && typeof x.role === "string")
      : [];
    return { answer: liquityRailAnswer(json), mock };
  } catch (err) {
    console.error("liquity one map fixture unreadable:", err);
    return null;
  }
}
