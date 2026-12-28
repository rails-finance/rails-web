// The PWN loan page's fixture switch, a dev aid: `?fixture=<name>` reads
// scripts/fixtures/pwn-position-page/<name>.json in place of the page's
// backend reads, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the backend. A file holds one wallet's loans and events: the api's raw answers
// (`positions`, `timeline`) with the tokens' names (`tokens`), shaped here as
// the page's loader shapes them, or the shaped rows (`summaries`, `events`).
// `capturedAt` is the page's now.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { loadPwnPositionTail } from "./position-page-data";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { Erc20Meta } from "@/lib/sources/chain/erc20-meta";
import { buildPwnPositionRows, type PwnPositionSummary, type RawPwnPositionRow } from "@/lib/sources/api/pwn-positions";
import { buildPwnTimeline, type MvRow } from "@/lib/sources/api/pwn-timeline";

type PwnTail = Awaited<ReturnType<typeof loadPwnPositionTail>>;

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const PWN_FIXTURE_NAMES: ReadonlySet<string> = new Set(["position", "repaid"]);

/** The fixture file `name` names, or null. */
export function pwnFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !PWN_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/pwn-position-page", `${name}.json`);
}

export interface PwnFixture {
  tail: PwnTail;
  /** Unix seconds the answers were read at. */
  now: number;
}

/** The fixture's page where it was read for this wallet; null otherwise, or
 *  where the file cannot be read. */
export async function readPwnFixture(file: string, wallet: string): Promise<PwnFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet: string;
      capturedAt: string;
    } & (
      | { summaries: PwnPositionSummary[]; events: BaseActivityEvent[] }
      | { positions: { rows: RawPwnPositionRow[] }; timeline: { rows: MvRow[] }; tokens: Erc20Meta[] }
    );
    if (json.wallet.toLowerCase() !== wallet) return null;
    const read = async () => {
      if ("summaries" in json) return { summaries: json.summaries, events: json.events };
      const tokens = new Map(json.tokens.map((t) => [t.address, t]));
      return {
        summaries: await buildPwnPositionRows(json.positions.rows, tokens),
        events: (await buildPwnTimeline(json.timeline.rows, wallet, tokens)).events,
      };
    };
    return {
      tail: { ...(await read()), cutoffBlock: null, opening: null, positionsFailed: false } as PwnTail,
      now: Math.floor(Date.parse(json.capturedAt) / 1000),
    };
  } catch (err) {
    console.error("pwn page fixture unreadable:", err);
    return null;
  }
}
