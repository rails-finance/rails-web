// The Stability Pool deposit pages' fixture switch, Liquity V2's and the forks', a dev aid: `?fixture=<name>`
// reads scripts/fixtures/liquity-v2-sp-page/<name>.json in place of the page's
// reads, on a Vercel preview and in local dev only (`railFixturesAllowed`). A
// file holds the raw answers of the timeline, the liquidations and the head read,
// the deposit they were read for and when, which the page takes as its clock.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { SpDeploymentId } from "./sp-deployment";
import type { LiquityV2DepositChain } from "@/lib/api/fetch-liquity-v2-sp-chain";
import type {
  LiquityV2DepositLiquidationsResponse,
  LiquityV2DepositTimelineResponse,
} from "@/lib/sources/api/liquity-v2-sp";

export interface SpPageFixture {
  collateralType: string;
  wallet: string;
  /** Unix seconds of the reads. */
  capturedAt: number;
  timeline: LiquityV2DepositTimelineResponse;
  /** Null: the page draws a read that failed. */
  liquidations: LiquityV2DepositLiquidationsResponse<string> | null;
  chain: LiquityV2DepositChain | null;
}

/** The names each deployment's `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each).
 *  `sample` was read from production on 27 Dec 2026; the others are made up. */
export const SP_PAGE_FIXTURE_NAMES: Record<SpDeploymentId, readonly string[]> = {
  "liquity-v2": ["sample", "open", "unsettled", "unread", "stashed", "behind"],
  ebisu: ["ebisu"],
  asymmetry: ["asymmetry"],
  basedollar: [],
};

/** The fixture file `name` names, or null. */
export function spPageFixturePath(
  dep: SpDeploymentId,
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !SP_PAGE_FIXTURE_NAMES[dep].includes(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/liquity-v2-sp-page", `${name}.json`);
}

/** The fixture where it was read for this deposit; null otherwise, or where the
 *  file cannot be read. */
export async function readSpPageFixture(
  file: string,
  branch: string,
  depositor: string,
): Promise<SpPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as SpPageFixture;
    return json.collateralType === branch && json.wallet.toLowerCase() === depositor && json.timeline ? json : null;
  } catch (err) {
    console.error("liquity v2 deposit page fixture unreadable:", err);
    return null;
  }
}
