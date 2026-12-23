// MakerDAO vault listing — the filter registry (SERVER-DRIVEN, roster-backed).
// ----------------------------------------------------------------------------
// Until 2026-08-28 this listing was the in-memory tier: it fetched 500 of the
// index's 31,750 vaults, ordered by collateral USD, derived the Collateral type
// options from the rows that came back, and filtered them in the browser. Every
// facet and the search box therefore ran over 1.6% of the data, and the ilk menu
// could only offer collateral types that happened to hold a large vault — 13 of
// the 42 the index carries. Nothing on the page said either number was partial.
//
// Now it pages against rails-server, and the ilk options come from the ROSTER
// (lib/api/fetch-makerdao-ilk-roster) — every collateral type the index holds,
// with its vault count, fetched once and independent of any filter. The registry
// is a FUNCTION of that roster, consumed through the shared driver's dynamic-
// dimensions seam (decision 0009), the same shape Morpho and Aave V4 use.
//
// How a selection reaches the backend:
//   • Status              → `status`: Open, Closed or All, with "Closed by
//     liquidation" (`ended`) narrowing Closed (ui-jobs 805).
//   • Collateral type     → `ilks` (CSV of ilk names, as the chain writes them).
//   • Free text           → matched against the roster's ilk names and their
//                           display symbols, then sent as that same `ilks` CSV.
//   • A wallet address    → `owner`, with a `urn` retry — see list-fetch.ts.
//   • Digits              → `cdpId`.
//   • Size                → `minDebtUsd` / `maxDebtUsd` / `minCollUsd` /
//                           `maxCollUsd` (lib/shared/size-dimensions.ts). The
//                           Debt range is in DAI: the server's `minDebtUsd` /
//                           `maxDebtUsd` compare the vault's DAI owed (art x
//                           the ilk's rate, the Vat unit LockStake urns owe
//                           USDS in) with no price applied. Collateral is in
//                           USD at the ilk's latest indexed spot price.
//   • Transactions        → `minTx` / `maxTx`, inclusive, over the vault's
//                           distinct transactions
//                           (lib/shared/transactions-dimension.ts).
//
// Every one of those params predates this change: rails-server has always taken
// them, and the roster route is the only new backend surface. So the degraded
// state is narrow — without a roster the listing still pages, still filters by
// status, still resolves a wallet or a vault number, and still honours ilk chips
// carried in a shared URL. What it cannot do is OFFER those chips, or turn a
// typed name into one.

import { POSITIONS_TABLE_ROWS } from "@/lib/shared/positions-table-words";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import type { FilterOptionDef } from "@/components/shared/filter-bar/types";
import type { SerializableDimension, BaseListFilters } from "@/lib/shared/list-filter";
import { RECENT_ACTIVITY_LABEL, type SortOption } from "@/components/shared/filter-bar/sort-control";
import type { MakerVaultSort } from "@/lib/sources/api/makerdao-vaults";
import type { FetchMakerVaultsParams } from "@/lib/api/fetch-makerdao-vaults";
import type { MakerIlkRosterResponse } from "@/lib/api/fetch-makerdao-ilk-roster";
import { ilkToCollateralSymbol } from "@/lib/makerdao/asset-catalog";
import { transactionBounds, transactionsDimension } from "@/lib/shared/transactions-dimension";
import { sizeDimensions, usdBounds } from "@/lib/shared/size-dimensions";
import {
  defaultStatusChoice,
  endedByLiquidation,
  makerStatusBuckets,
  statusChoice,
} from "@/lib/makerdao/listing-visibility";
import { parseMakerSearch } from "@/lib/makerdao/search";
import { ENDED_BY_LIQUIDATION, setStatusChoice, STATUS_CHOICE_OPTIONS } from "@/lib/shared/status-choice";

/** The backend caps `limit` at 500; 20 is the page size the whole tier uses. */
export const MAKER_ITEMS_PER_PAGE = POSITIONS_TABLE_ROWS;

/** The Transactions slider's top: the round number above the busiest listed
 *  vault (2,566 transactions, 20 Oct 2026). */
const MAKER_TX_TOP = 3000;

/** The Size panel's unit and price line. */
const MAKER_SIZE_NOTE = "Debt in DAI; collateral at the latest indexed price.";

export interface MakerListFilters extends BaseListFilters {
  /** One of open / closed / all, or [] for the resting choice (ui-jobs 805). */
  status: string[];
  /** "" | "liquidated" — with Closed, the vaults that ended by liquidation.
   *  URL param `ended`. */
  ended: string[];
  ilks: string[];
  /** Debt range in DAI, one encodeRange value (`1000-50000`, `-0` for no
   *  debt) or [] for no bound. URL param `debt`. */
  debt: string[];
  /** Collateral range in USD, as `debt`. URL param `coll`. */
  coll: string[];
  /** Transaction-count range, one encodeRange value or [] for no bound. */
  tx: string[];
}

