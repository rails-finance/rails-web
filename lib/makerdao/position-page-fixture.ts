// The Maker vault page's fixture switch, a dev aid:
// `?fixture=<name>` reads scripts/fixtures/makerdao-position-page/<name>.json
// in place of the tail's backend and Vat reads and the page's client reads, on
// a Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the vault
// it was composed for and what each read answers.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { MakerTimelineResult } from "../sources/api/makerdao-timeline";
import type { MakerVaultSummary } from "../sources/api/makerdao-vaults";
import type { MakerVaultState } from "../sources/chain/makerdao-position";
import type { MakerFixtureReads } from "./fixture-reads";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each):
 *  an open vault that was liquidated and used again, a LockStake urn under its
 *  minimum with its auctions off, and vaults a liquidation ended: its returned
 *  collateral taken out, that collateral waiting, used again and then closed by
 *  its owner, and liquidated twice; the first with days of its
 *  collateral prices taken out. */
export const MAKER_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "lockstake",
  "liquidated",
  "waiting",
  "reopened",
  "seized-twice",
  "unpriced",
]);

/** The fixture file `name` names, or null. */
export function makerFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !MAKER_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/makerdao-position-page", `${name}.json`);
}

/** A page fixture's reads: the tail's, and the client's. */
export interface MakerPageFixture {
  summary: MakerVaultSummary | null;
  chain: MakerVaultState | null;
  events: MakerTimelineResult["events"];
  reads: MakerFixtureReads;
}

/** The fixture's reads where the file was composed for this vault; null
 *  otherwise, or where the file cannot be read. */
export async function readMakerFixture(file: string, vault: string): Promise<MakerPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      vault?: string;
      summary?: MakerVaultSummary;
      chain?: MakerVaultState;
      timeline?: MakerTimelineResult;
      reads?: MakerFixtureReads;
    };
    if (json.vault?.toLowerCase() !== vault.toLowerCase() || !json.timeline) return null;
    return {
      summary: json.summary ?? null,
      chain: json.chain ?? null,
      events: json.timeline.events,
      reads: json.reads ?? {},
    };
  } catch (err) {
    console.error("makerdao position page fixture unreadable:", err);
    return null;
  }
}
