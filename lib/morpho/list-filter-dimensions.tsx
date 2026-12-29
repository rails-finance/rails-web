// Morpho Blue L1 listing — the filter registry (SERVER-DRIVEN, roster-backed).
// ----------------------------------------------------------------------------
// Until 2026-08-28 this listing was the in-memory tier: it fetched 500 of the
// index's 46,815 positions, derived the Market / Loan / Collateral options from
// the rows that came back, and filtered them in the browser. Every facet and the
// search box therefore ran over ~1% of the data, and the menus could only offer
// markets that happened to have recent activity. A reader searching a market by
// name got an answer drawn from the slice and no sign that the rest existed.
//
// Now it pages against rails-server like the rest of the server tier, and the
// facet options come from the market ROSTER (lib/api/fetch-morpho-market-roster)
// — every market the index holds, fetched once and independent of any filter. So
// the registry is a FUNCTION of that roster, consumed through the shared driver's
// dynamic-dimensions seam (decision 0009), the same shape Aave V4 uses for its
// asset universe. Only `options` vary with it: the codec fields (param / get /
// set) are invariant, so the driver's URL decode / encode / keying stay
// well-defined whether or not the roster has landed.
//
// How a selection reaches the backend:
//   • Status            → `status`: Open, Closed or All, with "Closed by
//     liquidation" (`ended`) narrowing Closed (ui-jobs 805).
//   • Market picks, and free text matched against roster labels → `market`
//     (CSV of market ids, capped — see MORPHO_MARKET_CSV_CAP).
//   • Loan / Collateral → `loan` / `coll` (CSV of ERC-20 ADDRESSES). Not market
//     ids: USDC alone is the loan token of ~503 markets, and a market-id CSV for
//     it would be a 33 KB query string. Where contracts share a symbol each is
//     its own option, by address; a bare symbol sends every address under it.
//   • Debt and Collateral sorts → while the list is filtered to one address on
//     that side (lib/shared/one-token-sorts.ts).
//   • Size: Debt        → `minDebt` / `maxDebt`, inclusive bounds on the
//     position's debt in whole units of its market's loan token
//     (lib/shared/size-dimensions.ts). There is no Collateral range: the `coll`
//     param is the collateral-asset facet, and the listing reads no price to
//     put collateral in the loan token.
//   • Transactions      → `minTx` / `maxTx`, inclusive bounds on the position's
//     distinct transactions (lib/shared/transactions-dimension.ts).
//   • A wallet address in the search box → `user`; a 64-hex id → `market`.
//
// Degrading while the roster is absent: the roster route and the `market` CSV /
// `loan` / `coll` params ship together, so a roster in hand is the signal that
// the backend understands them. Without one the listing still pages, still
// filters by status, and still finds a wallet or a market id — it just offers no
// Market / Loan / Collateral chips. See morphoFiltersToFetchParams for what is
// deliberately NOT sent in that state.

import { POSITIONS_TABLE_ROWS } from "@/lib/shared/positions-table-words";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import type { FilterOptionDef } from "@/components/shared/filter-bar/types";
import type { SerializableDimension, BaseListFilters } from "@/lib/shared/list-filter";
import { RECENT_ACTIVITY_LABEL, type SortOption } from "@/components/shared/filter-bar/sort-control";
import type { MorphoPositionSort } from "@/lib/sources/api/morpho-positions";
import type { FetchMorphoPositionsParams } from "@/lib/api/fetch-morpho-positions";
import type { MorphoMarketRosterEntry, MorphoMarketRosterResponse } from "@/lib/api/fetch-morpho-market-roster";
import { shortMarketId } from "@/lib/morpho/asset-catalog";
import { transactionBounds, transactionsDimension } from "@/lib/shared/transactions-dimension";
import { sizeBounds, sizeDimensions } from "@/lib/shared/size-dimensions";
import { withoutAmountSort, type OneTokenSides } from "@/lib/shared/one-token-sorts";
import { parseListingSearch } from "@/lib/shared/listing-search";
import {
  defaultStatusChoice,
  endedByLiquidation,
  morphoStatusBuckets,
  statusChoice,
} from "@/lib/morpho/listing-visibility";
import { ENDED_BY_LIQUIDATION, setStatusChoice, STATUS_CHOICE_OPTIONS } from "@/lib/shared/status-choice";

