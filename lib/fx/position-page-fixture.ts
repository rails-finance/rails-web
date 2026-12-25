// The f(x) position page's fixture switch, a dev aid: `?fixture=<name>` reads
// scripts/fixtures/fx-position-page/<name>.json in place of the tail's backend
// read and the page's client reads, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the backend. A file holds the position it was recorded for, the timeline
// route's answer and what each chain read answers.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { buildFxTimeline, type FxTimelineResult, type RawFxTimelineResponse } from "../sources/api/fx-timeline";
import type { FxFixtureReads } from "./fixture-reads";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): an open position funded again after a liquidation, with
 *  rebalances and redemptions; one open since its first deposit; one whose last
 *  loan a liquidation ended; one a pool-wide liquidation emptied; and
 *  `unpriced`, the open one with no oracle price at one event, nor within 7
 *  days of it. */
export const FX_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "open",
  "liquidated",
  "pool-liquidation",
  "unpriced",
]);

/** The fixture file `name` names, or null. */
export function fxFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !FX_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/fx-position-page", `${name}.json`);
}

/** A page fixture's reads: the tail's, and the client's. */
export interface FxPageFixture {
  position: FxTimelineResult["position"];
  events: FxTimelineResult["events"];
  reads: FxFixtureReads;
}

/** The fixture's reads where the file was recorded for this position; null
 *  otherwise, or where the file cannot be read. */
export async function readFxFixture(file: string, slug: string): Promise<FxPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      slug?: string;
      timeline?: RawFxTimelineResponse;
      reads?: FxFixtureReads;
    };
    if (json.slug !== slug || !json.timeline || !json.reads) return null;
    const { position, events } = buildFxTimeline(json.timeline);
    return { position, events, reads: json.reads };
  } catch (err) {
    console.error("f(x) position page fixture unreadable:", err);
    return null;
  }
}
