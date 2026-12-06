// The Compound V3 map's route (ui-jobs 963): how one address used Compound
// V3 on Ethereum, `/ethereum/compound-v3/map/<address>`, a static segment
// beside the explorer's other pages, as Aave V4's `/ethereum/aave-v4/map/<address>`.

export const COMPOUND_V3_MAP_PATH = "/ethereum/compound-v3/map";

/** The map page of an address, lower-cased. */
export function compoundV3MapHref(address: string): string {
  const a = address.trim();
  return `${COMPOUND_V3_MAP_PATH}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
