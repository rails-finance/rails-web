// The wire shapes of rails-server's /api/lido-lend routes. Each is the matching
// /api/morpho route's shape (rails-server api/src/routes/morpho.ts) with
// Lido's additions marked; the server half adds them (rails-ops
// TO-DO-lido-lend-scoping.md, Build). Raw integers travel as decimal strings.
// No imports, so the unit tests read it.

import type { LidoLendEventType } from "../shared/types/event-shape";

/** GET /positions → one row per (market, account). Morpho's row, plus the
 *  lender axis and the controller's collateral split. */
export interface RawLidoLendPositionRow {
  /** Bare hex market id (Morpho's `market`). */
  market: string;
  /** The account (Morpho's column name). */
  borrower: string;
  coll_raw: string;
  borr_raw: string;
  bsh_raw: string;
  status: "open" | "closed" | "liquidated";
  liquidated: boolean;
  market_params: string;
  event_count: string;
  first_block: string;
  last_block: string;
  last_ts: string | null;
  last_tx_hash: string | null;
  total_borrow_assets: string | null;
  total_borrow_shares: string | null;
  state_block: string | null;
  state_read_at: string | null;
  state_stale: boolean | null;
  tx_count: number | null;
  timeline_tx_count: number | null;
  bad_debt_raw: string | null;
  /** Lido: the account's supply shares, and the market's supply totals they
   *  price at (toAssetsDown). */
  ssh_raw?: string | null;
  total_supply_assets?: string | null;
  total_supply_shares?: string | null;
  /** Lido: the controller's split of `coll_raw` (raw collateral units) at
   *  `split_block`, and when the activating part can become active. */
  active_raw?: string | null;
  activating_raw?: string | null;
  dust_raw?: string | null;
  unlock_time?: string | null;
  split_block?: string | null;
  /** Lido: GuardianSignals bans the account in this market now. */
  banned?: boolean | null;
}

export interface RawLidoLendPositionsResponse {
  rows: RawLidoLendPositionRow[];
  total: number;
  limit: number;
  offset: number;
}

/** A Settle log, from the side of the row's account. Raw integers. */
export interface RawLidoLendSettle {
  role: "lender" | "borrower";
  caller: string;
  /** onBehalf: the lender whose supply shares burned. */
  on_behalf: string;
  borrower: string;
  receiver: string;
  supply_shares_burned: string;
  borrow_assets_canceled: string;
  borrow_shares_canceled: string;
  seized_assets: string;
  /** The settle ran inside the vault's fallback exit (same transaction). */
  via_vault?: boolean;
}

/** The vault's FallbackExit log. Raw integers. */
export interface RawLidoLendFallbackExit {
  caller: string;
  owner: string;
  receiver: string;
  shares_burned: string;
  shares_settled: string;
  assets_withdrawn: string;
  collateral_seized: string;
  debt_canceled: string;
}

/** A controller log (FrozenSet, Paused, Resumed, SupplyCapSet) or a
 *  GuardianSignals ban. Raw integers. */
export interface RawLidoLendControl {
  account?: string | null;
  by?: string | null;
  pause_seconds?: string | null;
  supply_cap?: string | null;
  previous_supply_cap?: string | null;
}

/** GET /position/:positionId/timeline → one row per event, Morpho's row plus
 *  Lido's kinds and their fields. */
export interface RawLidoLendTimelineRow {
  src: LidoLendEventType;
  coll: string;
  borr: string;
  bsh: string;
  coll_after?: string | null;
  borr_after?: string | null;
  bsh_after?: string | null;
  debt_before?: string | null;
  debt_after?: string | null;
  interest_prev?: string | null;
  tx: string;
  log_index: number;
  block_number: string;
  block_timestamp: string | null;
  tx_from: string | null;
  caller: string | null;
  price_raw?: string | null;
  price_block?: string | null;
  tx_gas_used?: string | null;
  tx_gas_price?: string | null;
  is_open?: boolean;
  /** Lido: the supply side, raw loan units (shares at the market's totals). */
  supply_delta?: string | null;
  supply_before?: string | null;
  supply_after?: string | null;
  /** Lido: the controller's split after the row, raw collateral units. */
  active_after?: string | null;
  activating_after?: string | null;
  dust_after?: string | null;
  unlock_time?: string | null;
  settle?: RawLidoLendSettle | null;
  fallback_exit?: RawLidoLendFallbackExit | null;
  control?: RawLidoLendControl | null;
}

export interface RawLidoLendTimelineResponse {
  positionId: string;
  marketId: string;
  owner: string;
  marketParams: string | null;
  rows: RawLidoLendTimelineRow[];
  totalEvents: number;
  truncated?: boolean;
  cutoffBlock?: number | null;
}

/** GET /market-state: Morpho's shape. `markets` rows are
 *  [id, totalSupplyAssets, totalSupplyShares, totalBorrowAssets,
 *  totalBorrowShares, lastUpdate, fee]. */
export interface RawLidoLendMarketState {
  chainId: 1;
  blockNumber: number;
  columns: readonly string[];
  markets: [string, string, string, string, string, string, string][];
  unreplayed: string[];
  source: string;
}

/** One controller change on the market's record. */
export interface RawLidoLendControlChange {
  kind: Extract<LidoLendEventType, "frozen" | "unfrozen" | "paused" | "resumed" | "supply_cap_set">;
  block_number: string;
  block_timestamp: string | null;
  tx: string;
  by?: string | null;
  pause_seconds?: string | null;
  supply_cap?: string | null;
}

/** GET /market-controls?market= (new; no Morpho twin): the controller's state
 *  at the index's block, and every change to it. */
export interface RawLidoLendMarketControls {
  marketId: string;
  blockNumber: number;
  blockTimestamp: number | null;
  controller: string;
  /** Raw loan units; "0" is uncapped. */
  supply_cap: string;
  frozen: boolean;
  /** Unix seconds the pause runs to; null while not paused. */
  paused_until: string | null;
  settlement_enabled: boolean;
  /** Accounts GuardianSignals bans in this market now. */
  banned_accounts: number;
  changes: RawLidoLendControlChange[];
}
