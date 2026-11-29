// The MakerDAO listing's identity search, on its own so both halves of the listing can read it
// without an import cycle: listing-visibility.ts asks it whether the current query names an
// identity (that decides the resting status default), and list-filter-dimensions.tsx maps `q`
// onto /api/makerdao/vaults's `user` param. Same shape as the pilots (lib/liquity-v2/search.ts,
// lib/polaris/search.ts). An ENS name is resolved to its address in list-fetch.ts, before the
// count and the page are asked (ui-jobs 891).

import { parseListingSearch, resolveEnsViaApi } from "@/lib/shared/listing-search";

/** What the search box can name here: a vault number (all digits), a holder address (0x…40), or
 *  an ENS name (….eth). Anything else names no identity. */
export function parseMakerSearch(q: string): { vaultId?: string; ownerAddress?: string; ownerEns?: string } {
  const v = q.trim();
  if (!v) return {};
  if (/^\d+$/.test(v)) return { vaultId: v };
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return { ownerAddress: v };
  if (parseListingSearch(v, false).kind === "ens") return { ownerEns: v };
  return {};
}

/** True when the query names a holder or a single position — someone looking up something they
 *  know about, as opposed to browsing the directory. */
export function namesIdentity(q: string | undefined): boolean {
  const { vaultId, ownerAddress, ownerEns } = parseMakerSearch(q ?? "");
  return Boolean(vaultId ?? ownerAddress ?? ownerEns);
}

/** The filters with an ENS query replaced by the address it resolves to, so the
 *  name is asked as an owner ahead of any collateral-type match. Null when the
 *  name resolves to nothing. Any other query passes through unchanged. */
export async function resolveMakerSearch<F extends { q: string }>(
  filters: F,
  baseUrl?: string,
  signal?: AbortSignal,
): Promise<F | null> {
  const s = parseListingSearch(filters.q, true);
  if (s.kind !== "ens") return filters;
  const address = await resolveEnsViaApi(s.name, baseUrl, signal);
  return address ? { ...filters, q: address.toLowerCase() } : null;
}
