// The SparkLend map page's state from its read (ui-jobs 963), on the server,
// built as Aave V3's (`aaveFamilyMapState`) on SparkLend's deployment, its
// catalog's symbols and its position page. scripts/test renders the view
// from it, so a test builds the model the page builds.

import { aaveFamilyMapState, type AaveFamilyMapState } from "@/lib/aave-v3/rail-map-page";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";
import { SPARK_RAIL } from "@/lib/spark/rail-map-family";
import { SPARK_SYMBOL_BY_ADDR } from "@/lib/spark/asset-catalog";

export const sparkMapState = (
  address: string,
  read: AaveRailRead | null,
  tx?: string | string[] | null,
): AaveFamilyMapState =>
  aaveFamilyMapState(address, read, tx, {
    deployment: SPARK_RAIL,
    symbolByAddr: SPARK_SYMBOL_BY_ADDR,
    positionHref: (a) => `/ethereum/spark/${a}`,
  });
