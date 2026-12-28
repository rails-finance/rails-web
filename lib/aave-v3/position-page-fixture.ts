// The Aave V3 position page's fixture switch, a dev aid:
// `?fixture=<name>` reads scripts/fixtures/aave-v3-position-page/<name>.json
// in place of the tail's backend reads and the client's live Pool read, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the raw
// answers the page reads (`positions`, `timeline`, `chain`, `flows`) and the account
// and market they were read for.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { AaveV3PositionRow } from "../api/fetch-aave-v3-positions";
import type { AaveV3GroupedTimelineResponse, AaveV3TimelineResponse } from "../api/fetch-aave-v3-timeline";
import type { AaveFixtureReads } from "./fixture-reads";
import { fixtureStates } from "./fixture-states";
import type { AaveV3PositionState } from "./position-state";
import type { AaveV3FlowSeries } from "../api/fetch-aave-v3-flow-series";
import type { AaveV3PositionChainResponse } from "../api/fetch-aave-v3-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each):
 *  `emptied` is the sample where the Pool finds neither side, `debt-not-listed`
 *  one whose events show no debt and whose Pool read finds one, `no-debt`
 *  one where both show none; `notes-groups` has market notes, two groups and a
 *  day of several events; `long-groups` is that account with more groups, some
 *  one after another and one as its oldest row; `price-moves` is the sample with only the assets its
 *  events moved, each priced at its event, and with its interest. */
export const AAVE_V3_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "closed",
  "reopened-open",
  "reopened-closed",
  "liquidated-last",
  "emptied",
  "debt-not-listed",
  "no-debt",
  "notes-groups",
  "long-groups",
  "price-moves",
]);

/** The rail-map fixture beside each page fixture: its account's answer
 *  (scripts/fixtures/aave-v3-rail-map/<name>.json). */
const MAP_FIXTURES: Record<string, string> = { sample: "position-page" };

/** The map fixture the page fixture `name` pairs with, or null. */
export function aaveV3PageMapFixture(name: string | null | undefined): string | null {
  return name ? (MAP_FIXTURES[name] ?? null) : null;
}

/** Whether the first view draws the account's map strip: always on a live
 *  page; on a fixture page only where its fixture pairs with a map fixture,
 *  so a fixture page never reads the rail live. */
export function aaveV3FirstMapDrawn(name: string | null | undefined, fixture: boolean): boolean {
  return !fixture || aaveV3PageMapFixture(name) != null;
}

/** The fixture file `name` names, or null. */
export function aaveV3PageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !AAVE_V3_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/aave-v3-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the live Pool read. */
export interface AaveV3PageFixture {
  position: AaveV3PositionRow | null;
  events: AaveV3TimelineResponse["events"];
  cutoffBlock: number | null;
  laneInterest: AaveV3TimelineResponse["laneInterest"];
  chain: AaveV3PositionChainResponse | null;
  /** The day rows the strip and charts read; null where the file holds none. */
  flows: AaveV3FlowSeries | null;
  /** The timeline as rows, where the file groups it. */
  grouped: AaveV3GroupedTimelineResponse | null;
  /** What its client reads take, where the file holds them. */
  reads: AaveFixtureReads | null;
  /** Its events' position states, where the file names those that fail. */
  positionStates?: Record<string, AaveV3PositionState>;
}

/** The fixture's reads where they were made for this account and market;
 *  null otherwise, or where the file cannot be read. */
export async function readAaveV3PageFixture(
  file: string,
  wallet: string,
  market: string,
): Promise<AaveV3PageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet?: string;
      market?: string;
      positions?: { rows?: AaveV3PositionRow[] };
      timeline?: AaveV3TimelineResponse | AaveV3GroupedTimelineResponse;
      chain?: AaveV3PositionChainResponse;
      flows?: AaveV3FlowSeries;
      statesUnread?: string[];
    } & Partial<AaveFixtureReads>;
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || json.market !== market || !json.timeline) return null;
    return {
      position: json.positions?.rows?.[0] ?? null,
      events: json.timeline.events ?? [],
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      laneInterest: json.timeline.laneInterest ?? null,
      chain: json.chain ?? null,
      flows: json.flows ?? null,
      grouped: "grouped" in json.timeline ? json.timeline : null,
      reads: json.members && json.rates ? { members: json.members, rates: json.rates } : null,
      ...(json.statesUnread && json.chain && json.flows
        ? {
            positionStates: fixtureStates(
              [...json.timeline.events, ...Object.values(json.members ?? {}).flat()],
              json.chain,
              json.flows,
              json.statesUnread,
            ),
          }
        : {}),
    };
  } catch (err) {
    console.error("aave v3 position page fixture unreadable:", err);
    return null;
  }
}
