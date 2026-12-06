// Aave V4 as a rail map family (ui-jobs 963, 982): Aave V3's family
// (lib/aave-v3/rail-map-family.ts) over a deployment whose markets are the
// spokes the address used, each zone titled with the spoke's display name
// (lib/aave-v4/spoke-meta.ts), in the deployment's catalog order. Two
// deployments take it, each a setting (`AaveV4RailSetting`): Ethereum's
// thirteen spokes and Base's Mag7 spoke, which differ in chain, api root,
// spokes, explorer and words. A reserve is its reserveId on its spoke, so the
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

/** One Aave V4 deployment's map: where it is read and how it is named. */
export interface AaveV4RailSetting {
  chain: "ethereum" | "base";
  chainId: 1 | 8453;
  /** The api root the rail answer and the naming reads hang from. */
  apiRoot: "/api/aave-v4" | "/api/aave-v4-base";
  /** Its spokes' keys, in the catalog's order. */
  spokes: readonly string[];
  /** A transaction's page on the chain's explorer, before the hash. */
  explorerTx: string;
  /** The map's route, before the address. */
  mapPath: string;
  /** The explorer's route: its spoke pages are under it. */
  explorerPath: string;
  labels: {
    /** The chain's name. */
    network: string;
    /** The map in the wallet heading's trail and the page's title. */
    map: string;
    /** The family's session on the roster. */
    session: "aave-v4" | "aave-v4-base";
  };
}

export const AAVE_V4_ETHEREUM_RAIL: AaveV4RailSetting = {
  chain: "ethereum",
  chainId: 1,
  apiRoot: "/api/aave-v4",
  spokes: Object.keys(SPOKE_ADDRESS_BY_KEY),
  explorerTx: "https://etherscan.io/tx/",
  mapPath: "/ethereum/aave-v4/map",
  explorerPath: "/ethereum/aave-v4",
  labels: { network: "Ethereum", map: "Aave V4 map", session: "aave-v4" },
};

export const AAVE_V4_BASE_RAIL: AaveV4RailSetting = {
  chain: "base",
  chainId: 8453,
  apiRoot: "/api/aave-v4-base",
  spokes: ["mag7"],
  explorerTx: "https://basescan.org/tx/",
  mapPath: "/base/aave-v4/map",
  explorerPath: "/base/aave-v4",
  labels: { network: "Base", map: "Aave V4 map", session: "aave-v4-base" },
};

/** The setting of a chain. */
export const aaveV4RailSetting = (chain: AaveV4RailSetting["chain"] = "ethereum"): AaveV4RailSetting =>
  chain === "base" ? AAVE_V4_BASE_RAIL : AAVE_V4_ETHEREUM_RAIL;

/** A spoke's display name from its key ("ethena_corr" "Ethena Correlated"),
 *  or the key where this build has not heard of it. */
export const aaveV4SpokeName = (key: string): string =>
  Object.entries(SPOKE_NAME_TO_KEY).find(([, k]) => k === key)?.[0] ?? key;

/** The answer's markets, each a spoke key, in the catalog's order (a spoke
 *  this build has not heard of after, by key). */
export function aaveV4RailMarkets(
  markets: readonly unknown[],
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): string[] {
  const order = setting.spokes;
  const rank = (k: string) => {
    const i = order.indexOf(k);
    return i < 0 ? order.length : i;
  };
  const keys = [...new Set(markets.filter((m): m is string => typeof m === "string" && /^[a-z0-9_]+$/.test(m)))];
  return keys.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Aave V4's deployment on these spokes. */
export function aaveV4RailDeployment(
  markets: readonly string[],
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): AaveRailDeployment {
  return {
    id: "aave-v4",
    name: "Aave V4",
    house: "Aave",
    markets: aaveV4RailMarkets(markets, setting).map((key) => ({ key, name: aaveV4SpokeName(key) })),
    via: `GET ${setting.apiRoot}/rail/<address>`,
    aToken: "supply share",
    cover: null,
    swapAdapter: false,
    reserveIds: "id",
    transfers: false,
    flashLoans: false,
    fee: "liquidity fee",
    third: AAVE_V4_THIRD,
    ...(setting.chainId === 1 ? {} : { chainId: setting.chainId }),
  };
}

/** The Aave V4 rail map family over these reserves on these spokes. */
export const aaveV4RailFamily = (
  reserves: readonly AaveRailReserve[],
  markets: readonly string[],
  setting: AaveV4RailSetting = AAVE_V4_ETHEREUM_RAIL,
): RailFamily<RailViewFacts> => aaveRailFamily(reserves, aaveV4RailDeployment(markets, setting));
