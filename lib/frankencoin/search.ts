// The Frankencoin listing's identity search, on its own so both halves of the listing can read
// it without an import cycle: listing-visibility.ts asks it whether the current query names an
// identity (that decides the resting status default), and list-filter-dimensions.tsx maps `q`
// onto /api/frankencoin/positions's `owner` param. Same shape as the pilots
// (lib/liquity-v2/search.ts, lib/polaris/search.ts).

import { parseListingSearch } from "../shared/listing-search";

/** What the search box can name here: a holder address (0x…40), or an ENS name (….eth), which
 *  the listing resolves to its address before it asks (ui-jobs 906). Frankencoin's search box takes
 *  an owner, not a position id, so anything else names no identity. */
export function parseFrankencoinSearch(q: string): { ownerAddress?: string; ownerEns?: string } {
  const v = q.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return { ownerAddress: v };
  if (parseListingSearch(v, false).kind === "ens") return { ownerEns: v };
  return {};
}

/** True when the query names a holder — someone looking up a position they know about, as
 *  opposed to browsing the directory. */
export function namesIdentity(q: string | undefined): boolean {
  const { ownerAddress, ownerEns } = parseFrankencoinSearch(q ?? "");
  return Boolean(ownerAddress ?? ownerEns);
}