/** The backend caps `limit` at 500; 20 keeps the page light and the grid familiar. */
export const MORPHO_ITEMS_PER_PAGE = POSITIONS_TABLE_ROWS;

/** Market ids one request may carry. rails-server accepts up to 300, but the
 *  binding limit is the URL: a 64-hex id plus its separator is 65 bytes, so 300
 *  ids is a ~19.5 KB query string — past the 16 KB request-line + header budget
 *  Node and Vercel enforce, which would fail as a 431 rather than as a filter.
 *  150 lands at ~9.8 KB with room for the rest of the request. Only a very broad
 *  free-text search can reach the cap at all, and that path states what it left
 *  off (morphoSearchTruncation). */
export const MORPHO_MARKET_CSV_CAP = 150;

/** The Transactions slider's top: the round number above the busiest position
 *  (3,076 transactions, 16 Oct 2026). */
const MORPHO_TX_TOP = 5000;

/** The Debt slider's top, in loan-token units. Decimals sit in no table beside
 *  mv_morpho_positions, so the figure is the largest stable's: 213,755,666 USR
 *  borrowed in one position (USDC's largest is 164,575,288), 21 Oct 2026. */
const MORPHO_DEBT_TOP = 250_000_000;

const MORPHO_SIZE_NOTE = "Debt in the market's loan asset; pick a loan asset to compare like with like.";

export interface MorphoListFilters extends BaseListFilters {
  /** One of open / closed / all, or [] for the resting choice (ui-jobs 805). */
  status: string[];
  /** "" | "liquidated" — with Closed, the positions that ended by liquidation.
   *  URL param `ended`. */
  ended: string[];
  /** 0x-prefixed market ids, as a position row carries them. */
  markets: string[];
  /** Loan tokens: a symbol, mapped to its addresses through the roster, or one
   *  address where contracts share the symbol. */
  loanAssets: string[];
  /** Collateral tokens, the same way. */
  collateralAssets: string[];
  /** Debt range in the loan token, one encodeRange value or [] for no bound. */
  debt: string[];
  /** Transaction-count range, one encodeRange value or [] for no bound. */
  tx: string[];
}

// No status is written into the page defaults: an empty `status` is "no opinion", and
// listing-visibility.ts resolves it per context — the open positions on the bare directory,
// every status once the search names an identity.
export const MORPHO_LIST_DEFAULTS: MorphoListFilters = {
  q: "",
  sortBy: "lastActivity",
  sortOrder: "desc",
  status: [],
  ended: [],
  markets: [],
  loanAssets: [],
  collateralAssets: [],
  debt: [],
  tx: [],
};

/** The sorts offered whatever the filters. The debt and the collateral join them
 *  within one token on that side (`morphoSortOptions`). */
export const MORPHO_SORT_OPTIONS: SortOption[] = [
  { value: "lastActivity", label: RECENT_ACTIVITY_LABEL },
  { value: "created", label: "First seen" },
  { value: "events", label: "Event count" },
];

/** What the driver hands the registry: the roster once it has settled, and
 *  whether it ever will. `loading` and `unavailable` are kept apart because they
 *  call for opposite things — never prune a URL-provided selection while the
 *  answer is still in flight. */
export interface MorphoRosterState {
  status: "loading" | "ready" | "unavailable";
  roster: MorphoMarketRosterResponse | null;
}

export const MORPHO_ROSTER_LOADING: MorphoRosterState = { status: "loading", roster: null };

type Side = "loan" | "collateral";
const symbolOf = (m: MorphoMarketRosterEntry, side: Side) => (side === "loan" ? m.loanSymbol : m.collateralSymbol);
const tokenOf = (m: MorphoMarketRosterEntry, side: Side) =>
  (side === "loan" ? m.loanToken : m.collateralToken)?.toLowerCase();
const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** One side's tokens, a symbol once, in the roster's order. Where contracts share
 *  a symbol each is its own option, by address, the one with the most positions
 *  first; an old link's bare symbol still means all of them. */
