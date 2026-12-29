// The Ethereum Moonwell position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/moonwell-position-page/<name>.json in place of the
// tail's backend reads and the client's live account and price reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// answers the page reads (`position`, `timeline`, `chain`, `prices`) and the
// account they are for. The files are composed, with made-up addresses and
// figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { MoonwellFixturePrices } from "../../hooks/useMoonwellFlows";
import type { MoonwellPositionSummary } from "../sources/api/moonwell-positions";
import type { MoonwellTimelineResult } from "../sources/api/moonwell-timeline";
import type { MoonwellChainResponse } from "../api/fetch-moonwell-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` supplies two assets and owes two; `shortfall` can be
 *  liquidated; `closed` ended in a liquidation, on its only life; `reopened`
 *  was liquidated in its last of several; `unpriced` closed in a market the
 *  oracle gives no price; `no-price` is `sample` with one debt in a market the
 *  oracle gives no price. */
export const MOONWELL_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "shortfall",
  "closed",
  "reopened",
  "unpriced",
  "no-price",
]);

/** The fixture file `name` names, or null. */
export function moonwellPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !MOONWELL_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/moonwell-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface MoonwellPageFixture {
  position: MoonwellPositionSummary | null;
  events: MoonwellTimelineResult["events"];
  cutoffBlock: number | null;
  chain: MoonwellChainResponse | null;
  prices: MoonwellFixturePrices;
}

/** The fixture's reads where they were made for this account;
 *  null otherwise, or where the file cannot be read. */
export async function readMoonwellPageFixture(file: string, wallet: string): Promise<MoonwellPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet?: string;
      position?: MoonwellPositionSummary | null;
      timeline?: MoonwellTimelineResult;
      chain?: MoonwellChainResponse | null;
      prices?: MoonwellFixturePrices;
    };
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || !json.timeline) return null;
    return {
      position: json.position ?? null,
      events: json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      prices: json.prices ?? { daily: {} },
    };
  } catch (err) {
    console.error("moonwell position page fixture unreadable:", err);
    return null;
  }
}
