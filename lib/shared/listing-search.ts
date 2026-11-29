// The search box of a server-driven listing (ui-jobs 217). It takes a full
// holder address, an ENS name (resolved forward through this deployment's
// /api/ens/resolve), or, where the listing has one, a position id. Anything else names nothing the API filters
// by, and the page answers with no rows and a line saying what the box takes,
// rather than the whole listing as though the query had matched it.

export type ListingSearch =
  | { kind: "none" }
  | { kind: "address"; address: string }
  | { kind: "ens"; name: string }
  | { kind: "id"; id: string }
  | { kind: "unread" };

export function parseListingSearch(q: string, takesId: boolean): ListingSearch {
  const v = q.trim();
  if (!v) return { kind: "none" };
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return { kind: "address", address: v.toLowerCase() };
  if (v.toLowerCase().endsWith(".eth") && v.length > 4) return { kind: "ens", name: v };
  if (takesId && /^\d+$/.test(v)) return { kind: "id", id: v };
  return { kind: "unread" };
}

/** The line under an empty page when the query is one the box cannot read. */
export function listingSearchNote(q: string, takesId: boolean): string | null {
  if (parseListingSearch(q, takesId).kind !== "unread") return null;
  return takesId
    ? "Search takes a full address, an ENS name or a position id."
    : "Search takes a full address or an ENS name.";
}

/** The resolver route's rule (app/api/ens/resolve): a name under 7 characters
 *  ("ab.eth") is no .eth registration, so it is answered without asking. */
export const ENS_MIN_NAME_LENGTH = 7;

/** The line under an empty page for an ENS search, from what the resolver
 *  answered (ui-jobs 900): a name with no address says so; a lookup that did
 *  not answer says that instead. Null where the name resolved, or the query
 *  names no ENS name. */
export function ensSearchMissNote(q: string, answer: { address: string | null; failed?: boolean }): string | null {
  const s = parseListingSearch(q, false);
  if (s.kind !== "ens" || answer.address) return null;
  const name = s.name.toLowerCase();
  return answer.failed
    ? `The ENS lookup for ${name} did not answer. Try again shortly.`
    : `${name} resolves to no address.`;
}

/** Names the listing's own resolve answered with an address, in the browser,
 *  so a second lookup that does not answer draws no line (ui-jobs 900). */
const resolvedByListing = new Set<string>();

/** Note a name the listing's own resolve answered with an address (browser
 *  only), for a listing that resolves without resolveEnsViaApi (ui-jobs 906). */
export function markResolvedByListing(name: string): void {
  if (typeof window !== "undefined") resolvedByListing.add(name.toLowerCase());
}

/** The empty page's lookup for an ENS search (ui-jobs 900): asked `delayMs`
 *  after the name stops changing, the one in flight cancelled when it
 *  changes, and each answered name kept for the controller's life. `done`
 *  hears the line and the resolver's answer, and nothing from a cancelled
 *  lookup. A lookup that did not answer is not kept, so the next ask asks
 *  again. */
export function ensMissLookup(opts?: { delayMs?: number; look?: typeof lookUpEnsSearch }) {
  const delayMs = opts?.delayMs ?? 400;
  const look = opts?.look ?? lookUpEnsSearch;
  const memo = new Map<string, { note: string | null; answer: EnsAnswer }>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ctrl: AbortController | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    ctrl?.abort();
    ctrl = undefined;
  };
  const ask = (name: string, done: (note: string | null, answer: EnsAnswer) => void) => {
    cancel();
    const hit = memo.get(name);
    if (hit) return done(hit.note, hit.answer);
    timer = setTimeout(() => {
      timer = undefined;
      const c = new AbortController();
      ctrl = c;
      void look(name, undefined, c.signal).then((a) => {
        if (c.signal.aborted) return;
        const note = a.failed && resolvedByListing.has(name) ? null : ensSearchMissNote(name, a);
        if (!a.failed) memo.set(name, { note, answer: a });
        done(note, a);
      });
    }, delayMs);
  };
  return { ask, cancel };
}

/** What the resolver route answered for a name: its address, or null with
 *  `failed` where the route did not answer. */
export interface EnsAnswer {
  address: string | null;
  failed?: boolean;
}

/** Ask the resolver route about an ENS search: the address, or null with
 *  `failed` where the route did not answer. A name the route refuses for its
 *  length is answered here without a request. `headers` carry a server
 *  render's hop headers (the reader, a preview's bypass). */
export async function lookUpEnsSearch(
  name: string,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<EnsAnswer> {
  if (name.length < ENS_MIN_NAME_LENGTH) return { address: null };
  try {
    const res = await fetch(`${baseUrl ?? ""}/api/ens/resolve?name=${encodeURIComponent(name)}`, { signal, headers });
    if (res.status === 400) return { address: null };
    if (!res.ok) return { address: null, failed: true };
    const body = (await res.json()) as { address: string | null; failed?: boolean };
    return { address: body.address ?? null, failed: body.failed === true };
  } catch {
    return { address: null, failed: true };
  }
}

/** Forward-resolve an ENS name through this deployment's own resolver route.
 *  Best-effort: an unreachable resolver reads as "no address", which the caller
 *  turns into an empty page. `headers` as for lookUpEnsSearch. */
export async function resolveEnsViaApi(
  name: string,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<string | null> {
  try {
    const res = await fetch(`${baseUrl ?? ""}/api/ens/resolve?name=${encodeURIComponent(name)}`, {
      cache: "no-store",
      signal,
      headers,
    });
    if (!res.ok) return null;
    const { address } = (await res.json()) as { address: string | null };
    if (address) markResolvedByListing(name);
    return address ?? null;
  } catch {
    return null;
  }
}

/** One page for a search. The fetch params already carry an address or id the
 *  query names; an ENS name is resolved here and goes out as the owner, and a
 *  name that resolves to nothing, or a query the box cannot read, answers an
 *  empty page without a request. */
export async function searchedListingPage<P extends { owner?: string }, T>(
  q: string,
  takesId: boolean,
  params: P,
  run: (params: P) => Promise<{ data: T[]; total: number }>,
  baseUrl?: string,
  signal?: AbortSignal,
): Promise<{ data: T[]; total: number }> {
  const s = parseListingSearch(q, takesId);
  if (s.kind === "unread") return { data: [], total: 0 };
  if (s.kind === "ens") {
    const address = await resolveEnsViaApi(s.name, baseUrl, signal);
    if (!address) return { data: [], total: 0 };
    return run({ ...params, owner: address.toLowerCase() });
  }
  return run(params);
}
