// The Transmuter position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/transmuter-position-page/<name>.json in place of the
// page's backend read and the claim's chain read, on a Vercel preview and in
// local dev only (`railFixturesAllowed`); any other deployment, or a name not
// listed, reads both. `position` is a claimed position as the api and the vault
// answered for it; `sample` is made up, and still vesting.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { TransmuterClaimValue } from "../sources/chain/alchemix-claim-value";
import type { BaseActivityEvent } from "../shared/types/event-shape";
import type { AlchemixTransmuterPositionData } from "../../types/api/alchemix";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const TRANSMUTER_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["position", "sample"]);

/** The fixture file `name` names, or null. */
export function transmuterPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !TRANSMUTER_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/transmuter-position-page", `${name}.json`);
}

export interface TransmuterPageFixture {
  /** When its reads were made, unix seconds: the page's clock. */
  readAt: number;
  position: AlchemixTransmuterPositionData<BaseActivityEvent>;
  claimValue: TransmuterClaimValue | null;
}

/** The fixture's reads where the file is for this position; null otherwise, or
 *  where the file cannot be read. */
export async function readTransmuterPageFixture(
  file: string,
  lineKey: string,
  nftId: string,
): Promise<TransmuterPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const { readAt, position, claimValue } = JSON.parse(await readFile(file, "utf8")) as TransmuterPageFixture;
    return position.lineKey === lineKey && position.nftId === nftId ? { readAt, position, claimValue } : null;
  } catch (err) {
    console.error("transmuter position page fixture unreadable:", err);
    return null;
  }
}
