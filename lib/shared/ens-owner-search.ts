// An ENS name typed into a listing's search box, read as the owner it names
// (ui-jobs 906, #template). The listing resolves the name forward through this
// deployment's /api/ens/resolve before it matches anything, then searches for
// the address. Two tiers use it:
//
//   • a server listing whose query maps onto an owner param: the filters go to
//     the fetch with `q` replaced by the address (`resolveEnsQuery`), and a name
//     with no address answers an empty page without a request;
//   • a memory listing: the in-memory match runs on the address once the name
//     has resolved (`memoryOwnerFilters`), and on nothing while it resolves.
//
// Any other query passes through untouched, so an address, a position id and
// plain text search as they did before.

import { lookUpEnsSearch, parseListingSearch, resolveEnsViaApi } from "./listing-search";

/** The filters with an ENS query replaced by the address it resolves to.
 *  Null when the name resolves to nothing; any other query is returned as is. */
export async function resolveEnsQuery<F extends { q: string }>(
  filters: F,
  baseUrl?: string,
  signal?: AbortSignal,
): Promise<F | null> {
  const s = parseListingSearch(filters.q, false);
  if (s.kind !== "ens") return filters;
  const address = await resolveEnsViaApi(s.name, baseUrl, signal);
  return address ? { ...filters, q: address.toLowerCase() } : null;
}

/** What the resolver answered for one name: its address, or null for none. */
export interface EnsOwner {
  name: string;
  address: string | null;
}

/** The ENS name a query names, lowercased, or null. */
export function ensNameOf(q: string): string | null {
  const s = parseListingSearch(q, false);
  return s.kind === "ens" ? s.name.toLowerCase() : null;
}

/** The filters a memory listing matches with: an ENS query replaced by its
 *  owner's address, "pending" while that name has no answer yet, and null
 *  where it resolves to nothing. Any other query is returned as is. */
export function memoryOwnerFilters<F extends { q: string }>(
  filters: F,
  owner: EnsOwner | undefined,
): F | null | "pending" {
  const name = ensNameOf(filters.q);
  if (!name) return filters;
  if (owner?.name !== name) return "pending";
  return owner.address ? { ...filters, q: owner.address.toLowerCase() } : null;
}

/** Ask the resolver about the name a query names, for a memory listing: the
 *  answer, or undefined where the query names no ENS name or the lookup did
 *  not answer (the browser asks again). */
export async function lookUpEnsOwner(q: string, baseUrl?: string, signal?: AbortSignal): Promise<EnsOwner | undefined> {
  const name = ensNameOf(q);
  if (!name) return undefined;
  const a = await lookUpEnsSearch(name, baseUrl, signal);
  if (a.failed) return undefined;
  return { name, address: a.address ? a.address.toLowerCase() : null };
}