function tokenOptions(markets: MorphoMarketRosterEntry[], side: Side, selected: string[]): FilterOptionDef[] {
  const bySymbol = new Map<string, Map<string, number>>();
  for (const m of markets) {
    const symbol = symbolOf(m, side);
    // An idle market's collateral side is null — never offered as a chip.
    if (!symbol) continue;
    const held = bySymbol.get(symbol) ?? new Map<string, number>();
    bySymbol.set(symbol, held);
    const token = tokenOf(m, side);
    if (token) held.set(token, (held.get(token) ?? 0) + m.positions);
  }
  return [...bySymbol].flatMap(([symbol, held]) => {
    const icon = <TokenChipIcon symbol={symbol} size={16} filterable={false} />;
    if (held.size < 2) return [{ value: symbol, label: symbol, icon }];
    return [
      ...(selected.includes(symbol) ? [{ value: symbol, label: `${symbol} (${held.size} contracts)` }] : []),
      ...[...held]
        .sort((a, b) => b[1] - a[1])
        .map(([address, positions]) => ({
          value: address,
          label: `${symbol} ${shortAddress(address)}`,
          icon: <TokenChipIcon symbol={symbol} address={address} size={16} filterable={false} />,
          meta: positions.toLocaleString("en-US"),
        })),
    ];
  });
}

/** Options standing in for a selection made before the roster landed (or made
 *  against a deployment that has none). Without them an active chip would have
 *  no row to un-tick, which strands the reader with a filter they cannot clear. */
function selectionOptions(values: string[], label: (v: string) => string): FilterOptionDef[] {
  return values.map((v) => ({ value: v, label: label(v) }));
}

const pickLabel = (pick: string) => (WALLET_RE.test(pick) ? shortAddress(pick) : pick);

/**
 * The registry as a function of the roster. Always returns all four dimensions —
 * the codec must not depend on whether the roster landed, or a shared URL's
 * `market` / `loan` / `coll` params would decode on one render and not the next.
 * What the roster changes is the OPTIONS, and whether the group is offered at
 * all (`available`).
 */
export function morphoListDimensions(
  filters: MorphoListFilters,
  state: MorphoRosterState | undefined,
): SerializableDimension<MorphoListFilters>[] {
  const roster = state?.status === "ready" ? state.roster : null;
  const markets = roster?.markets ?? [];
  const offered = roster != null;

  const marketOptions: FilterOptionDef[] = markets.map((m) => ({
    value: m.marketId,
    label: m.label,
    // Panel-only trailing figure: how many positions the market holds. Not part
    // of the chip text and not matched by the panel's type-to-filter box.
    meta: m.positions.toLocaleString("en-US"),
  }));

  return [
    {
      id: "status",
      label: "Status",
      group: "Status",
      cardinality: "single",
      param: "status",
      options: STATUS_CHOICE_OPTIONS,
      segmented: true,
      get: (f) => [statusChoice(f)],
      defaultValues: (f) => [defaultStatusChoice(f)],
      // Takes the choice, or an old link's list of statuses (ui-jobs 805).
      set: (f, v) => ({ ...f, ...setStatusChoice(v, defaultStatusChoice(f), f.ended) }),
    },
    {
      id: "ended",
      label: "Closed by liquidation",
      // Its own group, for its pill; in the panel it sits under Status.
      group: "Closed by liquidation",
      cardinality: "single",
      param: "ended",
      options: [{ value: ENDED_BY_LIQUIDATION, label: "Closed by liquidation" }],
      // Offered with Closed, which it narrows.
      available: (f) => statusChoice(f) === "closed",
      get: (f) => (endedByLiquidation(f) ? [ENDED_BY_LIQUIDATION] : []),
      set: (f, v) => ({ ...f, ended: v }),
      chipLabel: () => "Closed by liquidation",
    },
    {
      id: "markets",
      label: "Market",
      group: "Market",
      cardinality: "multi",
      param: "market",
      options: offered ? marketOptions : selectionOptions(filters.markets, shortMarketId),
      get: (f) => f.markets,
      set: (f, v) => ({ ...f, markets: v }),
      available: (f) => offered || f.markets.length > 0,
    },
    {
      id: "loanAssets",
      label: "Loan",
      group: "Asset",
      cardinality: "multi",
      param: "loan",
      options: offered
        ? tokenOptions(markets, "loan", filters.loanAssets)
        : selectionOptions(filters.loanAssets, pickLabel),
      get: (f) => f.loanAssets,
      set: (f, v) => ({ ...f, loanAssets: v }),
      available: (f) => offered || f.loanAssets.length > 0,
    },
    {
      id: "collateralAssets",
      label: "Collateral",
      group: "Asset",
      cardinality: "multi",
      param: "coll",
      options: offered
        ? tokenOptions(markets, "collateral", filters.collateralAssets)
        : selectionOptions(filters.collateralAssets, pickLabel),
      get: (f) => f.collateralAssets,
      set: (f, v) => ({ ...f, collateralAssets: v }),
      available: (f) => offered || f.collateralAssets.length > 0,
    },
    ...sizeDimensions<MorphoListFilters>({
      getDebt: (f) => f.debt,
      setDebt: (f, debt) => ({ ...f, debt }),
      getColl: () => [],
      setColl: (f) => f,
      sides: ["debt"],
      debtUnit: "loan asset",
      top: MORPHO_DEBT_TOP,
      panelNote: MORPHO_SIZE_NOTE,
    }),
    transactionsDimension<MorphoListFilters>({
      get: (f) => f.tx,
      set: (f, tx) => ({ ...f, tx }),
      top: MORPHO_TX_TOP,
    }),
  ];
}

