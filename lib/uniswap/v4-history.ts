// A Uniswap V4 position's history as events, from rails-server's token-amount
// answer (rails-ops reference/uniswap-v4-token-amounts-proposal.md §3, §5):
// `history` in V3's shape, every entry carrying its event's receipt, and the
// answer's `historyPending`, `historyFeesUnknown` and `historyFailed`.
//
// The rules read here:
// - one event can sit in two lists (a decrease and its collect, an increase
//   that collected fees), so events are keyed by block, tx index and log index;
// - a "block" fee figure is the block's total, stated on the position's last
//   event in that block; the earlier events there carry 0 and point at it. The
//   total is within n − 1 raw units of what the n events collected (proposal §3);
// - an "unknown" event's collect entry is its principal alone, so the page's
//   collected figures are short by those fees and say how many events;
// - pending, failed or unread, the answer holds no history, and no total is drawn.
//
// Pure, with type imports only: scripts/test/uniswap-v4-history.test.mjs reads it.

import type { UniPositionRead, V4Receipt } from "./types";

export type V4EventKind = "increase" | "decrease" | "collect";

/** One ModifyLiquidity of the position. */
export interface V4EventRow {
  /** `block:txIndex:logIndex`. */
  key: string;
  /** 1 for the first event. */
  n: number;
  block: number;
  /** An increase or decrease; a zero liquidity change is a collect. */
  kind: V4EventKind;
  /** The liquidity added or removed; null on a collect. */
  liquidity: string | null;
  /** The principal moved, raw; "0" on a collect. */
  amount0: string;
  amount1: string;
  v4: V4Receipt;
  /** Where the fees are the block's total: how many events share it, and the one that carries it. */
  blockFees: { events: number; carrier: number; carries: boolean } | null;
}

export type V4HistoryState =
  | { kind: "failed"; attempts: number; error: string | null }
  | { kind: "pending"; events: number }
  | { kind: "unread" }
  | { kind: "read"; events: V4EventRow[]; feesUnknown: number; hookDelta: boolean };

export const v4EventKey = (block: number, v: Pick<V4Receipt, "txIndex" | "logIndex">): string =>
  `${block}:${v.txIndex}:${v.logIndex}`;

/** Block, then tx index, then log index. A tx index missing (a log read above the index's checkpoint)
 *  sorts after the indexed ones in its block. */
function order(a: V4EventRow, b: V4EventRow): number {
  if (a.block !== b.block) return a.block - b.block;
  const ta = a.v4.txIndex ?? Number.MAX_SAFE_INTEGER;
  const tb = b.v4.txIndex ?? Number.MAX_SAFE_INTEGER;
  return ta !== tb ? ta - tb : a.v4.logIndex - b.v4.logIndex;
}

/** The answer's events, in order, each once; empty where the history carries no V4 receipts. */
export function v4Events(h: NonNullable<UniPositionRead["history"]>): V4EventRow[] {
  const rows = new Map<string, V4EventRow>();
  const add = (
    kind: V4EventKind,
    e: { block: number; amount0: string; amount1: string; liquidity?: string; v4?: V4Receipt },
  ) => {
    if (!e.v4) return;
    const key = v4EventKey(e.block, e.v4);
    if (rows.has(key)) return;
    rows.set(key, {
      key,
      n: 0,
      block: e.block,
      kind,
      liquidity: kind === "collect" ? null : (e.liquidity ?? null),
      amount0: kind === "collect" ? "0" : e.amount0,
      amount1: kind === "collect" ? "0" : e.amount1,
      v4: e.v4,
      blockFees: null,
    });
  };
  for (const e of h.increase) add("increase", e);
  for (const e of h.decrease) add("decrease", e);
  // A collect entry whose event is not an increase or decrease is a zero liquidity change.
  for (const e of h.collect) add("collect", e);
  const out = [...rows.values()].sort(order);
  out.forEach((e, i) => (e.n = i + 1));
  // The "block" split: every event of the position in that block carries it, and the last one the total.
  const byBlock = new Map<number, V4EventRow[]>();
  for (const e of out) if (e.v4.feesSplit === "block") byBlock.set(e.block, [...(byBlock.get(e.block) ?? []), e]);
  for (const group of byBlock.values()) {
    const carrier = group[group.length - 1].n;
    for (const e of group) e.blockFees = { events: group.length, carrier, carries: e.n === carrier };
  }
  return out;
}

/** The V4 history's state; null on V3, and on V4 where the answer carries no token amounts. */
export function v4HistoryState(r: UniPositionRead): V4HistoryState | null {
  if (r.version !== "v4") return null;
  if (r.historyFailed) return { kind: "failed", attempts: r.historyFailed.attempts, error: r.historyFailed.error };
  // With the newest events not read, none is being read either, and those before them stand in `archivedHistory`.
  if (r.tail && !r.history) return r.archivedHistory ? null : { kind: "unread" };
  if (r.historyPending && r.historyPending > 0) return { kind: "pending", events: r.historyPending };
  if (!r.history) return null;
  const events = v4Events(r.history);
  if (!events.length) return null;
  const counted = events.filter((e) => e.v4.feesSplit === "unknown").length;
  return {
    kind: "read",
    events,
    feesUnknown: Math.max(counted, r.historyFeesUnknown ?? 0),
    hookDelta: events.some((e) => e.v4.hookDelta),
  };
}
