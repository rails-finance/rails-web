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
  markResolvedByListing,
  parseListingSearch,
} from "./listing-search";

/** A lookup that did not answer, for a server listing: the fetch rejects, so a
 *  server render falls back to the browser's fetch and the browser draws the
 *  ENS lookup's failure line with its retry (`EnsLookupNotice`), not the
 *  index's, since the index was not asked. */
export class EnsLookupFailed extends Error {
  constructor(readonly ensName: string) {
    super(`The ENS lookup for ${ensName} did not answer`);
    this.name = "EnsLookupFailed";
  }
}

/** The name whose lookup a listing's fetch failed on, or null for any other
 *  failure (which the index notice words). */
export function ensLookupFailedName(err: unknown): string | null {
  return err instanceof EnsLookupFailed ? err.ensName : null;
}

/** Answered names in the browser, the last ENS_QUERY_MEMO of them, so a page
 *  change, a facet toggle or a draft count does not resolve the name again.
 *  A failed lookup is never kept. The server asks once per render. */
const ENS_QUERY_MEMO = 50;
const answered = new Map<string, string | null>();

function remember(name: string, address: string | null) {
  answered.delete(name);
  answered.set(name, address);
  if (answered.size > ENS_QUERY_MEMO) answered.delete(answered.keys().next().value as string);
}

/** The filters with an ENS query replaced by the address it resolves to.
 *  Null when the name resolves to nothing; throws EnsLookupFailed when the
 *  lookup did not answer. Any other query is returned as is. `headers` are a
 *  server render's hop headers. */
export async function resolveEnsQuery<F extends { q: string }>(
  filters: F,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<F | null> {
  const name = ensNameOf(filters.q);
  if (!name) return filters;
  const browser = typeof window !== "undefined";
  let address: string | null | undefined = browser ? answered.get(name) : undefined;
  if (address === undefined) {
    const a = await lookUpEnsSearch(name, baseUrl, signal, headers);
    if (a.failed) throw new EnsLookupFailed(name);
    address = a.address ? a.address.toLowerCase() : null;
    if (browser) remember(name, address);
  }
  // The empty page's second lookup (useEnsSearchMiss) then draws no failure
  // line for a name this resolve answered.
  if (address) markResolvedByListing(name);
  return address ? { ...filters, q: address } : null;
}

/** What the resolver answered for one name: its address, null for none,
 *  `failed` where the lookup did not answer, and `retried` where that failure
 *  came on ensOwnerLookup's one retry. */
export interface EnsOwner {
  name: string;
  address: string | null;
  failed?: boolean;
  retried?: boolean;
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
  if (f || !owner) return { match: f, pending: false, note: null };
  // A first failure has a retry behind it, so its line says to try again; the
  // failure after that retry says only that the lookup did not answer.
  const note =
    owner.failed && owner.retried
      ? `The ENS lookup for ${owner.name} did not answer.`
      : ensSearchMissNote(filters.q, owner);
  return { match: f, pending: false, note };
}

/** A memory listing's draft count for the editors' "Show {n}": the rows the
 *  gate's filters match, or a rejection (the editors read "Apply") while the
 *  name resolves or after its lookup failed, since no count is known then. */
export function memoryDraftCount<F extends { q: string }>(
  draft: F,
  ownerSearch: boolean,
  owner: EnsOwner | undefined,
  count: (filters: F) => number,
): number | Promise<number> {
  const gate = memoryOwnerGate(draft, ownerSearch, owner);
  if (gate.pending || (!gate.match && owner?.failed)) {
    return Promise.reject(new EnsLookupFailed(ensNameOf(draft.q) ?? draft.q));
  }
  return gate.match ? count(gate.match) : 0;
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
        const failed = a.failed ? { failed: true, ...(retried ? { retried: true } : {}) } : {};
        done({ name, address: a.address ? a.address.toLowerCase() : null, ...failed });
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
export async function lookUpEnsOwner(
  q: string,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<EnsOwner | undefined> {
  const name = ensNameOf(q);
  if (!name) return undefined;
  const a = await lookUpEnsSearch(name, baseUrl, signal, headers);
  if (a.failed) return undefined;
  return { name, address: a.address ? a.address.toLowerCase() : null };
}