const WALLET_RE = /^0x[0-9a-f]{40}$/;
const MARKET_RE = /^(0x)?[0-9a-f]{64}$/;

export interface MorphoSearchTarget {
  /** An exact borrower address. */
  wallet?: string;
  /** An ENS name (….eth): the borrower it names, which the listing resolves to
   *  an address before it asks (lib/morpho/list-fetch.ts, ui-jobs 906). Never
   *  matched against market labels. */
  ens?: string;
  /** An exact market id, 64 hex without the 0x prefix. */
  market?: string;
  /** Anything else typed — matched against roster market labels. */
  text?: string;
}

/** What the search box is asking for: a borrower, a market, or a name to look up. */
export function morphoSearchTarget(q: string): MorphoSearchTarget {
  const s = q.trim().toLowerCase();
  if (!s) return {};
  if (WALLET_RE.test(s)) return { wallet: s };
  if (MARKET_RE.test(s)) return { market: s.replace(/^0x/, "") };
  if (parseListingSearch(s, false).kind === "ens") return { ens: s };
  return { text: s };
}

/** True when a selection can only be expressed with the roster in hand — a
 *  market searched by name, either token facet, or more than one market picked.
 *  The SSR half asks this before deciding whether it may render a first paint at
 *  all: rendering one from a roster the browser then disagrees with would seed
 *  the driver with rows for a different question, and the key match would stop
 *  it fetching the right ones. */
export function morphoSelectionNeedsRoster(filters: MorphoListFilters): boolean {
  return (
    morphoSearchTarget(filters.q).text != null ||
    filters.loanAssets.length > 0 ||
    filters.collateralAssets.length > 0 ||
    filters.markets.length > 1
  );
}

/** The markets whose label contains `text` (the case the report came from:
 *  "reusd" reaching all 215 positions of USDC / PT-reUSD-10DEC2026, not the 29
 *  that happened to be in the old 500-row slice). */
function marketsMatchingText(roster: MorphoMarketRosterResponse, text: string): MorphoMarketRosterEntry[] {
  return roster.markets.filter((m) => m.label.toLowerCase().includes(text));
}

/** Every address these picks name on one side: a symbol's contracts there, or the
 *  one address picked. */
function sideAddresses(roster: MorphoMarketRosterResponse, side: Side, picks: string[]): string[] {
  const out = new Set<string>();
  for (const m of roster.markets) {
    const symbol = symbolOf(m, side);
    const token = tokenOf(m, side);
    if (symbol == null) continue;
    if (token) {
      if (picks.includes(symbol) || picks.includes(token)) out.add(token);
    } else if (picks.includes(symbol)) for (const a of roster.tokens[symbol] ?? []) out.add(a.toLowerCase());
  }
  return [...out];
}

/** The sides filtered to one token's address. While the roster loads, one pick
 *  stands as one. */
export function morphoOneToken(filters: MorphoListFilters, state: MorphoRosterState | undefined): OneTokenSides {
  const one = (picks: string[], side: Side) => {
    if (picks.length !== 1) return false;
    if (!state || state.status === "loading") return true;
    return state.roster != null && sideAddresses(state.roster, side, picks).length === 1;
  };
  return { debt: one(filters.loanAssets, "loan"), coll: one(filters.collateralAssets, "collateral") };
}

export function morphoSortOptions(filters: MorphoListFilters, state: MorphoRosterState | undefined): SortOption[] {
  const one = morphoOneToken(filters, state);
  const [recent, ...rest] = MORPHO_SORT_OPTIONS;
  return [
    recent,
    ...(one.debt ? [{ value: "debt", label: "Debt" }] : []),
    ...(one.coll ? [{ value: "coll", label: "Collateral" }] : []),
    ...rest,
  ];
}

