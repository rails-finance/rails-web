// The Ethereum Morpho position page's fixture switch, a dev aid:
// `?fixture=<name>` reads scripts/fixtures/morpho-position-page/<name>.json in
// place of the tail's backend reads and the client's live reads, on a Vercel
// preview and in local dev only (`railFixturesAllowed`); any other deployment,
// or a name not listed, reads the backend. A file holds the position it was
// made for and the answers the page reads: `position` (the row's), `timeline`,
// `chain` (the live market read) and `prices` (the oracle's, by block).

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { MorphoChainPositionResponse } from "../api/fetch-morpho-position";
import type { MorphoPositionSummary } from "../sources/api/morpho-positions";
import type { MorphoTimelineResult } from "../sources/api/morpho-timeline";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` borrows, closed once and opened again, and supplies
 *  too; `supply` only supplies; `repaid` closed its borrowing and still
 *  supplies; `closed` ended in a liquidation with bad
 *  debt. */
export const MORPHO_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "supply", "repaid", "closed"]);

/** The fixture file `name` names, or null. */
export function morphoPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !MORPHO_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/morpho-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface MorphoPageFixture {
  position: MorphoPositionSummary | null;
  events: MorphoTimelineResult["events"];
  cutoffBlock: number | null;
  chain: MorphoChainPositionResponse | null;
  prices: [number, number][];
}

/** The fixture's reads where they were made for this position; null
 *  otherwise, or where the file cannot be read. */
export async function readMorphoPageFixture(file: string, positionId: string): Promise<MorphoPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      positionId?: string;
      position?: MorphoPositionSummary | null;
      timeline?: MorphoTimelineResult;
      chain?: MorphoChainPositionResponse;
      prices?: [number, number][];
    };
    const same = (id: string) => id.toLowerCase().replace(/^0x/, "");
    if (!json.positionId || same(json.positionId) !== same(positionId) || !json.timeline) return null;
    return {
      position: json.position ?? null,
      events: json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      prices: json.prices ?? [],
    };
  } catch (err) {
    console.error("morpho position page fixture unreadable:", err);
    return null;
  }
}