// No status is written into the page defaults: an empty `status` is "no opinion", and
// listing-visibility.ts resolves it per context — the open vaults on the bare directory,
// every status once the search names an identity.
export const MAKER_LIST_DEFAULTS: MakerListFilters = {
  q: "",
  sortBy: "recent",
  sortOrder: "desc",
  status: [],
  ended: [],
  ilks: [],
  debt: [],
  coll: [],
  tx: [],
};

// Every ordering here is one rails-server applies over the whole index — the
// same three the in-memory tier offered, now meaning the index rather than the
// 500 rows that had been fetched.
export const MAKER_SORT_OPTIONS: SortOption[] = [
  { value: "recent", label: RECENT_ACTIVITY_LABEL },
  { value: "collateral", label: "Collateral (USD)" },
  // Plain "Debt": DAI on CdpManager vaults, USDS on LockStake urns — both the
  // same Vat unit, so the cross-ilk sort stays meaningful.
  { value: "debt", label: "Debt" },
];

/** Sort value → the backend column that serves it. "collateral" resolves to the
 *  USD column, not the token count: raw ink is only proportional within an ilk,
 *  and billion-SKY LockStake urns would out-rank every ETH whale. "debt" is the
 *  DAI owed (art x the ilk's live rate), not the raw normalized art. */
const SORT_TO_BACKEND: Record<string, MakerVaultSort> = {
  recent: "lastActivity",
  collateral: "collateralUsd",
  debt: "debtDai",
};

/** What the driver hands the registry: the roster once it has settled, and
 *  whether it ever will. `loading` and `unavailable` are kept apart because they
 *  call for opposite things — never prune a URL-provided selection while the
 *  answer is still in flight. */
export interface MakerRosterState {
  status: "loading" | "ready" | "unavailable";
  roster: MakerIlkRosterResponse | null;
}

export const MAKER_ROSTER_LOADING: MakerRosterState = { status: "loading", roster: null };

/** Options standing in for a selection made before the roster landed (or made
 *  against a deployment that has none). Without them an active chip would have
 *  no row to un-tick, which strands the reader with a filter they cannot clear. */
function selectionOptions(values: string[]): FilterOptionDef[] {
  return values.map((ilk) => ({
    value: ilk,
    label: ilk,
    icon: <TokenChipIcon symbol={ilkToCollateralSymbol(ilk)} size={16} filterable={false} />,
  }));
}

/**
 * The registry as a function of the roster. Both dimensions are returned
 * whatever the roster's state — the codec must not depend on whether it landed,
 * or a shared URL's `ilk` param would decode on one render and not the next.
 * What the roster changes is the OPTIONS, and whether the group is offered.
 */