/** The selection back on recent activity where its amount sort has no one
 *  token; null where it stands. */
export const settleMorphoSort = (filters: MorphoListFilters, sides: OneTokenSides): MorphoListFilters | null =>
  withoutAmountSort(filters, sides, { debt: "debt", coll: "coll" }, MORPHO_LIST_DEFAULTS);

/** On a market's own page, which has no token filter: no amount sort. */
export const settleMorphoMarketSort = (filters: MorphoListFilters): MorphoListFilters | null =>
  settleMorphoSort(filters, { debt: false, coll: false });

/** A free-text search that names one SIDE of every market it matched can be
 *  asked of the backend exactly, by token address, however many markets that is
 *  — `loan=` / `coll=` carry a handful of addresses where the market ids would
 *  be hundreds. Returns null when the matches straddle both sides (a symbol like
 *  USDC, which is a loan token in some markets and collateral in others): the
 *  route's params are ANDed, so there is no way to ask for the union. */
function textAsTokenSide(
  roster: MorphoMarketRosterResponse,
  matched: MorphoMarketRosterEntry[],
  text: string,
): { loan?: string[]; coll?: string[] } | null {
  const hits = (s: string | null) => s != null && s.toLowerCase().includes(text);
  if (matched.every((m) => hits(m.loanSymbol))) {
    return { loan: sideAddresses(roster, "loan", [...new Set(matched.map((m) => m.loanSymbol))]) };
  }
  if (matched.every((m) => hits(m.collateralSymbol))) {
    return { coll: sideAddresses(roster, "collateral", [...new Set(matched.map((m) => m.collateralSymbol!))]) };
  }
  return null;
}

/** What a free-text search could not carry, for the listing to state rather than
 *  quietly drop. Null when nothing was truncated. */
export function morphoSearchTruncation(
  filters: MorphoListFilters,
  state: MorphoRosterState | undefined,
): { matched: number; carried: number } | null {
  if (state?.status !== "ready" || !state.roster) return null;
  const text = morphoSearchTarget(filters.q).text;
  if (!text) return null;
  const matched = marketsMatchingText(state.roster, text);
  if (matched.length <= MORPHO_MARKET_CSV_CAP) return null;
  if (textAsTokenSide(state.roster, matched, text)) return null;
  return { matched: matched.length, carried: MORPHO_MARKET_CSV_CAP };
}

/** Market ids, most-populated first — the order truncation keeps. */
function idsByPopulation(markets: MorphoMarketRosterEntry[]): string[] {
  return [...markets].sort((a, b) => b.positions - a.positions).map((m) => m.marketId);
}

/**
 * Map the decoded selection + page onto the fetch params — the server-driven
 * counterpart of the retired in-memory ApplyConfig.
 *
 * Returns null when the selection can match nothing, which is a different thing
 * from an unconstrained fetch: rails-server IGNORES a param it does not
 * understand and drops an unmatched market id, so a request built from a
 * question it cannot answer comes back as the whole 46,815-row index — a search
 * for "reusd" answered with everything. Null means the caller skips the request
 * and renders the empty state, which is the truthful answer to "no market is
 * named that".
 *
 * The same reasoning governs the no-roster path. The roster route ships with the
 * `market` CSV / `loan` / `coll` params, so a roster in hand is the signal that
 * they are understood. Without one, only what the route has always honoured goes
 * out — `user`, `status`, `sortBy` and a SINGLE `market` id — and any facet
 * needing more resolves to null rather than to a silently unfiltered page. The
 * listing states that case on its face rather than leaving the empty result to
 * read as a fact about the index.
 */
