// The Compound V3 one map's roster (ui-jobs 998): each Comet's reserves and
// their target, as the chain's markets page reads them
// (`loadCompoundV3Markets`: Ethereum and Base through rails-server's head
// surface, Arbitrum from the chain), cut to what a band's line under the
// Comet's name states. Cached on the server for ten minutes, the markets
// page's ISR, so a map's page view adds at most one read of the Comets per
// chain in that time. A failed read is not cached: the bands then name their
// market alone. A fixture carries its roster (`_markets`,
// lib/compound-v3/rail-map-fixture.ts), so a fixture's map reads nothing.

import { unstable_cache } from "next/cache";
import { loadCompoundV3Markets } from "@/lib/sources/chain/compound-markets";
import { cometDeploymentOf } from "@/lib/compound/deployments";
import type { CompoundRailRoster } from "@/lib/compound-v3/rail-one-map";
import type { CompoundV3RailSetting } from "@/lib/compound-v3/rail-map-family";

async function readRoster(chain: CompoundV3RailSetting["chain"]): Promise<CompoundRailRoster> {
  const data = await loadCompoundV3Markets(cometDeploymentOf(chain));
  if (data.chainStale || data.markets.length === 0) throw new Error(`the ${chain} Comets did not answer`);
  return Object.fromEntries(
    data.markets.map((m) => [m.key, { reserves: m.reservesBase, target: m.targetReservesBase }]),
  );
}

const cachedRoster = unstable_cache(readRoster, ["compound-v3-rail-roster", "1"], { revalidate: 600 });

/** The chain's roster, or null where its read failed. */
export async function loadCompoundRailRoster(
  chain: CompoundV3RailSetting["chain"],
): Promise<CompoundRailRoster | null> {
  try {
    return await cachedRoster(chain);
  } catch (err) {
    console.error("compound v3 map roster read failed:", err);
    return null;
  }
}
