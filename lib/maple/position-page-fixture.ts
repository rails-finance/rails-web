// The Maple position page's fixture switch, a dev aid: `?fixture=<name>` reads
// scripts/fixtures/maple-position-page/<name>.json in place of the page's
// backend reads, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the backend. A file holds the api's raw answers (`position`, `timeline`) and
// both pools' chain state (`poolState`) for one wallet, shaped here as the page's
// loader shapes them. `position` was read at its `capturedAt`, the page's now.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { loadMaplePositionTail } from "./position-page-data";
import type { MapleGroupedTimelineResult } from "@/lib/api/fetch-maple-timeline";
import { groupedMapleAnswer, type MapleGroupedUpstream } from "@/lib/maple/proxy-reads";
import { buildMaplePositionRows, type RawMapleWalletRow } from "@/lib/sources/api/maple-positions";
import type { MaplePoolState } from "@/lib/sources/chain/maple-pool-state";
import { fromTimelineWire } from "@/lib/shared/timeline-wire";

type MapleTail = Awaited<ReturnType<typeof loadMaplePositionTail>>;

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const MAPLE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["position"]);

/** The fixture file `name` names, or null. */
export function mapleFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !MAPLE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/maple-position-page", `${name}.json`);
}

export interface MapleFixture {
  tail: MapleTail;
  block: { number: number; time: number };
  /** Unix seconds the answers were read at. */
  now: number;
}

/** The fixture's page where it was read for this wallet; null otherwise, or
 *  where the file cannot be read. */
export async function readMapleFixture(file: string, wallet: string): Promise<MapleFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet: string;
      capturedAt: string;
      block: MapleFixture["block"];
      position: RawMapleWalletRow;
      timeline: MapleGroupedUpstream;
      poolState: Record<string, MaplePoolState>;
    };
    if (json.wallet.toLowerCase() !== wallet) return null;
    const { rows, poolState } = await buildMaplePositionRows([json.position], new Map(Object.entries(json.poolState)));
    const grouped = fromTimelineWire(groupedMapleAnswer(json.timeline, wallet)) as MapleGroupedTimelineResult;
    return {
      tail: {
        positions: { data: rows, poolState, pagination: { total: 1, limit: 1, offset: 0 } },
        timeline: grouped,
        events: grouped.events,
        cutoffBlock: null,
        opening: null,
        positionsFailed: false,
        position: rows[0] ?? null,
        poolState,
        grouped,
      } as MapleTail,
      block: json.block,
      now: Math.floor(Date.parse(json.capturedAt) / 1000),
    };
  } catch (err) {
    console.error("maple page fixture unreadable:", err);
    return null;
  }
}
