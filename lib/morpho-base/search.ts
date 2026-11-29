// The Morpho Base listing's identity search, on its own so both halves of the listing can read
// it without an import cycle: listing-visibility.ts asks it whether the current query names an
// identity (that decides the resting status default), and list-filter-dimensions.tsx maps `q`
// onto /api/morpho-base/positions's `user` param. Same shape as the pilots
// (lib/liquity-v2/search.ts, lib/polaris/search.ts).

import { parseListingSearch } from "../shared/listing-search";

/** What the search box can name here: a holder address (0x…40), or an ENS name (….eth), which
 *  names its owner and which the listing resolves to an address before it asks (ui-jobs 906).
 *  The box also takes a market id, which names a market rather than a holder or a position — a
 *  market query is browsing one slice of the directory, so the resting view holds there. */
export function parseMorphoBaseSearch(q: string): { ownerAddress?: string; ownerEns?: string } {
  const v = q.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return { ownerAddress: v };
  if (parseListingSearch(v, false).kind === "ens") return { ownerEns: v };
  return {};
}

/** True when the query names a holder — someone looking up a position they know about, as
 *  opposed to browsing the directory. */
export function namesIdentity(q: string | undefined): boolean {
  const { ownerAddress, ownerEns } = parseMorphoBaseSearch(q ?? "");
  return Boolean(ownerAddress ?? ownerEns);
}
