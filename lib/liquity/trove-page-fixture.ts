// The Trove page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/liquity-v2-trove-page/<name>.json in place of the
// tail's three backend reads, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the backend. A file holds the raw answers `loadTroveTail` reads (`troves`,
// `timeline`, `prices`) and the Trove they were read for.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { TroveTail } from "./trove-page-data";
import type { TroveQueueAnswer } from "../../hooks/useDebtInFront";
import type { LiquityV2BranchCcrResponse } from "@/lib/liquity-v2/branch-ccr";
import type { WalletCounts } from "@/lib/wallet/summary-counts";
import type { PageFixture } from "@/components/shared/page-fixture";
import type { BranchShutdownLive } from "@/lib/liquity-fork/shutdown";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const TROVE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "sample2",
  "closed",
  "liquidated",
  "redeemed",
  "runs",
  "delegate-retired",
  "dormant",
  "shutdown",
  "redemptions",
]);

/** The rail-map fixture beside each Trove fixture: its owner's answer
 *  (scripts/fixtures/liquity-v2-rail-map/<name>.json). */
const MAP_FIXTURES: Record<string, string> = {
  sample: "trove-page",
  sample2: "trove-page-2",
  closed: "trove-page",
  liquidated: "trove-page",
  redeemed: "trove-page",
  runs: "trove-page",
  "delegate-retired": "trove-page-2",
  dormant: "trove-page-2",
  shutdown: "trove-page-2",
};

/** The map fixture the Trove fixture `name` pairs with, or null. */
export function troveMapFixture(name: string | null | undefined): string | null {
  return name ? (MAP_FIXTURES[name] ?? null) : null;
}

/** The fixture file `name` names, or null. */
export function troveFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !TROVE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/liquity-v2-trove-page", `${name}.json`);
}

interface TroveFixtureFile {
  /** The fixture this one adds its newest events to, by name: the base gives
   *  the older events and what this file leaves out. */
  base?: string;
  collateralType?: string;
  troveId?: string;
  troves?: { data?: TroveTail["trove"][] };
  timeline?: { events?: TroveTail["events"]; totalEvents?: number; pagination?: { hasMore?: boolean } };
  prices?: { success?: boolean; data?: TroveTail["prices"] };
  /** The redemption queue's answer; without one the page states it unread. */
  queue?: TroveQueueAnswer;
  /** The branch shutdown read's answer; without one the branch is live. */
  shutdown?: BranchShutdownLive;
  /** The branch read's answer (/api/chain/liquity-v2/branch-ccr). */
  branchCcr?: LiquityV2BranchCcrResponse;
  /** The wallet's summary (/api/chain/wallet/<address>/summary). */
  walletCounts?: WalletCounts;
  /** What the Redemptions tab reads (`PageFixture.redemptions`). */
  redemptions?: PageFixture["redemptions"];
}

async function readFixtureFile(file: string): Promise<TroveFixtureFile> {
  const { readFile } = await import("node:fs/promises");
  const json = JSON.parse(await readFile(file, "utf8")) as TroveFixtureFile;
  if (!json.base) return json;
  const base = await readFixtureFile(path.join(path.dirname(file), `${json.base}.json`));
  const newest = json.timeline?.events ?? [];
  const has = new Set(newest.map((e) => e.id));
  const older = (base.timeline?.events ?? []).filter((e) => !has.has(e.id));
  return { ...base, ...json, timeline: { ...base.timeline, ...json.timeline, events: [...newest, ...older] } };
}

/** The fixture's tail where it was read for this Trove; null otherwise, or
 *  where the file cannot be read. */
export async function readTroveFixture(
  file: string,
  collateralType: string,
  troveId: string,
): Promise<
  | (TroveTail & {
      queue?: TroveQueueAnswer;
      shutdown?: BranchShutdownLive;
      branchCcr?: LiquityV2BranchCcrResponse;
      walletCounts?: WalletCounts;
      redemptions?: PageFixture["redemptions"];
    })
  | null
> {
  try {
    const json = await readFixtureFile(file);
    if (json.collateralType !== collateralType || json.troveId !== troveId) return null;
    const trove = json.troves?.data?.[0] ?? null;
    if (!trove || !json.timeline) return null;
    return {
      trove,
      events: json.timeline.events ?? [],
      totalEvents: typeof json.timeline.totalEvents === "number" ? json.timeline.totalEvents : null,
      hasMore: json.timeline.pagination?.hasMore === true,
      prices: json.prices?.success ? (json.prices.data ?? null) : null,
      missing: false,
      ...(json.queue ? { queue: json.queue } : {}),
      ...(json.shutdown ? { shutdown: json.shutdown } : {}),
      ...(json.branchCcr ? { branchCcr: json.branchCcr } : {}),
      ...(json.walletCounts ? { walletCounts: json.walletCounts } : {}),
      ...(json.redemptions ? { redemptions: json.redemptions } : {}),
    };
  } catch (err) {
    console.error("trove page fixture unreadable:", err);
    return null;
  }
}
