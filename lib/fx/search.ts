// The f(x) Protocol listing's identity search, on its own so both halves of the listing can
// read it without an import cycle: listing-visibility.ts asks it whether the current query
// names an identity (that decides the resting status default), and list-filter-dimensions.tsx
// maps `q` onto /api/fx/positions's `owner` param. Same shape as the pilots
// (lib/liquity-v2/search.ts, lib/polaris/search.ts).

import { parseListingSearch } from "../shared/listing-search";

/** What the search box can name here: a position number (all digits), a holder address (0x…40), or an
 *  ENS name (….eth), which the listing resolves to its address before it matches (ui-jobs 906).
 *  Anything else names no identity. */
export function parseFxSearch(q: string): { positionId?: string; ownerAddress?: string; ownerEns?: string } {
  const v = q.trim();
  if (!v) return {};
  if (/^\d+$/.test(v)) return { positionId: v };
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return { ownerAddress: v };
  if (parseListingSearch(v, false).kind === "ens") return { ownerEns: v };
  return {};
}

/** True when the query names a holder or a single position — someone looking up something they
 *  know about, as opposed to browsing the directory. */
export function namesIdentity(q: string | undefined): boolean {
  const { positionId, ownerAddress, ownerEns } = parseFxSearch(q ?? "");
  return Boolean(positionId ?? ownerAddress ?? ownerEns);
}
