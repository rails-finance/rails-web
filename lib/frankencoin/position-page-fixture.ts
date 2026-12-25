// The Frankencoin position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/frankencoin-position-page/<name>.json in place of the
// tail's backend reads and the client's live and receipt reads, on a Vercel
// preview and in local dev only (`railFixturesAllowed`); any other deployment,
// or a name not listed, reads the backend. A file holds the answers the page
// reads (`position`, `timeline`, `chain`, `reads`) and the contract they are
// for. The files are composed, with made-up addresses and figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { FrankencoinChainResponse } from "../api/fetch-frankencoin-position";
import type { FrankencoinPositionSummary } from "../sources/api/frankencoin-positions";
import type { FrankencoinTimelineResult } from "../sources/api/frankencoin-timeline";
import type { FrankencoinEventRead } from "../sources/chain/frankencoin-event";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` is an open clone with a challenge running and two
 *  behind it; `expired` is past its expiry with its collateral on sale;
 *  `closed` was emptied by a challenge sale; `minted-again` was repaid in
 *  full and minted against again. */
export const FRANKENCOIN_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "expired",
  "closed",
  "minted-again",
]);

/** The fixture file `name` names, or null. */
export function frankencoinPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !FRANKENCOIN_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/frankencoin-position-page", `${name}.json`);
}

/** The receipt reads by event id. */
export type FrankencoinFixtureReads = Record<string, FrankencoinEventRead>;

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface FrankencoinPageFixture {
  position: FrankencoinPositionSummary | null;
  events: FrankencoinTimelineResult["events"];
  cutoffBlock: number | null;
  chain: FrankencoinChainResponse | null;
  reads: FrankencoinFixtureReads;
}

/** The fixture's reads where they were made for this contract; null
 *  otherwise, or where the file cannot be read. */
export async function readFrankencoinPageFixture(
  file: string,
  position: string,
): Promise<FrankencoinPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      contract?: string;
      position?: FrankencoinPositionSummary | null;
      timeline?: FrankencoinTimelineResult;
      chain?: FrankencoinChainResponse | null;
      reads?: FrankencoinFixtureReads;
    };
    if (json.contract?.toLowerCase() !== position.toLowerCase() || !json.timeline) return null;
    return {
      position: json.position ?? null,
      events: json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      reads: json.reads ?? {},
    };
  } catch (err) {
    console.error("frankencoin position page fixture unreadable:", err);
    return null;
  }
}
