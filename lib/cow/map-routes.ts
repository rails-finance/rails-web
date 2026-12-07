// The CoW Protocol map's route (ui-jobs 988): how one wallet traded through CoW
// Protocol on Ethereum, `/ethereum/cow/map/<address>`, a static segment beside
// the wallet pages, as Compound V3's `/ethereum/compound-v3/map/<address>`.

export const COW_MAP_PATH = "/ethereum/cow/map";

/** The map page of an address, lower-cased. */
export function cowMapHref(address: string): string {
  const a = address.trim();
  return `${COW_MAP_PATH}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
