// The Alchemix V2 position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/alchemix-v2-position-page/<name>.json in place of the
// page's backend read, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the backend. `position` is an account as the api answered for it; `sample` is
// made up.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { BaseActivityEvent } from "../shared/types/event-shape";
import type { AlchemixV2PositionData } from "../../types/api/alchemix";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const ALCHEMIX_V2_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["position", "sample"]);

/** The fixture file `name` names, or null. */
export function alchemixV2PageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !ALCHEMIX_V2_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/alchemix-v2-position-page", `${name}.json`);
}

/** The fixture's account where the file is for it; null otherwise, or where
 *  the file cannot be read. */
export async function readAlchemixV2PageFixture(
  file: string,
  lineKey: string,
  account: string,
): Promise<AlchemixV2PositionData<BaseActivityEvent> | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as { position: AlchemixV2PositionData<BaseActivityEvent> };
    const { position } = json;
    return position.lineKey === lineKey && position.account.toLowerCase() === account.toLowerCase() ? position : null;
  } catch (err) {
    console.error("alchemix v2 position page fixture unreadable:", err);
    return null;
  }
}
