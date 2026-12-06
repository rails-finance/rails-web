// SparkLend on Ethereum as a rail map family (ui-jobs 963): Aave V3's
// family (lib/aave-v3/rail-map-family.ts) over SparkLend's deployment of the
// Pool, one market titled SparkLend. Its route ids are `supply:spark:<reserve>`
// and `borrow:spark:<reserve>`, as Aave V3's are per market. SparkLend has no
// Umbrella, so a reserve's map draws no cover of bad debt, and the answer
// marks no swap adapter, so the map draws none.
//
// Pure, and imports nothing through `@/`.

import type { RailFamily } from "../shared/rail-map/family";
import type { RailViewFacts } from "../shared/rail-map/types";
import { aaveRailFamily, aaveRailReserves } from "../aave-v3/rail-map-family";
import type { AaveRailDeployment, AaveRailReserve, AaveRailRoster } from "../aave-v3/rail-map-layout";

export const SPARK_RAIL: AaveRailDeployment = {
  id: "spark",
  name: "SparkLend",
  house: "SparkLend",
  markets: [{ key: "spark", name: "SparkLend" }],
  via: "GET /api/spark/rail/<address>",
  aToken: "spToken",
  cover: null,
  swapAdapter: false,
};

/** The SparkLend rail map family over these reserves. */
export const sparkRailFamily = (reserves: readonly AaveRailReserve[]): RailFamily<RailViewFacts> =>
  aaveRailFamily(reserves, SPARK_RAIL);

/** The map's reserves: the roster's (the SparkLend markets page's read),
 *  then each the answer names that the roster does not hold. */
export const sparkRailReserves = (
  roster: AaveRailRoster | null,
  extra: Parameters<typeof aaveRailReserves>[1] = [],
  delegates: Readonly<Record<string, string[]>> = {},
): AaveRailReserve[] => aaveRailReserves(roster, extra, delegates, SPARK_RAIL);
