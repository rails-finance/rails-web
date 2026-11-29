// An ENS name typed into a listing's search box, read as the owner it names
// (ui-jobs 906, #template). The listing resolves the name forward through this
// deployment's /api/ens/resolve before it matches anything, then searches for
// the address. Two tiers use it:
//
//   • a server listing whose query maps onto an owner param: the filters go to
//     the fetch with `q` replaced by the address (`resolveEnsQuery`), and a name
//     with no address answers an empty page without a request;
//   • a memory listing: the in-memory match runs on the address once the name
//     has resolved, and on nothing while it resolves (`memoryOwnerGate`, which
//     the shared listing page calls; `ensOwnerLookup` asks the resolver).
//
// Any other query passes through untouched, so an address, a position id and
// plain text search as they did before.

import {
  ensMissLookup,
  ensSearchMissNote,
  lookUpEnsSearch,
  parseListingSearch,
  resolveEnsViaApi,
} from "./listing-search";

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

/** What the resolver answered for one name: its address, null for none, and
 *  `failed` where the lookup did not answer. */
export interface EnsOwner {
  name: string;
  address: string | null;
  failed?: boolean;
}

/** The ENS name a query names, lowercased, or null. */
export function ensNameOf(q: string): string | null {
  const s = parseListingSearch(q, false);
  return s.kind === "ens" ? s.name.toLowerCase() : null;
}

/** The filters a memory listing matches with: an ENS query replaced by its
 *  owner's address, "pending" while that name has no answer yet, and null
 *  where it resolves to nothing or the lookup failed. Any other query is
 *  returned as is. */
export function memoryOwnerFilters<F extends { q: string }>(
  filters: F,
  owner: EnsOwner | undefined,
): F | null | "pending" {
  const name = ensNameOf(filters.q);
  if (!name) return filters;
  if (owner?.name !== name) return "pending";
  return owner.address ? { ...filters, q: owner.address.toLowerCase() } : null;
}

/** The shared listing page's gate for a memory listing (ui-jobs 906): the
 *  filters its in-memory match runs on (null for no rows), whether the rows
 *  wait on the resolver, and the empty listing's line from the resolver's own
 *  answer. Without `ownerSearch` the filters pass through and the page's
 *  separate ENS line (useEnsSearchMiss) applies. */
export function memoryOwnerGate<F extends { q: string }>(
  filters: F,
  ownerSearch: boolean,
  owner: EnsOwner | undefined,
): { match: F | null; pending: boolean; note: string | null } {
  if (!ownerSearch) return { match: filters, pending: false, note: null };
  const f = memoryOwnerFilters(filters, owner);
  if (f === "pending") return { match: null, pending: true, note: null };
  return { match: f, pending: false, note: f || !owner ? null : ensSearchMissNote(filters.q, owner) };
}

/** The browser's lookup for a memory listing's ENS search: ensMissLookup's
 *  wait, cancel and memo, with the answer handed on as an EnsOwner. A lookup
 *  that did not answer is handed on as failed, is not kept, and is asked once
 *  more after `retryMs`; the next ask for any name asks again. */
export function ensOwnerLookup(opts?: { delayMs?: number; retryMs?: number; look?: typeof lookUpEnsSearch }) {
  const inner = ensMissLookup({ delayMs: opts?.delayMs ?? 250, look: opts?.look });
  const retryMs = opts?.retryMs ?? 3000;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (retry !== undefined) clearTimeout(retry);
    retry = undefined;
    inner.cancel();
  };
  const ask = (name: string, done: (owner: EnsOwner) => void) => {
    cancel();
    let retried = false;
    const go = () =>
      inner.ask(name, (_note, a) => {
        done({ name, address: a.address ? a.address.toLowerCase() : null, ...(a.failed ? { failed: true } : {}) });
        if (a.failed && !retried) {
          retried = true;
          retry = setTimeout(() => {
            retry = undefined;
            go();
          }, retryMs);
        }
      });
    go();
  };
  return { ask, cancel };
}

/** Ask the resolver about the name a query names, for the server render of a
 *  memory listing: the answer, or undefined where the query names no ENS name
 *  or the lookup did not answer (the browser then asks). */
export async function lookUpEnsOwner(q: string, baseUrl?: string, signal?: AbortSignal): Promise<EnsOwner | undefined> {
  const name = ensNameOf(q);
  if (!name) return undefined;
  const a = await lookUpEnsSearch(name, baseUrl, signal);
  if (a.failed) return undefined;
  return { name, address: a.address ? a.address.toLowerCase() : null };
}
