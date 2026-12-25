// The figures an f(x) row works out from two balances, in every digit the pool's
// read and the event's log hold. A wstETH amount converted at a block's rate is
// a product, and stays approximate.
//
// Client-safe.

import { decimalAdd, decimalSub, differenceValue } from "@/lib/utils/format";
import type { FxContext } from "@/lib/shared/types/event-shape";
import type { FxSide } from "@/lib/fx/use-event-state";

/** The first amount less the rest; null where one is not held. */
export function fxLess(first: string | null | undefined, ...rest: (string | null | undefined)[]): string | null {
  return rest.reduce<string | null>((n, x) => (n == null ? null : decimalSub(n, x ?? "")), first ?? null);
}

/** What a balance moved by between two reads; null where they print alike: a
 *  difference past a double's digits draws no change. */
export const fxMoved = (after: string | null | undefined, before: string | null | undefined): string | null =>
  Number(after) === Number(before) ? null : fxLess(after, before);

/** The debt a liquidation left unpaid: the debt just before it, less both repayments. */
export const fxUnpaidExact = (before: FxSide | null, ctx: FxContext): string | null =>
  fxLess(before?.debtsExact ?? ctx.debtBefore, ctx.liqFxusdDebts ?? "0", ctx.liqStableDebts ?? "0");

/** The debt a liquidation's log repaid, its two legs together. */
export const fxRepaidExact = (ctx: FxContext): string | null =>
  decimalAdd(ctx.liqFxusdDebts ?? "0", ctx.liqStableDebts ?? "0");

/** The protocol's share of a liquidation, `kept` in the pool's unit: exact
 *  where the pool holds the token sent. */
export function fxKeptExact(
  kept: number,
  before: FxSide,
  after: FxSide,
  ctx: FxContext,
  sameUnit: boolean,
): { value: string; exact: boolean } {
  const value = sameUnit ? fxLess(before.collsExact, after.collsExact, ctx.liqColls ?? "0") : null;
  return value != null
    ? { value, exact: true }
    : { value: differenceValue(kept, before.colls ?? 0).value, exact: false };
}
