// Aggregation helpers for collapsed timeline runs (see
// `components/shared/timeline-run-card.tsx`).
//
// A run's header pairs are Σ over the member events' OWN chain deltas, so the
// sum has to respect what those deltas are denominated in: a keeper's
// liquidation burst can repay USDC on one row and USDT on the next, and seize
// WETH on one and wstETH on the next. Summing across symbols would invent a
// figure no chain read supports, so runs sum PER SYMBOL and render one header
// pair per symbol that actually moved.

import type { AssetFlow, OriginEnvelope } from "@/lib/shared/types/event-shape";
import { decimalAdd, formatUnitsExact } from "@/lib/utils/format";

/** One member's contribution to a leg: what moved, and in which asset. */
export interface RunAggregateEntry {
  symbol?: string | null;
  /** The member's own delta, signed or not: the magnitude is summed. A string
   *  is taken for its digits, so it is the integer scaled; a figure that went
   *  through a double is a number, and leaves its sum approximate. */
  amount?: string | number | null;
}

/** A row's amount for a sum: its log's integer, scaled, or the token movement's
 *  where the row traces to no one param; else the row's own text, which on the
 *  Aave V3 family went through a double. */
export function rowAmount(
  shown: string | undefined,
  origin: OriginEnvelope | undefined,
  flow?: AssetFlow,
): string | number | undefined {
  if (origin) return formatUnitsExact(origin.raw, origin.scale);
  if (flow && !flow.decimalsUnread) return formatUnitsExact(flow.amount, flow.tokenDecimals);
  return shown == null ? undefined : Number(shown);
}

/** A leg's sum: the number the header prints, and every digit for the receipt
 *  (null where a member's are not known). */
export interface RunSum {
  value: number;
  exact: string | null;
}

export const NO_SUM: RunSum = { value: 0, exact: "0" };

/** `sum` with one more amount's magnitude; unchanged where it is no number. */
export function addToSum(sum: RunSum, amount: string | number | null | undefined): RunSum {
  if (amount == null) return sum;
  const size = Math.abs(Number(amount));
  if (!Number.isFinite(size)) return sum;
  const digits = typeof amount === "string" ? amount.trim().replace(/^[-+\u2212]/, "") : null;
  const exact = sum.exact != null && digits != null ? decimalAdd(sum.exact, digits) : null;
  return { value: exact != null ? Number(exact) : sum.value + size, exact };
}

/**
 * Sum the magnitudes of `entries` per symbol, in first-seen symbol order.
 *
 * Entries without a symbol, or whose amount is missing or unparseable, are
 * skipped — an unknown denomination cannot join a sum (a symbol-less leg is an
 * omission, not a zero). A symbol whose members all moved 0 still gets a key
 * with value 0; the run card hides a pair whose sum is 0.
 */
export function sumBySymbol(entries: RunAggregateEntry[]): Map<string, RunSum> {
  const out = new Map<string, RunSum>();
  for (const { symbol, amount } of entries) {
    if (!symbol || amount == null || !Number.isFinite(Number(amount))) continue;
    out.set(symbol, addToSum(out.get(symbol) ?? NO_SUM, amount));
  }
  return out;
}
