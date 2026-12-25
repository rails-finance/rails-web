import { movedRow, TRACE } from "@/lib/aave-v4/hub-rows";
import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";

/** A held-debt asset paired with its variable borrow rate. */
export interface AaveV4DebtRate {
  symbol: string;
  /** Variable borrow APR as a decimal string, e.g. "0.0435" = 4.35%. */
  apr: string;
  /** The hub the debt is drawn from: one token has a rate on each. */
  hub?: string;
  /** The rate of the reserve the event moved. */
  own?: true;
}

/** What a rate is kept under between events: its token and hub. */
export const rateKey = (r: { symbol: string; hub?: string }): string => `${r.symbol}|${r.hub ?? ""}`;

/** Per-asset borrow rates for the debt this position holds, in display order.
 *
 *  Each entry pairs a held-debt asset with the TRUE per-block variable borrow
 *  rate the server attaches to it (`allDebts[].borrowAPR`, derived from the
 *  hub's on-chain `drawnRate`). One entry per token and hub, with the event's
 *  moved/primary reserve first so the leg the event acted
 *  on leads — the rest follow in `allDebts` order.
 *
 *  This is what makes the rate ASSET-AWARE: a position holding both USDC and
 *  USDT debt carries two different rates, and each card row labels which is
 *  which instead of silently surfacing whichever happened to be first.
 *
 *  Falls back to a single inferred entry (`ctx.borrowAPR` against the primary
 *  reserve) when the per-block pipeline hasn't enriched any debt item — the
 *  MV's inferred rate is noisy and runs ~0.5–0.7pp high for closely-spaced
 *  events, so it's a last resort. Returns [] when no rate is known. */
export function borrowRatesByDebt(ctx: AaveV4Context): AaveV4DebtRate[] {
  const debts = ctx.allDebts ?? [];
  if (!debts.some((d) => d.borrowAPR != null)) {
    return ctx.borrowAPR && ctx.reserveSymbol
      ? [
          {
            symbol: ctx.reserveSymbol,
            apr: ctx.borrowAPR,
            hub: ctx.hub,
            ...(Number(ctx.debtAfter) > TRACE ? { own: true } : {}),
          },
        ]
      : [];
  }
  const moves = ctx.eventType === "borrow" || ctx.eventType === "repay" || ctx.eventType === "liquidation";
  const own = moves
    ? movedRow(debts, { symbol: ctx.reserveSymbol, hub: ctx.hub, after: ctx.debtAfter })
    : debts.findIndex((d) => d.symbol === ctx.reserveSymbol && (!d.hub || !ctx.hub || d.hub === ctx.hub));
  const rank = (i: number) => (i === own ? 0 : debts[i].symbol === ctx.reserveSymbol ? 1 : 2);
  const seen = new Set<string>();
  return debts
    .map((_, i) => i)
    .sort((a, b) => rank(a) - rank(b) || a - b)
    .flatMap((i) => {
      const { symbol, hub, borrowAPR } = debts[i];
      if (borrowAPR == null || seen.has(rateKey(debts[i]))) return [];
      seen.add(rateKey(debts[i]));
      return [{ symbol, apr: borrowAPR, hub, ...(i === own ? { own: true as const } : {}) }];
    });
}

/** The borrow rate of the reserve an event moved, as a decimal string, or
 *  undefined where the event leaves nothing owed on it. For the header pill,
 *  which stands beside that asset; `borrowRatesByDebt` has every debt's. */
export function movedBorrowAPR(ctx: AaveV4Context): string | undefined {
  return borrowRatesByDebt(ctx).find((r) => r.own)?.apr;
}