export function makerListDimensions(
  filters: MakerListFilters,
  state: MakerRosterState | undefined,
): SerializableDimension<MakerListFilters>[] {
  const roster = state?.status === "ready" ? state.roster : null;
  const offered = roster != null;

  const ilkOptions: FilterOptionDef[] = (roster?.ilks ?? []).map((e) => ({
    value: e.ilk,
    label: e.ilk,
    icon: <TokenChipIcon symbol={ilkToCollateralSymbol(e.ilk)} size={16} filterable={false} />,
    // Panel-only trailing figure: how many vaults the ilk holds, of any status.
    // Not part of the chip text and not matched by the type-to-filter box.
    meta: e.positions.toLocaleString("en-US"),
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
      id: "ilks",
      label: "Collateral type",
      group: "Collateral",
      cardinality: "multi",
      param: "ilk",
      options: offered ? ilkOptions : selectionOptions(filters.ilks),
      get: (f) => f.ilks,
      set: (f, v) => ({ ...f, ilks: v }),
      available: (f) => offered || f.ilks.length > 0,
    },
    ...sizeDimensions<MakerListFilters>({
      getDebt: (f) => f.debt,
      setDebt: (f, debt) => ({ ...f, debt }),
      getColl: (f) => f.coll,
      setColl: (f, coll) => ({ ...f, coll }),
      panelNote: MAKER_SIZE_NOTE,
      debtUnit: "DAI",
    }),
    transactionsDimension<MakerListFilters>({
      get: (f) => f.tx,
      set: (f, tx) => ({ ...f, tx }),
      top: MAKER_TX_TOP,
    }),
  ];
}

const ADDRESS_RE = /^0x[0-9a-f]{40}$/;
const CDP_RE = /^\d+$/;

export interface MakerSearchTarget {
  /** An exact 20-byte address — an owner, or a urn addressed directly. */
  address?: string;
  /** A CdpManager vault number. */
  cdpId?: string;
  /** An ENS name — list-fetch.ts resolves it to an owner address before asking. */
  ens?: string;
  /** Anything else typed — matched against the roster's collateral types. */
  text?: string;
}

/** What the search box is asking for: an address, a vault number, or a name. */
export function makerSearchTarget(q: string): MakerSearchTarget {
  const s = q.trim().toLowerCase();
  if (!s) return {};
  if (ADDRESS_RE.test(s)) return { address: s };
  if (CDP_RE.test(s)) return { cdpId: s };
  if (parseMakerSearch(s).ownerEns) return { ens: s };
  return { text: s };
}

/** True when a selection can only be expressed with the roster in hand. Only a
 *  typed name qualifies: an ilk CHIP already carries the chain's own ilk string,
 *  which is exactly what the backend's `ilks` param takes.
 *
 *  The SSR half asks this before deciding whether it may render a first paint at
 *  all — one drawn from a roster the browser then disagrees with would seed the
 *  driver with rows for a different question, and the key match would stop it
 *  fetching the right ones. */
export function makerSelectionNeedsRoster(filters: MakerListFilters): boolean {
  return makerSearchTarget(filters.q).text != null;
}

/** The collateral types a typed name reaches. Matched against the ilk as the
 *  chain writes it AND against its display symbol, because a row shows both:
 *  "wsteth" finds WSTETH-A and WSTETH-B by name, and "pol" finds MATIC-A by the
 *  symbol its card face actually carries. */
function ilksMatchingText(roster: MakerIlkRosterResponse, text: string): string[] {
  return roster.ilks
    .filter((e) => e.ilk.toLowerCase().includes(text) || ilkToCollateralSymbol(e.ilk).toLowerCase().includes(text))
    .map((e) => e.ilk);
}

/**
 * Map the decoded selection + page onto the fetch params — the server-driven
 * counterpart of the retired in-memory ApplyConfig.
 *
 * Returns null when the selection can match nothing, which is a different thing
 * from an unconstrained fetch: rails-server IGNORES a param it does not
 * understand, so a request built from a question it cannot answer comes back as
 * the whole 31,750-row index — a search for a collateral type that does not
 * exist answered with everything. Null means the caller skips the request and
 * renders the empty state, which is the truthful answer.
 *
 * The address case returns `owner`; see fetchMakerVaultPage for the urn retry
 * that a params object alone cannot express (the route ANDs its conditions, so
 * "owner OR urn" is two requests, not one).
 */
export function makerFiltersToFetchParams(
  filters: MakerListFilters,
  page: number,
  state: MakerRosterState | undefined,
): FetchMakerVaultsParams | null {
  const roster = state?.status === "ready" ? state.roster : null;
  const target = makerSearchTarget(filters.q);

  const base: FetchMakerVaultsParams = {
    // All maps to no status filter; Closed asks for closed and liquidated.
    status: makerStatusBuckets(filters) as FetchMakerVaultsParams["status"],
    sortBy: SORT_TO_BACKEND[filters.sortBy] ?? SORT_TO_BACKEND.recent,
    sortOrder: filters.sortOrder === "asc" ? "asc" : "desc",
    limit: MAKER_ITEMS_PER_PAGE,
    offset: (page - 1) * MAKER_ITEMS_PER_PAGE,
    ...usdBounds(filters),
    ...transactionBounds(filters.tx),
  };

  // Ilk chips need no roster — a chip's value IS the backend's ilk string.
  let ilks: string[] | null = filters.ilks.length > 0 ? filters.ilks : null;

  // An unresolved ENS name names no owner yet (list-fetch.ts resolves it first).
  if (target.ens) return null;

  if (target.text) {
    // A typed name is only answerable against the roster. Without one, an empty
    // result is the truthful answer and the listing states why.
    if (!roster) return null;
    const matched = ilksMatchingText(roster, target.text);
    if (matched.length === 0) return null;
    // Chips and search stack, as they do everywhere else.
    ilks = ilks ? ilks.filter((i) => matched.includes(i)) : matched;
    if (ilks.length === 0) return null;
  }

  return {
    ...base,
    ilks: ilks ?? undefined,
    // An address and a vault number are alternative identities, never both.
    owner: target.address,
    cdpId: target.cdpId,
  };
}

/** Drop any ilk the loaded roster does not offer — else it would sit in the URL
 *  as an invisible predicate no chip can clear. Only ever runs against a READY
 *  roster: pruning while the fetch is in flight, or because it failed, would
 *  wipe a selection a shared link legitimately carried. */
export function reconcileMakerIlks(
  filters: MakerListFilters,
  state: MakerRosterState | undefined,
): MakerListFilters | null {
  if (state?.status !== "ready" || !state.roster) return null;
  const known = new Set(state.roster.ilks.map((e) => e.ilk));
  const ilks = filters.ilks.filter((i) => known.has(i));
  return ilks.length === filters.ilks.length ? null : { ...filters, ilks };
}
