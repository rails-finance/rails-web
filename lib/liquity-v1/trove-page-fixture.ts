// The Liquity V1 Trove page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/liquity-v1-trove-page/<name>.json in place of the
// tail's backend reads, the live contract read and the events' receipts, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the page's
// own shapes and the wallet they are for.
// scripts/fixtures/liquity-v1-trove-page/build.ts makes the files.

import path from "node:path";
import { railFixturesAllowed } from "../shared/rail-map/fixture";
import type { BaseActivityEvent } from "../shared/types/event-shape";
import type { LiquityV1PositionChainResponse } from "../api/fetch-liquity-v1-position";
import type { LiquityV1PositionSummary } from "../sources/api/liquity-v1-positions";
import type { LiquityV1SeededReads } from "./use-event-read";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const LIQUITY_V1_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "closed", "liquidated"]);

interface FixtureFile {
  wallet: string;
  summaries: LiquityV1PositionSummary[];
  events: BaseActivityEvent[];
  chain: LiquityV1PositionChainResponse;
  reads: LiquityV1SeededReads;
}

export interface LiquityV1Fixture {
  name: string;
  /** Null where the fixture was made for another wallet, or cannot be read. */
  page: FixtureFile | null;
}

/** The fixture `?fixture=` names; null where the page reads the backend. */
export async function readLiquityV1Fixture(
  asked: string | string[] | undefined,
  wallet: string,
): Promise<LiquityV1Fixture | null> {
  const name = Array.isArray(asked) ? asked[0] : asked;
  if (!name || !LIQUITY_V1_FIXTURE_NAMES.has(name) || !railFixturesAllowed(process.env)) return null;
  try {
    const { readFile } = await import("node:fs/promises");
    const file = path.join(process.cwd(), "scripts/fixtures/liquity-v1-trove-page", `${name}.json`);
    const json = JSON.parse(await readFile(file, "utf8")) as FixtureFile;
    return { name, page: json.wallet === wallet ? json : null };
  } catch (err) {
    console.error("liquity v1 page fixture unreadable:", err);
    return { name, page: null };
  }
}
