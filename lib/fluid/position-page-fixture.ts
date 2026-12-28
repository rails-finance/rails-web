// The Fluid position page's fixture switch, a dev aid: `?fixture=<name>` reads
// scripts/fixtures/fluid-position-page/<name>.json in place of the tail's
// backend reads and the client's live, daily price and threshold reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// position it was recorded for and the answers the page reads (`position`,
// `events`, `chain`, `reads`), and `composed` names the parts that were not
// recorded.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { FluidFixtureReads } from "../../hooks/useFluidFlows";
import type { FluidPositionSummary } from "../sources/api/fluid-positions";
import type { FluidPositionChainResponse } from "../api/fetch-fluid-position";
import type { FluidTimelineResponse } from "../api/fetch-fluid-timeline";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` is open after four liquidations; `reopened` was
 *  repaid, funded again and absorbed; `past` is the sample at a price that
 *  puts it past its threshold; `supply-only` never borrowed;
 *  `first-borrow` is that position with a borrow after it; `shares` owed DEX
 *  pool shares, was liquidated 119 times and then absorbed; `unpriced`
 *  is the sample with two events' prices taken out; `no-price` is the
 *  sample where the vault's oracle gives no price; `repaid` is `first-borrow`
 *  repaid and withdrawn, with no liquidation. */
export const FLUID_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "past",
  "reopened",
  "supply-only",
  "first-borrow",
  "shares",
  "unpriced",
  "no-price",
  "repaid",
]);

/** The fixture file `name` names, or null. */
export function fluidPageFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !FLUID_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/fluid-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface FluidPageFixture {
  position: FluidPositionSummary;
  events: NonNullable<FluidTimelineResponse["events"]>;
  cutoffBlock: null;
  chain: FluidPositionChainResponse | null;
  reads: FluidFixtureReads;
}

/** The fixture's reads where they were made for this position; null
 *  otherwise, or where the file cannot be read. */
export async function readFluidPageFixture(file: string, nftId: string): Promise<FluidPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as { nft?: string } & Partial<FluidPageFixture>;
    if (json.nft !== nftId || !json.position || !json.events) return null;
    return {
      position: json.position,
      events: json.events,
      cutoffBlock: null,
      chain: json.chain ?? null,
      reads: json.reads ?? { daily: null, thresholds: null },
    };
  } catch (err) {
    console.error("fluid position page fixture unreadable:", err);
    return null;
  }
}
