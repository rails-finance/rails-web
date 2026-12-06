// The Aave V3 map's roster of each market's reserves (ui-jobs 963): what the
// Aave V3 markets page reads for its reserves table (GET
// /api/chain/aave-v3/market, `loadAaveMarketOverview`: Core through
// rails-server's head surface, Prime and EtherFi from the chain), cut to
// what the map draws: each reserve's symbol, liquidation bonus and reserve
// factor, and each market's E-Mode categories' labels. Cached on the server
// for ten minutes, the markets route's edge cache, so a map's page view adds
// no upstream read. A failed read is not cached (the markets route's failure
// stub is not either): the map then draws the reserves the rail answer
// names, with no figures.

import { unstable_cache } from "next/cache";
import { loadAaveMarketOverview } from "@/lib/sources/chain/aave-market-overview";
import { ORACLE_BY_MARKET, POOL_BY_MARKET, V3_SYMBOL_BY_ADDR } from "@/lib/aave-v3/asset-catalog";
import { AAVE_RAIL_MARKETS, type AaveRailRoster } from "@/lib/aave-v3/rail-map-layout";

/** The roster of these markets, each read as its markets page reads it
 *  (`loadAaveMarketOverview` on the market's source); throws where one
 *  market did not answer. SparkLend's map reads its one market through it. */
export async function readAaveFamilyRoster(
  markets: readonly { key: string; source: Parameters<typeof loadAaveMarketOverview>[0] }[],
): Promise<AaveRailRoster> {
  const roster: AaveRailRoster = { reserves: {}, emode: {} };
  await Promise.all(
    markets.map(async ({ key, source }) => {
      const data = await loadAaveMarketOverview(source);
      if (data.chainStale || data.reserves.length === 0) throw new Error(`the ${key} market did not answer`);
      roster.reserves[key] = data.reserves.map((r) => ({
        address: r.address.toLowerCase(),
        symbol: r.symbol,
        bonus: r.liquidationBonus ?? null,
        reserveFactor: r.reserveFactor,
      }));
      const labels: Record<string, string> = {};
      for (const r of data.reserves) for (const c of r.emodeCategories ?? []) labels[String(c.id)] ??= c.label;
      roster.emode[key] = labels;
    }),
  );
  return roster;
}

const readRoster = (): Promise<AaveRailRoster> =>
  readAaveFamilyRoster(
    AAVE_RAIL_MARKETS.map(({ key }) => ({
      key,
      source: {
        pool: POOL_BY_MARKET[key],
        oracle: ORACLE_BY_MARKET[key],
        symbolByAddr: V3_SYMBOL_BY_ADDR,
        surface: key === "core" ? "aave-v3:ethereum:market" : undefined,
      },
    })),
  );

const cachedRoster = unstable_cache(readRoster, ["aave-v3-rail-roster", "1"], { revalidate: 600 });

/** The roster, or null where a market's read failed. */
export async function loadAaveRailRoster(): Promise<AaveRailRoster | null> {
  try {
    return await cachedRoster();
  } catch (err) {
    console.error("aave v3 map roster read failed:", err);
    return null;
  }
}
