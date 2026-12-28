// The Lido Lend position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/lido-lend-position-page/<name>.json in place of the
// page's backend reads and the client's head and at-block reads, on a Vercel
// preview and in local dev only (`railFixturesAllowed`); any other deployment,
// or a name not listed, reads the backend. A file holds the answers the page
// reads (`positions`, `timeline`, `head`, `prices` by block) and the position
// they are for. The files are composed, with made-up accounts and figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { LidoLendPositionRow } from "../shared/types/event-shape";
import type { LidoLendHeadResponse } from "./head";
import type { LidoLendFixturePrices } from "./use-at-block";
import type { RawLidoLendTimelineResponse } from "./wire";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` is an open borrower next in the settlement queue with
 *  collateral activating; `closed` was settled in part, then liquidated;
 *  `vault` holds the lender vault's shares and once sent them to itself;
 *  `unpriced` is the sample opened 20 days sooner, with no oracle price there;
 *  `repaid` is `closed` repaid and withdrawn in place of its settlement and liquidation. */
export const LIDO_LEND_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "closed",
  "vault",
  "unpriced",
  "repaid",
]);

/** The fixture file `name` names, or null. */
export function lidoLendPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !LIDO_LEND_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/lido-lend-position-page", `${name}.json`);
}

/** A page fixture's answers. */
export interface LidoLendPageFixture {
  positions: LidoLendPositionRow[];
  timeline: RawLidoLendTimelineResponse;
  head: LidoLendHeadResponse | null;
  prices: LidoLendFixturePrices;
}

/** The fixture's answers where they were made for this position; null
 *  otherwise, or where the file cannot be read. */
export async function readLidoLendPageFixture(file: string, positionId: string): Promise<LidoLendPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as Partial<LidoLendPageFixture> & { positionId?: string };
    if (json.positionId?.toLowerCase() !== positionId.toLowerCase() || !json.timeline) return null;
    return {
      positions: json.positions ?? [],
      timeline: json.timeline,
      head: json.head ?? null,
      prices: json.prices ?? {},
    };
  } catch (err) {
    console.error("Lido Lend position page fixture unreadable:", err);
    return null;
  }
}
