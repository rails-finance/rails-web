// The Compound V3 listing's identity search, on its own so both halves of the listing can read
// it without an import cycle: listing-visibility.ts asks it whether the current query names an
// identity (that decides the resting status default), and list-filter-dimensions.tsx maps `q`
// onto /api/compound/positions's `wallet` param. Same shape as the pilots
// (lib/liquity-v2/search.ts, lib/polaris/search.ts).

import { parseListingSearch } from "../shared/listing-search";

/** What the search box can name here: a holder address (0x…40). A Compound V3 row is a (wallet,
 *  comet) account with no id of its own. An ENS name (….eth) names its owner, which the
 *  listing resolves to an address before it asks (ui-jobs 906). Anything else names no identity. */
export function parseCompoundSearch(q: string): { ownerAddress?: string; ownerEns?: string } {
  const v = q.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return { ownerAddress: v };
  if (parseListingSearch(v, false).kind === "ens") return { ownerEns: v };
  return {};
}

/** True when the query names a holder — someone looking up a position they know about, as
 *  opposed to browsing the directory. */
export function namesIdentity(q: string | undefined): boolean {
  const { ownerAddress, ownerEns } = parseCompoundSearch(q ?? "");
  return Boolean(ownerAddress ?? ownerEns);
}
