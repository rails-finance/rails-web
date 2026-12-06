// The Aave V4 map's route (ui-jobs 963): how one address used Aave V4 on
// Ethereum, `/ethereum/aave-v4/map/<address>`, a static segment beside the
// explorer's other pages, as Aave V3's `/ethereum/aave-v3/map/<address>`.

export const AAVE_V4_MAP_PATH = "/ethereum/aave-v4/map";

/** The map page of an address, lower-cased. */
export function aaveV4MapHref(address: string): string {
  const a = address.trim();
  return `${AAVE_V4_MAP_PATH}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
