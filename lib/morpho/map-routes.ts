// The Morpho map's route (ui-jobs 963): how one address used Morpho on
// Ethereum, `/ethereum/morpho/map/<address>`, a static segment beside the
// position page's `[positionId]`, as Aave V3's `/ethereum/aave-v3/map/<address>`.

const MORPHO_MAP_PATH = "/ethereum/morpho/map";

/** The map page of an address, lower-cased. */
export function morphoMapHref(address: string): string {
  const a = address.trim();
  return `${MORPHO_MAP_PATH}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
