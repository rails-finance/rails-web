// The Liquity V2 map's route (ui-jobs 875): how one address used Liquity V2,
// `/ethereum/liquity-v2/map/<address>`, a static segment beside the
// listing's sub-pages, as Polaris's `/sepolia/polaris/map/<address>`.

import { LIQUITY_V2_BASE_PATH } from "./sp-routes";

export const LIQUITY_V2_MAP_PATH = `${LIQUITY_V2_BASE_PATH}/map`;

/** The map page of an address, lower-cased. */
export function liquityV2MapHref(address: string): string {
  const a = address.trim();
  return `${LIQUITY_V2_MAP_PATH}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
