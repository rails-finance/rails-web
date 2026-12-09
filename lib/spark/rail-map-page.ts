// The SparkLend map page's state from its read (ui-jobs 963), on the server,
// built as Aave V3's (`aaveFamilyMapState`) on SparkLend's deployment, its
// catalog's symbols and its position page. scripts/test renders the view
// from it, so a test builds the model the page builds.

import {
  aaveFamilyMapState,
  aaveFamilyBoxFilter,
  aaveFamilyOneState,
  type AaveFamilyMapState,
  type AaveFamilyPage,
  type AaveOneMapPageState,
} from "@/lib/aave-v3/rail-map-page";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";
import { SPARK_RAIL } from "@/lib/spark/rail-map-family";
import { SPARK_SYMBOL_BY_ADDR } from "@/lib/spark/asset-catalog";

const SPARK_PAGE: AaveFamilyPage = {
  deployment: SPARK_RAIL,
  symbolByAddr: SPARK_SYMBOL_BY_ADDR,
  positionHref: (a) => `/ethereum/spark/${a}`,
};

export const sparkMapState = (
  address: string,
  read: AaveRailRead | null,
  tx?: string | string[] | null,
): AaveFamilyMapState => aaveFamilyMapState(address, read, tx, SPARK_PAGE);

/** The one map page's state (ui-jobs 998). */
export const sparkOneState = (
  address: string,
  read: AaveRailRead | null,
  tx?: string | string[] | null,
): AaveOneMapPageState => aaveFamilyOneState(address, read, tx, SPARK_PAGE);

/** A SparkLend one map line's timeline filter, on the map of `by`. */
export const sparkBoxFilter = (by: string, read: AaveRailRead | null, box: string | null | undefined) =>
  aaveFamilyBoxFilter(sparkOneState(by, read, null), box, SPARK_PAGE);
