// The SparkLend position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/spark-position-page/<name>.json in place of the
// tail's backend reads and the client's live Pool read, on a Vercel preview
// and in local dev only (`railFixturesAllowed`); any other deployment, or a
// name not listed, reads the backend. A file holds the answers the page reads
// (`positions`, `timeline`, `chain`, `flows`) and the account they are for.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { SparkPositionSummary } from "../sources/api/spark-positions";
import type { SparkTimelineResult } from "../sources/api/spark-timeline";
import type { FlowSeries } from "../api/fetch-aave-v3-flow-series";
import type { SparkPositionChainResponse } from "../api/fetch-spark-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const SPARK_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "reopened-open",
  "reopened-closed",
  "liquidated-last",
  "left-out",
]);

/** The fixture file `name` names, or null. */
export function sparkPageFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !SPARK_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/spark-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the live Pool read. */
export interface SparkPageFixture {
  position: SparkPositionSummary | null;
  events: SparkTimelineResult["events"];
  cutoffBlock: number | null;
  chain: SparkPositionChainResponse | null;
  /** The day rows the strip and charts read; null where the file holds none. */
  flows: FlowSeries | null;
}

/** The fixture's reads where they were made for this account; null otherwise,
 *  or where the file cannot be read. */
export async function readSparkPageFixture(file: string, wallet: string): Promise<SparkPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet?: string;
      positions?: { data?: SparkPositionSummary[] };
      timeline?: SparkTimelineResult;
      chain?: SparkPositionChainResponse;
      flows?: FlowSeries;
    };
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || !json.timeline) return null;
    return {
      position: json.positions?.data?.[0] ?? null,
      events: json.timeline.events ?? [],
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      flows: json.flows ?? null,
    };
  } catch (err) {
    console.error("spark position page fixture unreadable:", err);
    return null;
  }
}
