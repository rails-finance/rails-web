"use client";

// ChainTruthListingPage — the single driver for EVERY chain-state position
// listing. A protocol's page.tsx becomes a config: the presentation (title /
// card / href) plus one `strategy` that says how the data is filtered:
//
//   • memoryStrategy — fetch the whole set once, filter + sort in the browser
//     (applyListFilter). Right for the small protocols (Morpho / Maker / PWN /
//     Liquity V1) where one indexed query returns everything.
//   • serverStrategy — page against the backend: the URL-backed selection maps
//     onto fetch params and rails-server does the filter / sort / offset. Right
//     for the large ones (Spark / Compound / Aave V3).
//
// Both render the same <ChainTruthListing> shell + <ListToolbar>, so the whole
// tier is one shape. The URL is the source of truth (shareable); this owns the
// decode / encode, the fetch lifecycle, the debounced search, and — for the
// server strategy — pagination. There is exactly ONE copy of this wiring, so the
// facets, sort and search can't drift or go missing per protocol.

import { isTableLayout, layoutKey } from "@/lib/shared/listing-layout";
import { listingSearchNote } from "@/lib/shared/listing-search";
import { useEnsSearchMiss } from "@/components/shared/use-ens-search-miss";
import { useEnsOwner } from "@/components/shared/use-ens-owner";
import { ensLookupFailedName, memoryDraftCount, memoryOwnerGate, type EnsOwner } from "@/lib/shared/ens-owner-search";
import { EnsLookupNotice } from "@/components/shared/index-notice";
import { useRouter } from "next/navigation";
import { walletSearchHref } from "@/lib/wallet/wallet-filters";
import { featureOn, type Feature } from "@/lib/shared/feature-off";
import { startNavigationProgress } from "@/components/nav/navigation-progress";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChainTruthListing, ListingUnavailable } from "@/components/shared/chain-truth-listing";
import type { SortOption } from "@/components/shared/filter-bar/sort-control";
import {
  applyListFilter,
  decodeListFilters,
  encodeListFilters,
  listKey,
  type ApplyConfig,
  type BaseListFilters,
  type ListDimension,
  type SerializableDimension,
} from "@/lib/shared/list-filter";
import { protocolForHref, protocolForPathname } from "@/lib/shared/protocols";
import { useAssetScope } from "@/lib/shared/asset-scope";
import { rowAssetKeys } from "@/lib/shared/focus-row-keys";
import { FocusCountNote, FocusLockChip } from "@/components/shared/asset-scope-note";
import { CHAINS } from "@/lib/shared/chains";
import { useUrlSearchParams, notifyUrlChanged } from "@/lib/shared/use-url-search-params";

/** In-memory strategy: fetch everything once, filter + sort client-side. */
export interface MemoryStrategy<T, F extends BaseListFilters> {
  kind: "memory";
  /** Pull the full set (one indexed query). */
  fetchAll: () => Promise<T[]>;
  /** Registry, keyed off the fetched rows (asset facets derive their options). */
  dimensions: (rows: T[]) => ListDimension<F, T>[];
  /** Search predicate + sort accessors. */
  apply: ApplyConfig<T>;
  /** An ENS name in the search resolves to its owner's address before the
   *  in-memory match, which then runs on the address (ui-jobs 906); the rows
   *  wait while the name resolves, and a name with no address matches none.
   *  The predicate must match a row's owner by address. */
  ownerSearch?: boolean;
}

/** Server strategy: page against the backend on every selection / page change.
 *  `Ext` is the optional async external state (default none) — see the dynamic
 *  dimensions seam below; a static listing leaves it `undefined`. */
