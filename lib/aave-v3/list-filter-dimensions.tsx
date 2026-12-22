// Aave V3 listing filter registry (chain-state tier, SERVER-DRIVEN). One row per
// (wallet, market) across the Core / Prime / EtherFi Pools, ~139k positions — so it
// pages against the backend: the URL-backed selection maps onto the
// /api/aave-v3/positions fetch params and rails-server does the filter / sort /
// offset over mv_aave_v3_positions. Dimensions carry a `param` (for the shareable
// URL) but no in-memory `matches` — the backend filters.
//
// Facets that ship LIVE:
//   • Status  — open / closed / liquidated (lifecycle), over mv_aave_v3_wallets,
//     resting on a CONTEXTUAL default (lib/aave-v3/listing-visibility.ts).
//   • Market  — Core / Prime / EtherFi (the three V3 Pools).
//   • Size: Debt and Collateral ranges in USD (lib/shared/size-dimensions.ts),
//     sent as minDebtUsd / maxDebtUsd / minCollUsd / maxCollUsd. The Debt range
//     replaces the old Position dropdown: its `?state=borrowing` reads as at
//     least $1 and `?state=supply-only` as $0. Those two exact ranges also send
//     the old hasDebt / noDebt flags, which say the same thing to a server that
//     predates the USD bounds.
//   • History — Liquidated before (hasLiquidations).
//   • Supplying — per-asset facet over the AAVE_V3_CATALOG reserves; chips carry
//     symbols, the proxy maps them to addresses (supplyAssets) and the backend
//     matches a supply balance above zero within the position.
//   • Transactions — a range over tx_count (`minTx` / `maxTx`, inclusive), the
//     distinct transactions on the position (lib/shared/transactions-dimension.ts).
// The Status facet arrived with mv_aave_v3_wallets (mig 076), the (wallet,market)-grain
// lifecycle MV — the old listing base (mv_aave_v3_positions) was OPEN-ONLY, so there
// was nothing closed / liquidated to filter. The directory rests on the open accounts
// and relaxes to every status on a wallet search — closed and liquidated positions,
// with their peak balances, arrive with the holder who came looking for them.
// Sort offers Recent activity / Debt / Collateral (mig 182's
// debt_usd/collateral_usd on mv_aave_v3_wallet_markets — a ranking aid, never
// displayed; the card's HF/USD stays chain-truth/overlay-derived, and is null
// unless the periodic chain-overlay snapshot covers this wallet).
// A Borrowing facet is honored server-side too (borrowAssets) and can graduate later.

import { transactionBounds, transactionsDimension } from "@/lib/shared/transactions-dimension";
import { sizeDimensions, usdBounds } from "@/lib/shared/size-dimensions";
import type { FilterOptionDef } from "@/components/shared/filter-bar/types";
import type { SerializableDimension, BaseListFilters } from "@/lib/shared/list-filter";
import { AAVE_V3_CATALOG } from "@/lib/aave-v3/asset-catalog";
import { RECENT_ACTIVITY_LABEL, type SortOption } from "@/components/shared/filter-bar/sort-control";
import type {
  AaveV3DebtFacet,
  FetchAaveV3PositionsParams,
  AaveV3PositionSort,
} from "@/lib/api/fetch-aave-v3-positions";
import {
  aaveV3StatusBuckets,
  defaultStatusChoice,
  endedByLiquidation,
  statusChoice,
} from "@/lib/aave-v3/listing-visibility";
import { ENDED_BY_LIQUIDATION, setStatusChoice, STATUS_CHOICE_OPTIONS } from "@/lib/shared/status-choice";

/** The Transactions slider's top on Ethereum: the round number above the
 *  busiest listed position (76,778 transactions, 16 Oct 2026). */
const AAVE_V3_TX_TOP = 100000;

/** A page of cards, on the Base and Seamless listings. Backend caps `limit` at 100. */
export const AAVE_V3_ITEMS_PER_PAGE = 20;
/** A page of the Ethereum listing's table: about the height of 20 cards. */
export const AAVE_V3_TABLE_ROWS = 50;

export interface AaveV3ListFilters extends BaseListFilters {
  /** One of open / closed / all, or [] for the resting choice (ui-jobs 805). */
  status: string[];
  /** "" | "liquidated" — with Closed, the positions that ended by liquidation.
   *  URL param `ended`. */
  ended: string[];
  /** core / prime / etherfi — single-select market (stored as an array). */
  market: string[];
  /** Debt range in USD, one encodeRange value (`1000-50000`, `-0` for no
   *  debt) or [] for no bound. URL param `debt`, read from `state` too. */
  debt: string[];
  /** Collateral range in USD, as `debt`. URL param `coll`. */
  coll: string[];
  /** "" | "liquidated" — positions liquidated at least once. */
  liquidations: string[];
  /** Transaction-count range, one encodeRange value or [] for no bound. */
  tx: string[];
  /** Reserve symbols the position supplies (multi, OR). URL param `supply`. */
  supplying: string[];
}

// No status is written into the page defaults: an empty `status` is "no opinion", and
// listing-visibility.ts resolves it per context — the open accounts on the bare directory,
// every status once the search names an identity. Because the default is contextual rather
// than a selection it draws no chip and no Reset link, and a cleared selection resolves back
// to what the context rests on.
export const AAVE_V3_LIST_DEFAULTS: AaveV3ListFilters = {
  q: "",
  sortBy: "recent",
  sortOrder: "desc",
  status: [],
  ended: [],
  market: [],
  debt: [],
  coll: [],
  liquidations: [],
  tx: [],
  supplying: [],
};