export function morphoFiltersToFetchParams(
  filters: MorphoListFilters,
  page: number,
  state: MorphoRosterState | undefined,
): FetchMorphoPositionsParams | null {
  const roster = state?.status === "ready" ? state.roster : null;
  filters = settleMorphoSort(filters, morphoOneToken(filters, state)) ?? filters;
  const target = morphoSearchTarget(filters.q);
  // A name the listing has not resolved names no borrower yet.
  if (target.ens) return null;

  const base: FetchMorphoPositionsParams = {
    user: target.wallet,
    // All maps to no status filter; Closed asks for closed and liquidated.
    status: morphoStatusBuckets(filters) as FetchMorphoPositionsParams["status"],
    ...sizeBounds(filters, { debt: "unit" }),
    ...transactionBounds(filters.tx),
    sortBy: filters.sortBy as MorphoPositionSort,
    sortOrder: filters.sortOrder,
    limit: MORPHO_ITEMS_PER_PAGE,
    offset: (page - 1) * MORPHO_ITEMS_PER_PAGE,
  };

  // An exact market id needs no roster: the route has always taken one.
  if (target.market) return { ...base, market: target.market };

  const facetsActive =
    filters.markets.length > 0 || filters.loanAssets.length > 0 || filters.collateralAssets.length > 0;

  if (!roster) {
    // Pre-deploy (or a failed roster fetch). One picked market is still
    // expressible; a name search and the token facets are not.
    if (target.text) return null;
    if (filters.markets.length === 1 && filters.loanAssets.length === 0 && filters.collateralAssets.length === 0) {
      return { ...base, market: filters.markets[0].replace(/^0x/, "") };
    }
    return facetsActive ? null : base;
  }

  let loan = filters.loanAssets.length > 0 ? sideAddresses(roster, "loan", filters.loanAssets) : null;
  let coll = filters.collateralAssets.length > 0 ? sideAddresses(roster, "collateral", filters.collateralAssets) : null;
  // A symbol the roster no longer carries has no address to filter by; asking
  // anyway would drop the constraint.
  if ((loan && loan.length === 0) || (coll && coll.length === 0)) return null;

  // Market ids: the explicit picks, intersected with a free-text label match
  // when both are present (chips and search stack, as they do everywhere else).
  let ids: string[] | null = filters.markets.length > 0 ? filters.markets : null;
  if (target.text) {
    const matched = marketsMatchingText(roster, target.text);
    if (matched.length === 0) return null;
    // Over the cap, a search naming one side of every match is asked by token
    // address instead — exact, and a few addresses rather than hundreds of ids.
    const side = matched.length > MORPHO_MARKET_CSV_CAP ? textAsTokenSide(roster, matched, target.text) : null;
    if (side) {
      if (side.loan) loan = loan ? loan.filter((a) => side.loan!.includes(a)) : side.loan;
      if (side.coll) coll = coll ? coll.filter((a) => side.coll!.includes(a)) : side.coll;
      if ((loan && loan.length === 0) || (coll && coll.length === 0)) return null;
    } else {
      const textIds = idsByPopulation(matched);
      ids = ids ? ids.filter((id) => textIds.includes(id)) : textIds;
      if (ids.length === 0) return null;
    }
  }

  // Past the cap the request carries the markets holding the most positions and
  // morphoSearchTruncation states what was left off — only a text search this
  // broad can reach here.
  const market = ids
    ? ids
        .slice(0, MORPHO_MARKET_CSV_CAP)
        .map((id) => id.replace(/^0x/, ""))
        .join(",")
    : undefined;

  return { ...base, market, loan: loan?.join(","), coll: coll?.join(",") };
}

/** Drop any facet value the loaded roster does not offer — else it would sit in
 *  the URL as an invisible predicate no chip can clear — and an amount sort the
 *  filters don't allow. A facet is dropped only against a READY roster: pruning
 *  while the fetch is in flight, or because it failed, would wipe a selection a
 *  shared link legitimately carried. */
export function reconcileMorphoFacets(
  filters: MorphoListFilters,
  state: MorphoRosterState | undefined,
): MorphoListFilters | null {
  const settled = settleMorphoSort(filters, morphoOneToken(filters, state));
  if (state?.status !== "ready" || !state.roster) return settled;
  const roster = state.roster;
  const ids = new Set(roster.markets.map((m) => m.marketId));
  const known = (side: Side) => new Set(roster.markets.flatMap((m) => [symbolOf(m, side), tokenOf(m, side)]));
  const loans = known("loan");
  const collaterals = known("collateral");

  const markets = filters.markets.filter((m) => ids.has(m));
  const loanAssets = filters.loanAssets.filter((s) => loans.has(s));
  const collateralAssets = filters.collateralAssets.filter((s) => collaterals.has(s));
  const same =
    markets.length === filters.markets.length &&
    loanAssets.length === filters.loanAssets.length &&
    collateralAssets.length === filters.collateralAssets.length;
  return same ? settled : { ...(settled ?? filters), markets, loanAssets, collateralAssets };
}

