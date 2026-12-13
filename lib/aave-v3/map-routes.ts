// The Aave V3 map's route (ui-jobs 963): how one address used Aave V3 on
// Ethereum, `/ethereum/aave-v3/map/<address>`, a static segment beside the
// wallet page's `[wallet]`, as Liquity V2's `/ethereum/liquity-v2/map/<address>`.

/** Bare, the protocol's map drawn for no address (ui-jobs 1027). */
export const AAVE_V3_MAP_PATH = "/ethereum/aave-v3/map";

/** The map page of an address, lower-cased. */
export function aaveV3MapHref(address: string): string {
  const a = address.trim();
  return `${AAVE_V3_MAP_PATH}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}

/** The map page's `?lit=<band>,<band>`: the reserve bands lit, as a
 *  position page's map strip opens it (ui-jobs 987). */
export const AAVE_MAP_LIT_PARAM = "lit";
