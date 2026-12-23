// The Dolomite position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/dolomite-position-page/<name>.json in place of the
// tail's backend reads and the client's live account and price reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// answers the page reads (`position`, `timeline`, `chain`, `prices`) and the
// account they are for. The files are composed, with made-up addresses and
// figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { DolomiteFixturePrices } from "../../hooks/useDolomiteFlows";
import type { DolomitePositionSummary } from "../sources/api/dolomite-positions";
import type { DolomiteTimelineResult } from "../sources/api/dolomite-timeline";
import type { DolomiteChainResponse } from "../api/fetch-dolomite-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` owes in two markets, one of them a debt a withdrawal
 *  past its supply left, after a trade, a liquidation and a transfer in from
 *  another owner; `closed` ended in a liquidation. */
export const DOLOMITE_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "closed"]);

/** The fixture file `name` names, or null. */
export function dolomitePageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !DOLOMITE_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/dolomite-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface DolomitePageFixture {
  position: DolomitePositionSummary | null;
  events: DolomiteTimelineResult["events"];
  cutoffBlock: number | null;
  chain: DolomiteChainResponse | null;
  prices: DolomiteFixturePrices;
}

/** The fixture's reads where they were made for this account;
 *  null otherwise, or where the file cannot be read. */
export async function readDolomitePageFixture(
  file: string,
  owner: string,
  accountNumber: string,
): Promise<DolomitePageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      owner?: string;
      accountNumber?: string;
      position?: DolomitePositionSummary | null;
      timeline?: DolomiteTimelineResult;
      chain?: DolomiteChainResponse | null;
      prices?: DolomiteFixturePrices;
    };
    if (json.owner?.toLowerCase() !== owner.toLowerCase() || json.accountNumber !== accountNumber || !json.timeline)
      return null;
    return {
      position: json.position ?? null,
      events: json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      prices: json.prices ?? { daily: {} },
    };
  } catch (err) {
    console.error("dolomite position page fixture unreadable:", err);
    return null;
  }
}
