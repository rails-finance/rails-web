// The Alchemix position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/alchemix-position-page/<name>.json in place of the
// tail's backend reads, the current figures and the client's lower bound
// reads, on a Vercel preview and in local dev only (`railFixturesAllowed`);
// any other deployment, or a name not listed, reads the backend. The files
// are composed, with made-up addresses and figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { AlchemixV2History } from "../../hooks/useAlchemistPosition";
import type { AlchemixLineEventWindow, AlchemixLiveState, AlchemixPositionSummary } from "../../types/api/alchemix";
import type { BaseActivityEvent } from "../shared/types/event-shape";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` is open with redemptions; `closed` was closed by its
 *  owner with the collateral; `reopened` is on a second life; `repaid` was
 *  paid off by a burn and a repay, after an account from before V3. */
export const ALCHEMIX_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "closed", "reopened", "repaid"]);

/** The fixture file `name` names, or null. */
export function alchemixPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !ALCHEMIX_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/alchemix-position-page", `${name}.json`);
}

/** A page fixture's reads: the tail's, the current figures, the holder's V2
 *  account and the lower bound at every block. */
export interface AlchemixPageFixture {
  position: AlchemixPositionSummary;
  events: BaseActivityEvent[];
  lineEventWindow: AlchemixLineEventWindow | null;
  live: AlchemixLiveState | null;
  v2History: AlchemixV2History | null;
  bound: number;
}

/** The fixture's reads where they were made for this position; null
 *  otherwise, or where the file cannot be read. */
export async function readAlchemixPageFixture(
  file: string,
  lineKey: string,
  tokenId: string,
): Promise<AlchemixPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as Omit<AlchemixPageFixture, "events" | "lineEventWindow"> & {
      lineKey: string;
      tokenId: string;
      timeline: Pick<AlchemixPageFixture, "events" | "lineEventWindow">;
    };
    if (json.lineKey !== lineKey || json.tokenId !== tokenId) return null;
    const { position, live, v2History, bound, timeline } = json;
    return { position, live, v2History, bound, events: timeline.events, lineEventWindow: timeline.lineEventWindow };
  } catch (err) {
    console.error("alchemix position page fixture unreadable:", err);
    return null;
  }
}