// ── fixed to one market ──────────────────────────────────────────────────────
//
// The same listing on one market's own page (/ethereum/morpho/markets/<loan>/
// <id>). The market rides every fetch as the one `market` id the route has
// always taken, so no roster is needed, and the facets that pick markets or
// tokens are not offered — only Status and its "Closed by liquidation" switch.
// The search box takes a wallet.

/** The registry on a market's page: Status and its switch. */
export function morphoMarketDimensions(filters: MorphoListFilters): SerializableDimension<MorphoListFilters>[] {
  return morphoListDimensions(filters, undefined).filter((d) => d.id === "status" || d.id === "ended");
}

/** The fetch, with the market fixed. Null — nothing asked, the empty state
 *  shown — for a search that is not a wallet: a name or another market's id
 *  cannot narrow one market's positions, and dropping it would answer a
 *  different question than the box shows. */
export function morphoMarketFetchParams(
  filters: MorphoListFilters,
  page: number,
  marketId: string,
): FetchMorphoPositionsParams | null {
  filters = settleMorphoMarketSort(filters) ?? filters;
  const target = morphoSearchTarget(filters.q);
  const id = marketId.toLowerCase().replace(/^0x/, "");
  if (target.text || target.ens || (target.market && target.market !== id)) return null;
  return {
    user: target.wallet,
    market: id,
    // All maps to no status filter; Closed asks for closed and liquidated.
    status: morphoStatusBuckets(filters) as FetchMorphoPositionsParams["status"],
    sortBy: filters.sortBy as MorphoPositionSort,
    sortOrder: filters.sortOrder,
    limit: MORPHO_ITEMS_PER_PAGE,
    offset: (page - 1) * MORPHO_ITEMS_PER_PAGE,
  };
}

// ── under AIM (asset isolation mode, ui-jobs 557) ────────────────────────────
//
// A position counts under AIM when its market's loan or collateral token is in
// the AIM set (Miles, 9 Nov 2026). The route ANDs `loan` with `coll`
// (rails-server routes/morpho.ts), so "either side" is asked as the `market`
// CSV: the roster's markets touching the set, intersected with any market the
// reader's selection names, the most-populated first and capped at
// MORPHO_MARKET_CSV_CAP. AIM applies underneath the reader's facets, never
// through the URL, so their chips narrow within it and turning AIM off leaves
// no facet behind. A server `assets` param (approved, not built) would take
// the AIM set whole and lift the cap.

/** The markets Focus reaches on this listing, by population, and the symbols
 *  that put them there. A side counts where its token's address, `1:address`,
 *  is in the set: by address, so one of three USDC contracts in focus does not
 *  bring in the markets of the other two. */
export function morphoAimMarkets(
  roster: MorphoMarketRosterResponse,
  keys: ReadonlySet<string>,
): { ids: string[]; symbols: string[] } {
  const inSet = (addr: string | null | undefined) => !!addr && keys.has(`1:${addr.toLowerCase()}`);
  const weight = new Map<string, number>();
  const hit: MorphoMarketRosterEntry[] = [];
  for (const m of roster.markets) {
    const sides = [
      inSet(m.loanToken) ? m.loanSymbol : null,
      inSet(m.collateralToken) ? m.collateralSymbol : null,
    ].filter((s): s is string => s != null);
    if (sides.length === 0) continue;
    hit.push(m);
    for (const s of sides) weight.set(s, (weight.get(s) ?? 0) + m.positions);
  }
  return {
    ids: idsByPopulation(hit),
    symbols: [...weight].sort((a, b) => b[1] - a[1]).map(([s]) => s),
  };
}

/** The fetch with AIM's markets under the reader's selection. Null where
 *  nothing is left to ask. `truncated` says the cap cut the list. */
export function withAimMarkets(
  params: FetchMorphoPositionsParams,
  aimIds: readonly string[],
): { params: FetchMorphoPositionsParams | null; truncated: number } {
  const bare = aimIds.map((id) => id.replace(/^0x/, "").toLowerCase());
  const ids = params.market ? params.market.split(",").filter((id) => bare.includes(id.toLowerCase())) : bare;
  if (ids.length === 0) return { params: null, truncated: 0 };
  const carried = ids.slice(0, MORPHO_MARKET_CSV_CAP);
  return {
    params: { ...params, market: carried.join(",") },
    truncated: ids.length - carried.length,
  };
}
