// The SparkLend map's route (ui-jobs 963): how one address used SparkLend on
// Ethereum, `/ethereum/spark/map/<address>`, a static segment beside the
// position page's `[wallet]`, as Aave V3's `/ethereum/aave-v3/map/<address>`.

export const SPARK_MAP_PATH = "/ethereum/spark/map";

/** The map page of an address, lower-cased. */
export function sparkMapHref(address: string): string {
  const a = address.trim();
  return `${SPARK_MAP_PATH}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}