// Values match Liquity V2's (lib/liquity-v2/list-filter-dimensions.tsx) so the
// URL grammar (`?sortBy=debt`) is the same across explorers.
export const AAVE_V3_SORT_OPTIONS: SortOption[] = [
  { value: "recent", label: RECENT_ACTIVITY_LABEL },
  { value: "debt", label: "Debt" },
  { value: "coll", label: "Collateral" },
];

const MARKET_OPTIONS: FilterOptionDef[] = [
  { value: "core", label: "Core" },
  { value: "prime", label: "Prime" },
  { value: "etherfi", label: "EtherFi" },
];

/** The Size panel's price line on Ethereum. */
const AAVE_V3_SIZE_NOTE = "At the latest indexed price per asset, as of the listing's last refresh.";

/** The Size panel's price line on the Base lanes (Aave V3 Base, Seamless),
 *  whose server values each account at the Pool's oracle at a pinned block. */
export const BASE_LENDING_SIZE_NOTE = "At the Pool's oracle at the pinned block.";

const LIQUIDATION_OPTIONS: FilterOptionDef[] = [{ value: "liquidated", label: "Liquidated before" }];

/** One chip per catalog reserve symbol, across the three Pools. */
const SUPPLY_OPTIONS: FilterOptionDef[] = [...new Set(AAVE_V3_CATALOG.map((a) => a.symbol))].map((s) => ({
  value: s,
  label: s,
}));

/** `txTop` is the Transactions slider's top and `sizeNote` the Size panel's
 *  price line; the Base lanes pass their own. */
export function aaveV3ListDimensions(
  txTop: number = AAVE_V3_TX_TOP,
  sizeNote: string = AAVE_V3_SIZE_NOTE,
): SerializableDimension<AaveV3ListFilters>[] {
  return [
    {
      id: "status",
      label: "Status",
      group: "Status",
      cardinality: "single",
      param: "status",
      options: STATUS_CHOICE_OPTIONS,
      // One choice of three in the filter panel; its pill shows only off
      // Open, the resting choice ("Status Closed", ui-jobs 805).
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
      id: "market",
      label: "Market",
      group: "Market",
      cardinality: "single",
      param: "market",
      options: MARKET_OPTIONS,
      get: (f) => f.market,
      set: (f, v) => ({ ...f, market: v }),
    },
    ...sizeDimensions<AaveV3ListFilters>({
      getDebt: (f) => f.debt,
      setDebt: (f, debt) => ({ ...f, debt }),
      getColl: (f) => f.coll,
      setColl: (f, coll) => ({ ...f, coll }),
      panelNote: sizeNote,
      debtAliases: ["state"],
    }),
    {
      id: "liquidations",
      label: "Liquidated before",
      group: "History",
      cardinality: "single",
      param: "liq",
      options: LIQUIDATION_OPTIONS,
      get: (f) => f.liquidations,
      set: (f, v) => ({ ...f, liquidations: v }),
      chipLabel: () => "Liquidated before",
    },
    {
      id: "supplying",
      label: "Supplying",
      group: "Assets",
      cardinality: "multi",
      param: "supply",
      options: SUPPLY_OPTIONS,
      get: (f) => f.supplying,
      set: (f, v) => ({ ...f, supplying: v }),
    },
    transactionsDimension<AaveV3ListFilters>({
      get: (f) => f.tx,
      set: (f, tx) => ({ ...f, tx }),
      top: txTop,
    }),
  ];
}

/** The old Position dropdown's flag for the two Debt ranges it maps to (see
 *  the header); undefined for any other range. */
function debtFacet(debt: string[]): AaveV3DebtFacet | undefined {
  if (debt[0] === "1-") return "borrowing";
  if (debt[0] === "-0") return "supply-only";
  return undefined;
}

/** Map the decoded selection + page onto the V3 fetch params. */
export function aaveV3FiltersToFetchParams(filters: AaveV3ListFilters, page: number): FetchAaveV3PositionsParams {
  const wallet = filters.q.trim();
  return {
    wallet: wallet ? wallet : undefined,
    // All maps to no status filter; Closed asks for closed and liquidated.
    status: aaveV3StatusBuckets(filters) as FetchAaveV3PositionsParams["status"],
    market: filters.market[0] || undefined,
    debt: debtFacet(filters.debt),
    ...usdBounds(filters),
    hasLiquidations: filters.liquidations.includes("liquidated") ? true : undefined,
    supplyAssets: filters.supplying.length > 0 ? filters.supplying : undefined,
    ...transactionBounds(filters.tx),
    sortBy: filters.sortBy as AaveV3PositionSort,
    sortOrder: filters.sortOrder,
    limit: AAVE_V3_ITEMS_PER_PAGE,
    offset: (page - 1) * AAVE_V3_ITEMS_PER_PAGE,
  };
}

/** The fetch params of one page of the Ethereum listing's table. It asks for no
 *  oracle price and no collateral split. */
export function aaveV3TableParams(filters: AaveV3ListFilters, page: number): FetchAaveV3PositionsParams {
  return {
    ...aaveV3FiltersToFetchParams(filters, page),
    amountsOnly: true,
    limit: AAVE_V3_TABLE_ROWS,
    offset: (page - 1) * AAVE_V3_TABLE_ROWS,
  };
}