export interface ServerStrategy<T, F extends BaseListFilters, Ext = undefined> {
  kind: "server";
  /** Registry. Static array for a fixed-column listing; or a function of the
   *  live `(filters, ext)` for a listing whose facet OPTIONS depend on the
   *  selection or on external state (e.g. Aave V4: spoke options scoped to the
   *  chosen hubs, supply/borrow options from the fetched asset universe). Only a
   *  dimension's `options` may vary — its `param` / `get` / `set` (the URL codec)
   *  must not, so decode / encode / keying stay well-defined. `ext` is undefined
   *  when the driver builds the codec dims (first render, server render
   *  included), before any external state exists, so a builder must accept it. */
  dimensions: SerializableDimension<F>[] | ((filters: F, ext: Ext | undefined) => SerializableDimension<F>[]);
  /** Map the selection + page onto a backend fetch; returns the slice + total. */
  fetchPage: (filters: F, page: number) => Promise<{ data: T[]; total: number }>;
  /** The total a staged selection would give, for the editors' "Show {n}"
   *  (ui-jobs 801), read with no effect on the page. Unset, the driver reads
   *  `fetchPage(draft, 1).total`, so a `fetchPage` that writes page state (a
   *  census line, an overlay's block, a cut) gives its own reader here, or
   *  `false` for an "Apply" button and no read. */
  countDraft?: ((filters: F) => Promise<number>) | false;
  itemsPerPage: number;
  /** The listing's search box reads an address, an ENS name and, where
   *  `takesId`, a position id (lib/shared/listing-search.ts): a query it cannot
   *  read answers an empty page with a line saying what the box takes. */
  search?: { takesId: boolean };
  /** Opt-in async external state, keyed off the filters — the driver calls this
   *  as a hook (unconditionally, so it must obey the rules of hooks). Aave V4
   *  uses it to fetch the asset universe scoped to the selected market. Omit for
   *  a static-dimension listing (the whole Tier-1 roster does). */
  useExternalState?: (filters: F) => Ext;
  /** Opt-in prune hook: given the live filters + external state, return a pruned
   *  filter set when a selection has fallen out of scope (e.g. a supply asset
   *  that isn't in the loaded universe for the selected market), else null. The
   *  driver pushes the pruned filters (resetting to page 1). Omit for none. */
  reconcile?: (filters: F, ext: Ext) => F | null;
}

export type ListingStrategy<T, F extends BaseListFilters, Ext = undefined> =
  | MemoryStrategy<T, F>
  | ServerStrategy<T, F, Ext>;

/** A hook returning no external state — the driver calls this in place of a
 *  strategy's `useExternalState` when none is supplied, so the hook count stays
 *  constant across renders (rules of hooks) for the static-dimension listings. */
function useNoExternalState(): undefined {
  return undefined;
}

/** Brand an in-memory strategy (keeps the call site's inference tidy). */
export function memoryStrategy<T, F extends BaseListFilters>(
  s: Omit<MemoryStrategy<T, F>, "kind">,
): MemoryStrategy<T, F> {
  return { kind: "memory", ...s };
}

/** Brand a server-driven strategy. */
export function serverStrategy<T, F extends BaseListFilters, Ext = undefined>(
  s: Omit<ServerStrategy<T, F, Ext>, "kind">,
): ServerStrategy<T, F, Ext> {
  return { kind: "server", ...s };
}

/** The listing drawn as one table (`?layout=table`), beside its cards. A table
 *  row states less than a card, so it brings its own page size and a fetch that
 *  asks for no more than the row draws. */
export interface ListingTableView<T, F extends BaseListFilters> {
  itemsPerPage: number;
  fetchPage: (filters: F, page: number) => Promise<{ data: T[]; total: number }>;
  renderRows: (items: T[]) => ReactNode;
}

