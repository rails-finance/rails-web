// The LlamaLend position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/llamalend-position-page/<name>.json in place of the
// tail's backend reads and the client's live, per-block and config-log reads,
// on a Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// answers the page reads (`position`, `timeline`, `chain`, `reads`) and the
// market and borrower they are for. The files are composed, with made-up
// addresses and figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { LlamalendFixtureReads } from "../../hooks/useLlamalendFlows";
import type { LlamalendPositionSummary } from "../sources/api/llamalend-positions";
import type { LlamalendTimelineResult } from "../sources/api/llamalend-timeline";
import type { LlamalendChainResponse } from "../api/fetch-llamalend-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` is inside its bands on a second loan, the first
 *  ended by a liquidation; `closed` was repaid; `unpriced` is the sample with
 *  no oracle price at one event, nor within 7 days of it; `loan-not-listed` is
 *  the sample where the index states no debt and the Controller has the loan. */
export const LLAMALEND_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "closed",
  "unpriced",
  "loan-not-listed",
]);

/** The fixture file `name` names, or null. */
export function llamalendPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !LLAMALEND_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/llamalend-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface LlamalendPageFixture {
  position: LlamalendPositionSummary | null;
  events: LlamalendTimelineResult["events"];
  cutoffBlock: number | null;
  chain: LlamalendChainResponse | null;
  reads: LlamalendFixtureReads;
}

/** The fixture's reads where they were made for this borrower in this market;
 *  null otherwise, or where the file cannot be read. */
export async function readLlamalendPageFixture(
  file: string,
  controller: string,
  user: string,
): Promise<LlamalendPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      controller?: string;
      user?: string;
      position?: LlamalendPositionSummary | null;
      timeline?: LlamalendTimelineResult;
      chain?: LlamalendChainResponse | null;
      reads?: LlamalendFixtureReads;
    };
    if (
      json.controller?.toLowerCase() !== controller.toLowerCase() ||
      json.user?.toLowerCase() !== user.toLowerCase() ||
      !json.timeline
    )
      return null;
    return {
      position: json.position ?? null,
      events: json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      reads: json.reads ?? { states: {}, configLog: null },
    };
  } catch (err) {
    console.error("llamalend position page fixture unreadable:", err);
    return null;
  }
}
