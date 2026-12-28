import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { NATIVE } from "@/lib/shared/asset-roster";

/** A market's underlying as an address: native ETH's sentinel for cETH, which
 *  has no token contract behind it. Undefined for a market the catalog does
 *  not hold. */
export const compoundV2Underlying = (market: string): string | undefined => {
  const m = COMPOUND_V2_MARKET_BY_KEY[market];
  return m ? (m.underlying ?? NATIVE) : undefined;
};
