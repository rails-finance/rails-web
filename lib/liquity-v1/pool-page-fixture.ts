// The fixture switch of Liquity V1's Stability Pool deposit and LQTY stake pages,
// a dev aid: `?fixture=<name>` reads scripts/fixtures/liquity-v1-pool-pages/<name>.json
// in place of the page's reads, on a Vercel preview and in local dev only
// (`railFixturesAllowed`). A file holds the raw answers of the timeline and the
// head read, the address they were read for and when, which the page takes as its
// clock. The `closed` files are made up; `behind` is `open` with a newer deposit on the
// chain; the others were read on 27 Dec 2026.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { LiquityV1DepositChain } from "@/lib/api/fetch-liquity-v1-sp-chain";
import type { LiquityV1StakeChain } from "@/lib/api/fetch-liquity-v1-staking-chain";
import type { LiquityV1DepositTimelineResponse } from "@/lib/sources/api/liquity-v1-sp";
import type { LiquityV1StakeTimelineResponse } from "@/lib/sources/api/liquity-v1-staking";

interface Fixture<Timeline, Chain> {
  wallet: string;
  /** Unix seconds of the reads. */
  capturedAt: number;
  timeline: Timeline;
  /** Null: the page draws a read that failed. */
  chain: Chain | null;
}
export interface PoolPageFixtures {
  deposit: Fixture<LiquityV1DepositTimelineResponse, LiquityV1DepositChain>;
  stake: Fixture<LiquityV1StakeTimelineResponse, LiquityV1StakeChain>;
}

/** The names each page's `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const LIQUITY_V1_POOL_FIXTURE_NAMES: Record<keyof PoolPageFixtures, readonly string[]> = {
  deposit: ["deposit-open", "deposit-closed", "deposit-unread", "deposit-behind"],
  stake: ["stake-open", "stake-closed", "stake-behind"],
};

export type PoolPageFixture<K extends keyof PoolPageFixtures> = PoolPageFixtures[K] & { name: string };

/** The fixture `asked` names: null where the page reads the backend, "missing"
 *  where the file was read for another address, which is a 404: a fixture page
 *  never falls through to live reads. */
export async function readPoolPageFixture<K extends keyof PoolPageFixtures>(
  kind: K,
  asked: string | string[] | undefined,
  wallet: string,
  env: RailFixtureEnv = process.env,
): Promise<PoolPageFixture<K> | "missing" | null> {
  const name = Array.isArray(asked) ? asked[0] : asked;
  if (!name || !LIQUITY_V1_POOL_FIXTURE_NAMES[kind].includes(name) || !railFixturesAllowed(env)) return null;
  try {
    const { readFile } = await import("node:fs/promises");
    const file = path.join(process.cwd(), "scripts/fixtures/liquity-v1-pool-pages", `${name}.json`);
    const json = JSON.parse(await readFile(file, "utf8")) as PoolPageFixtures[K];
    return json.wallet.toLowerCase() === wallet && json.timeline ? { ...json, name } : "missing";
  } catch (err) {
    console.error("liquity v1 pool page fixture unreadable:", err);
    return "missing";
  }
}
