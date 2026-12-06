// The Compound V3 maps' routes (ui-jobs 963): how one address used Compound
// V3 on Ethereum, `/ethereum/compound-v3/map/<address>`, on Base,
// `/base/compound-v3/map/<address>`, and on Arbitrum,
// `/arbitrum/compound-v3/map/<address>`, a static segment beside each explorer's
// other pages, as Aave V4's `/ethereum/aave-v4/map/<address>`.

export const COMPOUND_V3_MAP_PATH = "/ethereum/compound-v3/map";
export const COMPOUND_V3_BASE_MAP_PATH = "/base/compound-v3/map";
export const COMPOUND_V3_ARBITRUM_MAP_PATH = "/arbitrum/compound-v3/map";

/** The map page of an address, lower-cased, on the chain's map. */
export function compoundV3MapHref(address: string, chain: "ethereum" | "base" | "arbitrum" = "ethereum"): string {
  const a = address.trim();
  const root =
    chain === "base"
      ? COMPOUND_V3_BASE_MAP_PATH
      : chain === "arbitrum"
        ? COMPOUND_V3_ARBITRUM_MAP_PATH
        : COMPOUND_V3_MAP_PATH;
  return `${root}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
