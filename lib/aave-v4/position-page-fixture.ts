// The Aave V4 position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/aave-v4-position-page/<name>.json in place of the
// tail's backend reads and the client's oracle and flows reads, on a Vercel
// preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// answers the page reads (`positions`, `timeline`, `chain`, `oracle`,
// `flows`) and the wallet and spoke they are for. The files are composed,
// with made-up addresses and figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { FetchAaveV4PositionsResult, FetchAaveV4TimelineResult } from "../api/fetch-aave-v4";
import type { AaveV4SpokePositionChainResponse } from "../api/fetch-aave-v4-spoke-position";
import type { FlowSeries } from "../api/fetch-aave-v3-flow-series";
import { aaveV4WithoutOthersLists } from "./other-owner";
import type { OracleRead } from "./use-oracle-prices";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` owes two assets, with a supply that is not
 *  collateral, a liquidation, a swap and a borrow a position manager sent;
 *  `past-line` has a health factor under 1; `closed` was repaid and
 *  withdrawn; `windowed` serves the newest 14 of 60 events; `acting` holds
 *  no position and sent two transactions for another account; `two-hubs`
 *  supplies one token to two hubs and owes another from two; `one-hub-repaid`
 *  is that position with one hub repaid and withdrawn from; `uncounted` is
 *  `closed` where the api left out events it could not count. */
export const AAVE_V4_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "past-line",
  "closed",
  "windowed",
  "acting",
  "two-hubs",
  "one-hub-repaid",
  "uncounted",
]);

/** The fixture file `name` names, or null. */
export function aaveV4PageFixturePath(
  name: string | string[] | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  const one = Array.isArray(name) ? name[0] : name;
  if (!one || !AAVE_V4_PAGE_FIXTURE_NAMES.has(one) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/aave-v4-position-page", `${one}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export async function readAaveV4PageFixture(file: string, wallet: string, spokeName: string) {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet?: string;
      spoke?: string;
      positions?: FetchAaveV4PositionsResult;
      timeline?: FetchAaveV4TimelineResult;
      chain?: AaveV4SpokePositionChainResponse | null;
      oracle?: OracleRead;
      flows?: FlowSeries | null;
    };
    const t = json.timeline;
    // Made for another wallet or spoke.
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || json.spoke !== spokeName || !t || !json.oracle)
      return null;
    return {
      spokePositions: json.positions?.positions ?? [],
      events: aaveV4WithoutOthersLists(t.events, wallet),
      chain: json.chain ?? null,
      positionsFailed: false,
      spokeTotalEvents: t.eventsBySpoke?.[spokeName] ?? null,
      leftOutUnknown: t.leftOut === null,
      servedStatus: t.statusBySpoke?.[spokeName] ?? null,
      oracle: json.oracle,
      series: json.flows ?? undefined,
    };
  } catch (err) {
    console.error("aave v4 position page fixture unreadable:", err);
    return null;
  }
}
