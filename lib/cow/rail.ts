// rails-server's CoW rail answer (GET /api/cow/rail/:address, api/src/routes/
// cowRail.ts; ui-jobs 988): one wallet's CoW trades on Ethereum as rail-map
// figures, and with `?trade=<id>` one trade's place among them. Snake case and
// lower-case addresses, as the server writes them. Pure, and imports nothing
// through `@/`: scripts/test loads it directly.

import type { CowTrade, CowRouteKind } from "./types";

export type CowRailRoute = CowRouteKind;

/** The routes in the map's order. */
export const COW_RAIL_ROUTES: readonly CowRailRoute[] = ["direct", "aave_adapter", "ethflow"];

/** The ETH group's id and the rest's (rails-server services/cow-rail.ts). */
export const COW_ETH_GROUP = "eth";
export const COW_OTHER_GROUP = "other";

export interface CowRailGroup {
  /** "eth", a token address, or "other". */
  id: string;
  /** "ETH · WETH", the token's symbol (or its address without one), or "Other". */
  label: string;
  tokens: string[];
  token_count: number;
  /** Trades with either side in the group. */
  trades: number;
}

export interface CowRailPair {
  route: CowRailRoute;
  /** Group ids. */
  sell: string;
  buy: string;
  trades: number;
}

export interface CowRailHistoryFrom {
  block: number | null;
  timestamp: number | null;
  reason: string | null;
}

/** One trade's place (`?trade=`): n counts from 1 at the oldest; past the heavy gate n and of are null and the
 *  neighbours still come. `row` is the trade as the trades route answers it. */
export interface CowRailTradePlace {
  id: string;
  n: number | null;
  of: number | null;
  older: string | null;
  newer: string | null;
  row: CowTrade;
}

export interface CowRailAnswer {
  status: "ok" | "too_heavy";
  reason: string | null;
  address: string;
  chain: 1;
  served_thru_block: {
    trades: number;
    ethflow_below_seam: number | null;
    ethflow_from_seam: number;
    adapter_pairs: number | null;
  };
  history_from: { trades: CowRailHistoryFrom; ethflow: CowRailHistoryFrom };
  not_counted: string[];
  not_counted_reason: Record<string, string>;
  adapter_trades: "read" | "unread";
  ethflow_trades: "read" | "unread";
  ethflow_unhashed: number;
  route_totals: Record<CowRailRoute, number> | null;
  groups: CowRailGroup[] | null;
  route_pairs: CowRailPair[] | null;
  receivers: { route: CowRailRoute; receiver: string; trades: number }[] | null;
  signal_totals: { ethflow_refunded: number; ethflow_invalidated: number } | null;
  /** "YYYY-MM" → trades, UTC, the whole history (with `?token=`, the trades with either side among them). */
  months: Record<string, number> | null;
  total_trades: number | null;
  trade?: CowRailTradePlace;
}

/** The months as the heatmap's life days: each month's count on its first UTC day, keyed by that day's start in
 *  seconds. A month the answer does not name has no key. */
export function cowMonthDays(months: Record<string, number> | null | undefined): Map<number, number> {
  const out = new Map<number, number>();
  for (const [k, v] of Object.entries(months ?? {})) {
    const m = /^(\d{4})-(\d{2})$/.exec(k);
    if (!m || !(v > 0)) continue;
    out.set(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) / 1000, v);
  }
  return out;
}

/** What the Date grid can draw from a rail read: the months' counts; "heavy" where the wallet is past the rail's
 *  gate (`status` too_heavy, `months` null), whose grid is unshaded and still picks a month; "failed" otherwise. */
export type CowMonthsRead = { state: "ok"; days: Map<number, number> } | { state: "heavy" } | { state: "failed" };

export function cowMonthsRead(
  ok: boolean,
  body: (Partial<Pick<CowRailAnswer, "status" | "months">> & { success?: boolean }) | null,
): CowMonthsRead {
  if (!ok || !body || body.success === false) return { state: "failed" };
  if (body.status === "too_heavy") return { state: "heavy" };
  if (body.months == null) return { state: "failed" };
  return { state: "ok", days: cowMonthDays(body.months) };
}

/** The unshaded grid's rows: each year from the wallet's first trade to its last, its twelve months as
 *  `year * 12 + month` keys, and whether each lies within the span. */
export function cowMonthRows(
  first: number,
  last: number,
): { year: number; months: { idx: number; within: boolean }[] }[] {
  const idx = (ts: number) => {
    const d = new Date(ts * 1000);
    return d.getUTCFullYear() * 12 + d.getUTCMonth();
  };
  const a = idx(Math.min(first, last));
  const b = idx(Math.max(first, last));
  const rows = [];
  for (let y = Math.floor(a / 12); y <= Math.floor(b / 12); y++)
    rows.push({
      year: y,
      months: Array.from({ length: 12 }, (_, m) => ({ idx: y * 12 + m, within: y * 12 + m >= a && y * 12 + m <= b })),
    });
  return rows;
}
