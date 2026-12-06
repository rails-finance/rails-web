// Aave V4 on Ethereum as a rail map family (ui-jobs 963): Aave V3's family
// (lib/aave-v3/rail-map-family.ts) over a deployment whose markets are the
// spokes the address used, each zone titled with the spoke's display name
// (lib/aave-v4/spoke-meta.ts), in the spokes' catalog order
// (`SPOKE_ADDRESS_BY_KEY`). A reserve is its reserveId on its spoke, so the
// route ids are `supply:<spoke>:<reserveId>` and `borrow:<spoke>:<reserveId>`,
// and a symbol that names two reserves on one spoke carries its id under its
// name ("reserve 7"). Aave V4's supply is shares that do not move between
// addresses, so the map draws no Other addresses route; the Treasury takes
// the hubs' liquidity fee; no cover of bad debt is drawn (Rails does not
// count deficits); no swap adapter. Its third party is an account acting
// for the position (lib/aave-v4/rail-map-third.ts).
//
// Pure, and imports nothing through `@/`.

import type { RailFamily } from "../shared/rail-map/family";
import type { RailViewFacts } from "../shared/rail-map/types";
import { aaveRailFamily } from "../aave-v3/rail-map-family";
import type { AaveRailDeployment, AaveRailReserve } from "../aave-v3/rail-map-layout";
import { SPOKE_ADDRESS_BY_KEY, SPOKE_NAME_TO_KEY } from "./spoke-meta";
import { AAVE_V4_THIRD } from "./rail-map-third";

/** The Ethereum spokes' keys, in the catalog's order. */
const SPOKE_ORDER = Object.keys(SPOKE_ADDRESS_BY_KEY);

/** A spoke's display name from its key ("ethena_corr" "Ethena Correlated"),
 *  or the key where this build has not heard of it. */
export const aaveV4SpokeName = (key: string): string =>
  Object.entries(SPOKE_NAME_TO_KEY).find(([, k]) => k === key)?.[0] ?? key;

/** The answer's markets, each a spoke key, in the catalog's order (a spoke
 *  this build has not heard of after, by key). */
export function aaveV4RailMarkets(markets: readonly unknown[]): string[] {
  const rank = (k: string) => {
    const i = SPOKE_ORDER.indexOf(k);
    return i < 0 ? SPOKE_ORDER.length : i;
  };
  const keys = [...new Set(markets.filter((m): m is string => typeof m === "string" && /^[a-z0-9_]+$/.test(m)))];
  return keys.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Aave V4's deployment on these spokes. */
export function aaveV4RailDeployment(markets: readonly string[]): AaveRailDeployment {
  return {
    id: "aave-v4",
    name: "Aave V4",
    house: "Aave",
    markets: aaveV4RailMarkets(markets).map((key) => ({ key, name: aaveV4SpokeName(key) })),
    via: "GET /api/aave-v4/rail/<address>",
    aToken: "supply share",
    cover: null,
    swapAdapter: false,
    reserveIds: "id",
    transfers: false,
    flashLoans: false,
    fee: "liquidity fee",
    third: AAVE_V4_THIRD,
  };
}

/** The Aave V4 rail map family over these reserves on these spokes. */
export const aaveV4RailFamily = (
  reserves: readonly AaveRailReserve[],
  markets: readonly string[],
): RailFamily<RailViewFacts> => aaveRailFamily(reserves, aaveV4RailDeployment(markets));
