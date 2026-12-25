// The Compound V2 position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/compound-v2-position-page/<name>.json in place of the
// tail's backend reads and the client's live account and price reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// answers the page reads (`position`, `timeline`, `chain`, `prices`) and the
// account they are for. The files are composed, with made-up addresses and
// figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { CompoundV2FixturePrices } from "../../hooks/useCompoundV2Flows";
import type { CompoundV2PositionSummary } from "../sources/api/compound-v2-positions";
import type { CompoundV2TimelineResult } from "../sources/api/compound-v2-timeline";
import type { CompoundV2ChainResponse } from "../api/fetch-compound-v2-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` borrows across several markets, one asset on both
 *  sides, after a liquidation and a repayment another account sent; `closed`
 *  ended in a liquidation; `owes-only` lost its whole supply to one and still
 *  owes, and `owes-only-unread` is that account where the live read failed. */
export const COMPOUND_V2_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "closed",
  "owes-only",
  "owes-only-unread",
]);

/** The fixture file `name` names, or null. */
export function compoundV2PageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !COMPOUND_V2_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/compound-v2-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface CompoundV2PageFixture {
  position: CompoundV2PositionSummary | null;
  events: CompoundV2TimelineResult["events"];
  cutoffBlock: number | null;
  chain: CompoundV2ChainResponse | null;
  prices: CompoundV2FixturePrices;
}

/** The fixture's reads where they were made for this account;
 *  null otherwise, or where the file cannot be read. */
export async function readCompoundV2PageFixture(file: string, wallet: string): Promise<CompoundV2PageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet?: string;
      position?: CompoundV2PositionSummary | null;
      timeline?: CompoundV2TimelineResult;
      chain?: CompoundV2ChainResponse | null;
      prices?: CompoundV2FixturePrices;
    };
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || !json.timeline) return null;
    return {
      position: json.position ?? null,
      events: json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      prices: json.prices ?? { atBlock: {}, daily: {} },
    };
  } catch (err) {
    console.error("compound-v2 position page fixture unreadable:", err);
    return null;
  }
}