export interface ChainTruthListingPageProps<T, F extends BaseListFilters, Ext = undefined> {
  /** Page heading, e.g. "SparkLend Positions" — or read from the selection,
   *  where the resting view lists a subset the heading should name. */
  title: string | ((filters: F) => string);
  /** Noun for the loading / empty / pagination states, e.g. "positions". */
  noun: string;
  /** Route this listing lives at, e.g. "/ethereum/spark" — URL updates push here. */
  basePath: string;
  /** The clean (no-chip) default selection. */
  defaults: F;
  /** Static menu, or a function of the live filters when the offered sorts
   *  depend on the selection (e.g. Morpho Base: Debt/Collateral only appear
   *  once the loan-token facet has narrowed to one address). */
  sortOptions: SortOption[] | ((f: F) => SortOption[]);
  searchPlaceholder?: string;
  /** False: no search box, for a page that names its subject (the wallet
   *  page's protocol listing, ui-jobs 738). */
  search?: boolean;
  /** The wallet page's protocol slug, on a family whose listings send a
   *  search by a whole address or an ENS name to /wallet/<wallet>?protocol=
   *  (`WALLET_SEARCH_FAMILIES`, ui-jobs 738); the box keeps searching the
   *  family's identifiers (S11). `{ off }` where the family's listing
   *  searches its own rows only so far, `{ none }` where the surface has
   *  none by design (row 3.80), each with why. */
  walletSearch: Feature<string>;
  renderCard: (item: T) => ReactNode;
  hrefFor: (item: T) => string;
  keyFor: (item: T) => string;
  /** How the data is filtered — memory (client-side) or server (paged). */
  strategy: ListingStrategy<T, F, Ext>;
  /** Offer the listing as a table too, with a Cards / Table switch over the
   *  toolbar. Server tier only. */
  table?: ListingTableView<T, F>;
  /** SSR first paint: the rows the server rendered (memory = the full set; server
   *  = the page slice). When present, the client seeds from them instead of
   *  showing a skeleton + fetching. Omit for a pure client-fetch listing. */
  initialItems?: T[];
  /** SSR total for the server tier (ignored by the memory tier). */
  initialTotal?: number;
  /** listKey() of the URL the server rendered `initialItems` for. On the server
   *  tier, the client skips its first fetch when the mount URL's key matches. */
  initialKey?: string;
  /** The URL query string the server rendered with (e.g. `sp.toString()`), seeding
   *  the first paint so SSR + hydration agree before the client syncs to the live
   *  URL. Omit for a client-only listing (first paint reads no filters). */
  initialSearch?: string;
  /** Memory tier with `ownerSearch`: the server render's resolver answer for
   *  an ENS name in the seeded URL, so the first paint is already narrowed to
   *  its owner (`lookUpEnsOwner`). */
  initialEnsOwner?: EnsOwner;
  /** Render a bespoke failure state for a fetch rejection that means something
   *  more than "unreachable" (a gate statement); the shell renders the returned
   *  node in place of the row column. Return null, or omit the prop, for the
   *  shared <ListingUnavailable> with a retry, so a down backend never
   *  masquerades as "no {noun} captured yet.". */
  renderError?: (error: unknown) => ReactNode | null;
  /** Fired (in an effect) whenever the decoded selection changes, with the live
   *  filters. Lets a config run identity side effects — e.g. push the searched
   *  wallet into the wallet context (+ resolve its ENS for the header pill) —
   *  without re-implementing the URL decode the driver already owns. Read via a
   *  ref, so an inline closure won't re-fire it. Omit (every Tier-1 config does)
   *  for no side effect. */
  onFilters?: (filters: F) => void;
  /** Opt-in slot rendered between the header block and the toolbar — e.g. a
   *  protocol-level stats band. Passed through to the presentation shell. */
  headerExtra?: ReactNode;
  /** In place of the rail header's head stamp: a stamp for a listing whose
   *  rows come from a read behind the head (Aave V3's refresh, ui-jobs 806). */
  stamp?: ReactNode;
  /** Opt-in slot rendered ABOVE the row column, fed with the rows the page is
   *  showing — the holder strip a wallet search draws over its own positions
   *  (`components/shared/holder-strip.tsx`). Called with the displayed rows,
   *  the result-set total and the decoded selection, so the config can decide
   *  whether this view is a holder's whole set at all; return null for every
   *  other view. The shell draws it inside the dimmed column (it states
   *  figures summed from the rows) and outside their `viewKey` re-mount (a
   *  page or sort change must not replay the fade on a band that did not change).
   *  Every other listing passes nothing. */
  renderAbove?: (ctx: { items: T[]; total: number; filters: F }) => ReactNode;
  /** Opt-in slot under the rows and their pagination, given the decoded
   *  selection: the wallet's positions of the protocol's other kinds on a
   *  listing searched by wallet (`components/shared/holder-kinds.tsx`). */
  renderBelow?: (filters: F) => ReactNode;
  /** A section listing's identity line (mark + word) above the h1 — for a
   *  route with no roster entry, where no RailHeader can be derived. Passed
   *  through to the presentation shell. */
  identity?: ReactNode;
  /** Send `title` to an sr-only h1 the way a protocol listing's is, for a
   *  section whose `identity` is a whole rail header rather than an eyebrow.
   *  Passed through to the presentation shell; ignored without `identity`. */
  titleHidden?: boolean;
  /** The title's heading level — "h2" under another page's h1. Passed through
   *  to the presentation shell. */
  titleAs?: "h1" | "h2";
  /** Server tier: the count line's noun and note for the live selection, where
   *  a default filter narrows the set without drawing a chip. */
  countLine?: (filters: F) => { noun?: string; note?: string } | null;
  /** Opt-in line under the empty state for the live selection; null for none. */
  emptyNote?: (filters: F) => ReactNode | null;
  /** A locked chip drawn first in the chip row (AIM's, ui-jobs 557). */
  chipsLead?: ReactNode;
  /** In place of the result count at the chip row's end, given the count. */
  countNode?: (total: number) => ReactNode;
  /** Focus mode (ui-jobs 557): by default the shell keeps the rows that touch
   *  the focus, each row's keys read from the row on the explorer's chain
   *  (lib/shared/focus-row-keys.ts), with the locked chip and a count that says
   *  what it hid. A paged listing judges only the page it holds, and says so.
   *  `keysOf` where a row's keys need more than that; `false` where the config
   *  applies Focus itself (Morpho Ethereum asks the server). */
  focus?: false | { keysOf?: (item: T) => string[]; noun?: [string, string] };
}

