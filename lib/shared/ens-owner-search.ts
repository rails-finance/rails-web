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
import type { StoredListingParams } from "./stored-listing";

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
/** Browser lookups still on the wire, so a second reader of the same name waits
 *  for the answer instead of asking again. */
const inflight = new Map<string, ReturnType<typeof lookUpEnsSearch>>();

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
    // A browser lookup already on the wire answers this reader too.
    const joined = browser ? inflight.get(name) : undefined;
    const asking = joined ?? lookUpEnsSearch(name, baseUrl, signal, headers);
    if (browser && !joined) {
      inflight.set(name, asking);
      const clear = () => inflight.get(name) === asking && inflight.delete(name);
      asking.then(clear, clear);
    }
    const a = await asking;
    if (a.failed) throw new EnsLookupFailed(name);
    address = a.address ? a.address.toLowerCase() : null;
    if (browser) remember(name, address);
  }
  // The empty page's second lookup (useEnsSearchMiss) then draws no failure
  // line for a name this resolve answered.
  if (address) markResolvedByListing(name);
  return address ? { ...filters, q: address } : null;
}

/** The address an ENS name resolves to, read in the browser from the answer the
 *  listing's fetch asked for (`resolveEnsQuery`): the memo, or that lookup
 *  once it lands, and it joins a lookup on the wire, so either reader may go first. Null for no
 *  address or a lookup that did not answer. */
export async function resolvedEnsAddress(name: string): Promise<string | null> {
  const key = name.toLowerCase();
  if (!ensNameOf(key)) return null;
  if (answered.has(key)) return answered.get(key) ?? null;
  try {
    return (await resolveEnsQuery({ q: key }))?.q ?? null;
  } catch {
    return null;
  }
}

/** A server render's hop for a listing fetch: this deployment's origin, the
 *  render's abort signal and its reader headers (a preview's bypass among
 *  them). The browser passes none. */
export interface ListingHop {
  baseUrl?: string;
  signal?: AbortSignal;
  headers?: HeadersInit;
}

/** A server listing's fetch params for its search: `toParams` read off the
 *  filters, with an ENS query resolved to its owner and sent as the family's
 *  `param` (wallet, owner, user). Null when the name resolves to no
 *  address, or `toParams` names a selection nothing can match, so the listing
 *  answers an empty page without asking its index; throws EnsLookupFailed when
 *  the lookup did not answer. The lookup rides `hop`, so a server render asks
 *  through its origin with its headers. Any other query reaches `toParams`
 *  as typed. */
export async function ownerSearchParams<F extends { q: string }, P extends object>(
  filters: F,
  param: keyof P,
  toParams: (filters: F) => P | null,
  hop: ListingHop = {},
): Promise<P | null> {
  const resolved = await resolveEnsQuery(filters, hop.baseUrl, hop.signal, hop.headers);
  if (!resolved) return null;
  const params = toParams(resolved);
  if (params && resolved !== filters) (params as Record<keyof P, unknown>)[param] = resolved.q;
  return params;
}

/** The page fetch and the editors' draft count ("Show N", one row asked) for
 *  a server listing whose search box takes an owner, built on
 *  ownerSearchParams. `fetch` is the family's positions fetch; `read` takes
 *  its rows and total out of the response. */
export function ownerSearchFetch<
  F extends { q: string },
  P extends ListingHop & StoredListingParams & { limit?: number; offset?: number },
  R,
  T,
>(cfg: {
  param: keyof P;
  /** The listing shows stored values only: its pages ask for them, and its
   *  draft count for the total alone. */
  stored?: true;
  toParams: (filters: F, page: number) => P;
  fetch: (params: P) => Promise<R>;
  read: (response: R) => { data: T[]; total: number; note?: string };
}) {
  return {
    async fetchPage(
      filters: F,
      page: number,
      baseUrl?: string,
      signal?: AbortSignal,
      headers?: HeadersInit,
    ): Promise<{ data: T[]; total: number; note?: string }> {
      const hop = { baseUrl, signal, headers };
      const params = await ownerSearchParams(filters, cfg.param, (f) => cfg.toParams(f, page), hop);
      if (!params) return { data: [], total: 0 };
      return cfg.read(await cfg.fetch({ ...params, ...hop, ...(cfg.stored ? { stored: true } : {}) }));
    },
    async count(filters: F): Promise<number> {
      const params = await ownerSearchParams(filters, cfg.param, (f) => ({
        ...cfg.toParams(f, 1),
        limit: 1,
        offset: 0,
        ...(cfg.stored ? { stored: true, countOnly: true } : {}),
      }));
      if (!params) return 0;
      return cfg.read(await cfg.fetch(params)).total;
    },
  };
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
