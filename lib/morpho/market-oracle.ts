// The oracle, collateral and loan token of an Ethereum Morpho Blue market,
// from the census (lib/morpho/market-catalog.ts): fixed when the market was
// created. A market made after the census is absent. The census is large, so
// this is for the server alone.

import { MORPHO_MARKETS } from "@/lib/morpho/market-catalog";

let oracles: Map<string, string> | null = null;

/** The market's oracle; null where the census has no such market. `market`
 *  with or without its 0x. */
export function morphoMarketOracle(market: string): string | null {
  oracles ??= new Map(MORPHO_MARKETS.map((m) => [m.id.toLowerCase(), m.oracle]));
  return oracles.get(`0x${market.toLowerCase().replace(/^0x/, "")}`) ?? null;
}
