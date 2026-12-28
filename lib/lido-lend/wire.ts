// What rails-server's /api/lido-lend routes send (rails-server
// api/src/routes/lido-lend.ts), as the web reads it. The row types are the
// server's, mirrored in lib/shared/types/event-shape.ts; this file holds the
// envelopes. Amounts are raw integers as strings. The web's own view (human
// units, the settle, exit and control details) is built from these in
// lib/lido-lend/view.ts and lib/lido-lend/rows.ts.
// Relative imports only, so the unit tests read it.

import type { LidoLendPositionRow, LidoLendPositionSide, LidoLendTimelineRow } from "../shared/types/event-shape";

/** A token the answer names, by address. */
export type RawTokenScales = Record<string, { symbol: string; decimals: number }>;

/** GET /positions. */
export interface RawLidoLendPositionsResponse {
  rows: LidoLendPositionRow[];
  total: number;
  limit: number;
  offset: number;
  tokens?: RawTokenScales;
  /** The counts by action hold a transfer to oneself once. Absent from an api
   *  that counts its two legs. */
  selfTransfersOnce?: boolean;
  marketState?: { refreshSet: string; horizonMinutes: number };
}

/** The controller's state per market, as /market-state and the timeline carry it. */
export interface RawLidoLendControls {
  controller: string | null;
  settlementEnabled: boolean;
  frozen: boolean;
  /** Raw loan units; null where never set. */
  supplyCap: string | null;
  /** The pause's end, unix seconds, null where never paused. */
  pausedUntil: number | null;
}

/** GET /position/:positionId/timeline. Rows come flat (`grouped` false). */
export interface RawLidoLendTimelineResponse {
  positionId: string;
  /** 0x-prefixed. */
  marketId: string;
  owner: string;
  marketParams: string | null;
  tokens?: RawTokenScales;
  rows: LidoLendTimelineRow[];
  grouped: false;
  sides: LidoLendPositionSide[];
  /** Every log of the history. */
  totalEvents: number;
  /** The history's events by action: its logs less the activation steps
   *  that ride a core action (rails-server services/lido-lend-count.ts, the
   *  rule of ./same-tx.ts). Absent from an api that predates it. */
  totalActions?: number;
  /** The counts by action hold a transfer to oneself once. Absent from an api
   *  that counts its two legs. */
  selfTransfersOnce?: boolean;
  truncated: boolean;
  /** The end the row cap left out; null where it left out none. Absent from an
   *  api that keeps the oldest rows of a truncated history. */
  cut?: "older" | null;
  cutoffBlock: number | null;
  span: { from: number; to: number } | null;
  controls: RawLidoLendControls | null;
  indexedTo: number | null;
}

/** GET /market-state: Morpho's shape, plus the controls per market. */
export interface RawLidoLendMarketState {
  chainId: number;
  blockNumber: number;
  columns: string[];
  /** [id, totalSupplyAssets, totalSupplyShares, totalBorrowAssets,
   *  totalBorrowShares, lastUpdate, fee]; the id without 0x. */
  markets: [string, string, string, string, string, string, string][];
  unreplayed: string[];
  source?: string;
  controls?: Record<string, RawLidoLendControls>;
}

/** One controller change on the market's record, newest first. */
export interface RawLidoLendControlChange {
  kind: "frozen" | "unfrozen" | "paused" | "resumed" | "supply_cap_set";
  block_number: string;
  block_timestamp: string | null;
  tx: string;
  by?: string;
  /** paused only. */
  pause_seconds?: string | null;
  /** supply_cap_set only: raw loan units. */
  supply_cap?: string | null;
}

/** GET /market-controls?market=<id>. */
export interface RawLidoLendMarketControls {
  marketId: string;
  /** The copy worker's sealed block; null before it has one. */
  blockNumber: number | null;
  /** Always null: the tables hold no time for the sealed block. */
  blockTimestamp: null;
  controller: string;
  /** Raw loan units; "0" when never capped. */
  supply_cap: string;
  frozen: boolean;
  /** The pause's end while it is still ahead, else null. */
  paused_until: string | null;
  settlement_enabled: boolean;
  banned_accounts: number;
  /** Newest first, at most the newest 1,000 (the route's MAX_CONTROL_CHANGES). */
  changes: RawLidoLendControlChange[];
}
