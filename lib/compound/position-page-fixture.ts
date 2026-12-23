// The Compound V3 position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/compound-v3-position-page/<name>.json in place of the
// tail's backend reads and the client's live Comet and price reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// answers the page reads (`position`, `timeline`, `chain`, `prices`) and the
// market and account they are for. The files are composed, with made-up
// addresses and figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { CompoundFixturePrices } from "../../hooks/useCompoundFlows";
import type { CompoundPositionSummary } from "../sources/api/compound-positions";
import type { CompoundTimelineResult } from "../sources/api/compound-timeline";
import type { CompoundMarketChainResponse } from "../api/fetch-compound-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` borrows against three collaterals after a life that
 *  ended in a liquidation; `closed` ended in one. */
export const COMPOUND_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "closed"]);

/** The fixture file `name` names, or null. */
export function compoundPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !COMPOUND_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/compound-v3-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface CompoundPageFixture {
  position: CompoundPositionSummary | null;
  events: CompoundTimelineResult["events"];
  cutoffBlock: number | null;
  chain: CompoundMarketChainResponse | null;
  prices: CompoundFixturePrices;
}

/** The fixture's reads where they were made for this account in this market;
 *  null otherwise, or where the file cannot be read. */
export async function readCompoundPageFixture(
  file: string,
  market: string,
  wallet: string,
): Promise<CompoundPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet?: string;
      market?: string;
      position?: CompoundPositionSummary | null;
      timeline?: CompoundTimelineResult;
      chain?: CompoundMarketChainResponse | null;
      prices?: CompoundFixturePrices;
    };
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || json.market !== market.toLowerCase() || !json.timeline)
      return null;
    return {
      position: json.position ?? null,
      events: json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      prices: json.prices ?? { atBlock: [], daily: {} },
    };
  } catch (err) {
    console.error("compound-v3 position page fixture unreadable:", err);
    return null;
  }
}