/** Cards or Table, over the toolbar of a listing that offers both. */
function LayoutSwitch({ table, onChange }: { table: boolean; onChange: (table: boolean) => void }) {
  return (
    <div className="mb-3 flex justify-end gap-1" role="group" aria-label="Layout" data-layout-switch="">
      {[false, true].map((t) => (
        <button
          key={String(t)}
          type="button"
          aria-pressed={t === table}
          onClick={() => t !== table && onChange(t)}
          className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold focus-ring ${
            t === table ? "bg-rb-200 text-foreground dark:bg-white/8" : "text-rb-500 hover:text-foreground"
          }`}
        >
          {t ? "Table" : "Cards"}
        </button>
      ))}
    </div>
  );
}

/** The chain a listing's route sits on: its explorer's, else its first segment's. */
function chainOfBase(basePath: string): number | null {
  const entry = protocolForPathname(basePath);
  if (entry) return entry.chainId;
  const slug = basePath.split("/")[1];
  const hit = Object.values(CHAINS).find((c) => c.slug === slug);
  return hit ? hit.id : null;
}

export function ChainTruthListingPage<T, F extends BaseListFilters, Ext = undefined>({
  title,
  noun,
  basePath,
  defaults,
  sortOptions,
  searchPlaceholder,
  search,
  walletSearch: walletSearchFeature,
  renderCard,
  hrefFor,
  keyFor,
  strategy: givenStrategy,
  table,
  initialItems,
  initialTotal,
  initialKey,
  initialSearch,
  initialEnsOwner,
  renderError,
  onFilters,
  headerExtra,
  stamp,
  renderAbove,
  renderBelow,
  identity,
  titleHidden,
  titleAs,
  countLine,
  emptyNote,
  chipsLead,
  countNode,
  focus,
}: ChainTruthListingPageProps<T, F, Ext>) {
  const walletSearch = featureOn(walletSearchFeature);
  const searchParams = useUrlSearchParams(initialSearch ?? "");
  const asTable = table != null && givenStrategy.kind === "server" && isTableLayout(searchParams);
  const strategy: ListingStrategy<T, F, Ext> =
    asTable && givenStrategy.kind === "server"
      ? { ...givenStrategy, itemsPerPage: table.itemsPerPage, fetchPage: table.fetchPage }
      : givenStrategy;

  // The strategy object is rebuilt each render at the call site; keep a ref so the
  // fetch effects can read the latest without churning on its identity.
  const strategyRef = useRef(strategy);
  strategyRef.current = strategy;

  // Rows the strategy produced: the full set (memory) or the current page slice
  // (server). Server dimensions are static, so cache them once; memory dimensions
  // derive their options from the fetched rows, so recompute when those change.
  // Seed from the SSR first paint when present, so there's no skeleton + refetch.
  const seeded = initialItems != null;
  const [fetched, setFetched] = useState<T[]>(initialItems ?? []);
  const [total, setTotal] = useState(initialTotal ?? 0);
  const [loading, setLoading] = useState(!seeded);
  const [refreshing, setRefreshing] = useState(false);
  // Last fetch rejection — surfaced as <ListingUnavailable> (or the config's
  // `renderError`) in place of the row column, so a down backend never reads as
  // an empty index. Cleared when a fetch is (re)attempted and when one lands, so
  // it tracks the current view — a recovered refetch drops it and shows rows.
  const [error, setError] = useState<unknown>(null);
  // Bumped by the failure state's Retry — both fetch effects key on it, so a
  // bump re-runs whichever fetch this listing's tier uses, in place.
  const [retryTick, setRetryTick] = useState(0);
  const retry = useCallback(() => setRetryTick((t) => t + 1), []);

  // Identity of the currently-DISPLAYED result set, keyed to drive the shell's
  // entrance fade (it replays whenever this changes). The memory tier re-keys
  // synchronously off the selection (data is already in the browser); the server
  // tier re-keys only once its fetch lands, so the fade tracks real rows and
  // not the in-flight click. Search text is excluded so live typing filters in
  // place rather than replaying the fade on every keystroke.
  const [serverViewKey, setServerViewKey] = useState<string>(initialKey ?? "");

  // First-mount skips: the SSR data already covers this URL, so don't re-fetch it.
  // Memory: seeded = the whole set is here, never re-fetch on mount. Server: skip
  // only when the mount URL's key matches what the server rendered.
  const skipInitialFetchAll = useRef(strategy.kind === "memory" && seeded);
  const skipFirstServerFetch = useRef(strategy.kind === "server" && seeded);

  // Codec dims — the param / get / set the URL round-trips through. Deliberately
  // options-INDEPENDENT: a dynamic strategy's options may vary with the selection
  // or external state, but the codec fields must not, so decode / encode / listKey
  // all use these. Static server array → itself; dynamic fn → evaluated once with
  // the defaults + no external state (its codec is identical to any other input).
  // Server codec dims are cached in a ref so their identity stays STABLE across
  // page fetches: a dynamic builder returns a fresh array each call, and if `dims`
  // re-derived on every `setFetched` then `filters` would re-derive too and the
  // fetch effect (keyed on `filters`) would loop. Memory tier derives from rows.
  const serverCodecDimsRef = useRef<SerializableDimension<F>[] | null>(null);
  const dims = useMemo<SerializableDimension<F>[]>(() => {
    const s = strategyRef.current;
    if (s.kind === "memory") return s.dimensions(fetched);
    if (serverCodecDimsRef.current === null) {
      serverCodecDimsRef.current =
        typeof s.dimensions === "function" ? s.dimensions(defaults, undefined) : s.dimensions;
    }
    return serverCodecDimsRef.current;
  }, [fetched, defaults]);

  const filters = useMemo(
    () => decodeListFilters(dims, new URLSearchParams(searchParams.toString()), defaults),
    [dims, searchParams, defaults],
  );
  const page = useMemo(() => Math.max(1, Number(searchParams.get("page")) || 1), [searchParams]);

  // Memory tier, opt-in: the owner an ENS search names, resolved before the
  // in-memory match (ui-jobs 906).
  const ownerSearch = strategy.kind === "memory" && strategy.ownerSearch === true;
  const ensOwner = useEnsOwner(filters.q, ownerSearch, initialEnsOwner);
  const ensOwnerRef = useRef(ensOwner);
  ensOwnerRef.current = ensOwner;

  // External state seam (opt-in, server tier): a config-supplied hook, keyed off
  // the filters (Aave V4's asset universe scoped to the selected market). Called
  // via a stable no-op default so the hook count never changes across renders —
  // a given listing always has, or always lacks, this hook.
  const externalHook =
    strategy.kind === "server" && strategy.useExternalState ? strategy.useExternalState : useNoExternalState;
  // eslint-disable-next-line react-hooks/rules-of-hooks -- externalHook is invariant per listing (see above)
  const externalState = externalHook(filters) as Ext;

  // Render dims — the same codec, but with OPTIONS resolved against the live
  // filters + external state (hub→spoke scoping, the asset universe). Equal to
  // `dims` for a static listing; only the toolbar/chips read these.
  const renderDims = useMemo<SerializableDimension<F>[]>(() => {
    const s = strategyRef.current;
    if (s.kind === "memory") return s.dimensions(fetched);
    return typeof s.dimensions === "function" ? s.dimensions(filters, externalState) : s.dimensions;
  }, [fetched, filters, externalState]);

  // Identity side-effect seam (opt-in). Fire the config's callback with the live
  // filters whenever the selection changes — via a ref so an inline closure at
  // the call site doesn't re-fire it every render (only a real filter change
  // does). Tier-1 configs pass nothing, so this is a no-op there.
  const onFiltersRef = useRef(onFilters);
  onFiltersRef.current = onFilters;
  useEffect(() => {
    onFiltersRef.current?.(filters);
  }, [filters]);

  // Memory: fetch the full set once (unless SSR already seeded it).
  useEffect(() => {
    if (strategyRef.current.kind !== "memory") return;
    if (skipInitialFetchAll.current) {
      skipInitialFetchAll.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    strategyRef.current
      .fetchAll()
      .then((all) => {
        if (!cancelled) setFetched(all);
      })
      .catch((err) => {
        if (!cancelled) {
          setFetched([]);
          setError(err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [strategy.kind, retryTick]);

  // Server: fetch the current slice on every selection / page change. Skip the
  // very first fetch when the SSR'd rows already cover this URL (key match).
  useEffect(() => {
    if (strategyRef.current.kind !== "server") return;
    if (skipFirstServerFetch.current) {
      skipFirstServerFetch.current = false;
      if (initialKey != null && layoutKey(listKey(dims, filters, defaults, page), asTable) === initialKey) return;
    }
    let cancelled = false;
    setRefreshing(true);
    setError(null);
    strategyRef.current
      .fetchPage(filters, page)
      .then((res) => {
        if (cancelled) return;
        setFetched(res.data);
        setTotal(res.total);
        setServerViewKey(layoutKey(listKey(dims, filters, defaults, page), asTable));
      })
      .catch((err) => {
        if (cancelled) return;
        setFetched([]);
        setTotal(0);
        setError(err);
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        setRefreshing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [strategy.kind, filters, page, retryTick, asTable]);

  const router = useRouter();
  const pushFilters = useCallback(
    (next: F, nextPage: number, tableNext: boolean = asTable) => {
      // A wallet named in the search opens the wallet page.
      const wallet = walletSearchHref(walletSearch, next.q, !protocolForHref(basePath)?.unlaunched);
      if (wallet) {
        // The wallet page reads for up to its 8 s budget: the bar says so.
        startNavigationProgress(wallet);
        router.push(wallet);
        return;
      }
      const qs = encodeListFilters(dims, next, defaults);
      if (nextPage > 1) qs.set("page", String(nextPage));
      if (tableNext) qs.set("layout", "table");
      const s = qs.toString().replace(/%2C/gi, ",");
      const url = s ? `${basePath}?${s}` : basePath;
      // Update the URL on the CLIENT (History API) instead of router.push. The
      // browser already holds the data — the memory tier re-filters in place and
      // the server tier re-fetches via the effect below — so a soft navigation
      // would only re-run this route's `force-dynamic` server fetch on every
      // toggle: the long "nothing is happening" pause before the list swaps. The
      // History API keeps the URL shareable + back-button-correct (Next syncs
      // useSearchParams to pushState) while staying entirely on the client, so a
      // facet click registers immediately. Dim the server tier the instant it's
      // clicked (its rows re-fetch); the memory tier needs no dim — it re-filters
      // and replays the fade synchronously.
      if (strategyRef.current.kind === "server") setRefreshing(true);
      window.history.pushState(null, "", url);
      // pushState doesn't fire popstate; nudge useUrlSearchParams to re-read.
      notifyUrlChanged();
    },
    [dims, defaults, basePath, walletSearch, router, asTable],
  );

  // Reconcile seam (opt-in, server tier): once the external state resolves, drop
  // any selection that has fallen out of scope (e.g. a supply asset absent from
  // the loaded universe for the chosen market) and push the pruned filters. The
  // hook is idempotent — after the prune lands, the next run returns null — so
  // this converges rather than looping. Reset to page 1 (the pruned view is a new
  // result set). Tier-1 configs supply no `reconcile`, so this is a no-op there.
  useEffect(() => {
    const s = strategyRef.current;
    if (s.kind !== "server" || !s.reconcile) return;
    const pruned = s.reconcile(filters, externalState);
    if (pruned) pushFilters(pruned, 1);
  }, [filters, externalState, pushFilters]);

  // Search draft: on the server tier the query is a fetch param, so debounce the
  // push (no per-keystroke fetch); on the memory tier it's an in-memory predicate,
  // so apply it immediately (the current behaviour).
  const [qDraft, setQDraft] = useState(filters.q);
  useEffect(() => {
    setQDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (strategy.kind !== "server") return;
    if (qDraft === filters.q) return;
    const t = setTimeout(() => pushFilters({ ...filters, q: qDraft }, 1), 300);
    return () => clearTimeout(t);
  }, [qDraft, filters, pushFilters, strategy.kind]);

  const onChange = (next: F) => {
    // The toolbar's current q is the draft (below), so a text change is one where
    // next.q differs from the draft — NOT from the committed filters.q (which may
    // still be catching up mid-debounce). Anything else is a facet / sort change.
    if (next.q !== qDraft) {
      setQDraft(next.q);
      if (strategy.kind === "memory") pushFilters({ ...filters, q: next.q }, 1);
      return; // server: the debounce effect above pushes
    }
    // Facet / sort change: carry the (possibly still-draft) q so a pending search
    // isn't dropped, and land on page 1.
    pushFilters(next, 1);
  };

  // The memory tier's match: the filters, or for an `ownerSearch` listing the
  // ENS name's owner address, none while it resolves (lib/shared/ens-owner-search.ts).
  const gate = useMemo(() => memoryOwnerGate(filters, ownerSearch, ensOwner), [filters, ownerSearch, ensOwner]);
  const visible = useMemo<T[]>(() => {
    const s = strategyRef.current;
    if (s.kind === "memory") {
      return gate.match ? applyListFilter(fetched, s.dimensions(fetched), gate.match, s.apply) : [];
    }
    return fetched;
  }, [fetched, gate]);
  const shownLoading = loading || gate.pending;

  // Cascade key. Memory: synchronous off the selection (q stripped so search
  // filters in place). Server: the key set when the last fetch landed.
  const memoryViewKey = useMemo(
    () => listKey(dims, { ...filters, q: "" }, defaults, page),
    [dims, filters, defaults, page],
  );
  const viewKey = strategy.kind === "server" ? serverViewKey : memoryViewKey;

  // A staged selection's count, for the editors' "Show {n}" (ui-jobs 801): the
  // in-memory rows filtered, or a server listing's total for the draft, one
  // read per settled edit (the editors wait COUNT_DELAY_MS). None where the
  // strategy rules it out (`countDraft: false`): the editors read "Apply".
  const countFor =
    strategy.kind === "server" && strategy.countDraft === false
      ? undefined
      : (draft: F): number | Promise<number> => {
          const s = strategyRef.current;
          if (s.kind === "memory") {
            return memoryDraftCount(
              draft,
              s.ownerSearch === true,
              ensOwnerRef.current,
              (f) => applyListFilter(fetched, s.dimensions(fetched), f, s.apply).length,
            );
          }
          return s.countDraft ? s.countDraft(draft) : s.fetchPage(draft, 1).then((res) => res.total);
        };

  const line = countLine?.(filters) ?? null;
  const pagination =
    strategy.kind === "server"
      ? {
          countNoun: line?.noun,
          countNote: line?.note,
          currentPage: page,
          totalPages: Math.max(1, Math.ceil(total / strategy.itemsPerPage)),
          totalCount: total,
          itemsPerPage: strategy.itemsPerPage,
          onPageChange: (p: number) => {
            pushFilters(filters, p);
            // router.push scrolled to top on navigation; the History API doesn't.
            // Keep that jump for page changes (the new slice reads from the top);
            // a facet toggle deliberately stays put so the list updates in place.
            if (typeof window !== "undefined") window.scrollTo({ top: 0 });
          },
        }
      : undefined;

  // The row-column band (opt-in): the config decides, from the rows + total +
  // selection, whether this view is a holder's own set and what the band says.
  // The memory tier has no server total, so it is handed the row count it
  // rendered — which for that tier IS the whole set.

  // Focus (ui-jobs 557): the rows that touch the focus, unless the config
  // applies it itself.
  const scope = useAssetScope();
  const [focusPeek, setFocusPeek] = useState(false);
  const focusChain = chainOfBase(basePath);
  const focusing = focus !== false && scope.on && focusChain != null;
  const keysOf = (focus && focus.keysOf) || ((r: T) => rowAssetKeys(r, focusChain ?? 1));
  const shown = useMemo<T[]>(
    () => (focusing && !focusPeek ? visible.filter((r) => scope.matches(keysOf(r), focusChain ?? undefined)) : visible),
    // keysOf is a pure accessor of the row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible, focusing, focusPeek, scope.matches, focusChain],
  );
  const pagedFocus = strategy.kind === "server";
  const focusNoun: [string, string] = (focus && focus.noun) || [noun.replace(/s$/, ""), noun];
  const focusCount = focusing
    ? () => (
        <FocusCountNote
          shown={shown.length}
          total={visible.length}
          noun={focusNoun}
          peek={focusPeek}
          setPeek={setFocusPeek}
          page={pagedFocus && total > visible.length}
        />
      )
    : undefined;

  // An ENS search whose page came back empty: say when the name has no address.
  // An `ownerSearch` listing says it from its own lookup's answer.
  const emptyNow = !shownLoading && !refreshing && error == null && shown.length === 0;
  const ensMissSeparate = useEnsSearchMiss(filters.q, !ownerSearch && emptyNow);
  const ensMiss = ownerSearch ? (emptyNow ? gate.note : null) : ensMissSeparate;

  // A failed ENS lookup asked no index, so it says so rather than the index notice.
  const ensFailedName = ensLookupFailedName(error);
  const errorNode =
    ensFailedName != null ? (
      <EnsLookupNotice name={ensFailedName} onRetry={retry} />
    ) : (
      (renderError?.(error) ?? <ListingUnavailable onRetry={retry} />)
    );

  const above = renderAbove
    ? renderAbove({ items: shown, total: strategy.kind === "server" ? total : shown.length, filters })
    : undefined;

  // The listing's route already names the protocol — resolve it from `basePath`
  // so the shared header can show its "Protocol information" line without
  // every config having to pass a redundant protocol id.
  const directoryEntry = protocolForHref(basePath);

  return (
    <div data-scope-list="" {...(scope.ready ? { "data-scope-ready": "" } : {})}>
      <ChainTruthListing<T, F>
        title={typeof title === "function" ? title(filters) : title}
        protocol={directoryEntry}
        headerExtra={
          table ? (
            <>
              {headerExtra}
              <LayoutSwitch table={asTable} onChange={(t) => pushFilters(filters, 1, t)} />
            </>
          ) : (
            headerExtra
          )
        }
        stamp={stamp}
        above={above}
        below={renderBelow?.(filters)}
        emptyNote={
          (strategy.kind === "server" && strategy.search
            ? listingSearchNote(filters.q, strategy.search.takesId)
            : null) ??
          ensMiss ??
          emptyNote?.(filters) ??
          undefined
        }
        identity={identity}
        titleHidden={titleHidden}
        titleAs={titleAs}
        items={shown}
        loading={shownLoading}
        refreshing={refreshing}
        viewKey={viewKey}
        pagination={pagination}
        error={error != null ? errorNode : undefined}
        renderCard={renderCard}
        renderRows={asTable ? table.renderRows : undefined}
        hrefFor={hrefFor}
        keyFor={keyFor}
        noun={noun}
        filter={{
          dimensions: renderDims,
          filters: { ...filters, q: qDraft },
          onChange,
          sortOptions: typeof sortOptions === "function" ? sortOptions(filters) : sortOptions,
          searchPlaceholder,
          search,
          // Every chain-truth listing can be saved as a view (N1.7, ui-jobs 521).
          viewMenu: true,
          countFor,
          nounFor: (draft: F) => (strategy.kind === "server" ? countLine?.(draft)?.noun : undefined) ?? noun,
          chipsLead: chipsLead ?? (focusing ? <FocusLockChip /> : undefined),
          countNode:
            !shownLoading && error == null
              ? countNode
                ? countNode(total)
                : focusCount
                  ? focusCount()
                  : undefined
              : undefined,
        }}
      />
    </div>
  );
}
