// The SparkLend map's roster of its reserves (ui-jobs 963): what the
// SparkLend markets page reads for its reserves table (GET
// /api/chain/spark/market), through Aave V3's roster read
// (`readAaveFamilyRoster`), cut to each reserve's symbol, liquidation bonus
// and reserve factor, and the market's E-Mode categories' labels. Cached on
// the server for ten minutes, the markets route's edge cache. A failed read
// is not cached: the map then draws the reserves the rail answer names, with
// no figures.

import { unstable_cache } from "next/cache";
import { readAaveFamilyRoster } from "@/lib/aave-v3/rail-map-markets";
import type { AaveRailRoster } from "@/lib/aave-v3/rail-map-layout";
import { SPARK_ADDRESSES, SPARK_SYMBOL_BY_ADDR } from "@/lib/spark/asset-catalog";

const readRoster = (): Promise<AaveRailRoster> =>
  readAaveFamilyRoster([
    {
      key: "spark",
      source: {
        pool: SPARK_ADDRESSES.POOL,
        oracle: SPARK_ADDRESSES.ORACLE,
        symbolByAddr: SPARK_SYMBOL_BY_ADDR,
        capAutomator: SPARK_ADDRESSES.CAP_AUTOMATOR,
        surface: "spark:ethereum:market",
      },
    },
  ]);

const cachedRoster = unstable_cache(readRoster, ["spark-rail-roster", "1"], { revalidate: 600 });

/** The roster, or null where the read failed. */
export async function loadSparkRailRoster(): Promise<AaveRailRoster | null> {
  try {
    return await cachedRoster();
  } catch (err) {
    console.error("spark map roster read failed:", err);
    return null;
  }
}
