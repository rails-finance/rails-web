// The Aave V4 maps' routes (ui-jobs 963, 982): how one address used Aave V4
// on Ethereum, `/ethereum/aave-v4/map/<address>`, and on Base,
// `/base/aave-v4/map/<address>`, a static segment beside each explorer's
// other pages, as Aave V3's `/ethereum/aave-v3/map/<address>`.

export const AAVE_V4_MAP_PATH = "/ethereum/aave-v4/map";
export const AAVE_V4_BASE_MAP_PATH = "/base/aave-v4/map";

/** The map page of an address, lower-cased, on the chain's map. */
export function aaveV4MapHref(address: string, chain: "ethereum" | "base" = "ethereum"): string {
  const a = address.trim();
  const root = chain === "base" ? AAVE_V4_BASE_MAP_PATH : AAVE_V4_MAP_PATH;
  return `${root}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
