// Aave V4 → the "Against holding" line (lib/shared/against-holding.ts): a
// spoke position's flows from its reserves' lifetime sums, its balances now
// from the chain read, each token at the oracle's price now.
//
// The balances are the chain's at its head and the flows the index's, so a
// move the index has not caught up with would count as a gain or a loss. The
// index states no block it has read to, so the chain's block cannot be held
// against it; each balance is bounded instead. Interest only grows a supply
// or a debt, so the balance now stands between what the flows leave
// (principal) and that principal grown at INTEREST_CAP a year over the
// position's life. Outside that, no figure.
//
// Supplied and repaid are the owner's tokens in; withdrawn and borrowed the
// owner's tokens out. A liquidation is the liquidator's act: the collateral
// it seized and the debt it repaid are another party's flows, and reach the
// result only through what the position holds and owes now.

import type { ReserveStats } from "@/lib/aave-v4/spoke-cards";
import { aaveV4PriceNote, type AaveV4PriceSource } from "@/lib/aave-v4/price-notes";
import {
  againstHolding,
  type AgainstHolding,
  type HoldingFlow,
  type HoldingNow,
  type HoldingPrice,
  type PricedAt,
} from "@/lib/shared/against-holding";

/** A balance under this is a rounding leftover: nothing to read. */
const DUST = 1e-9;
/** The most interest a year the bound allows a supply or a debt: 100 %,
 *  far above any rate a V4 hub has paid or charged. */
const INTEREST_CAP = 1;
/** The share of the gross flow the indexed amounts may round by. */
const ROUNDING = 5e-4;
const YEAR_S = 31_536_000;

/** A balance now against what the flows leave of it: within the bound. */
export function balanceInBound(current: number, principal: number, gross: number, years: number): boolean {
  const p = Math.max(0, principal);
  const slack = DUST + ROUNDING * gross;
  return current >= p - slack && current <= p * (1 + INTEREST_CAP * Math.max(0, years)) + slack;
}

export function aaveV4AgainstHolding(o: {
  reserves: readonly ReserveStats[];
  /** USD per token now, by symbol; null where none. */
  priceOf: (symbol: string) => number | null;
  /** The read behind each price, by symbol. */
  sourceOf: (symbol: string) => AaveV4PriceSource | null;
  priceBlock: number | null;
  /** When the oracle read was taken (lib/shared/against-holding.ts). */
  pricedAt: PricedAt;
  /** The page holds the spoke's whole history. */
  historyComplete: boolean;
  /** The chain overlay answered (not stale): the balances now are read. */
  chainRead: boolean;
  /** The position's first event and now, unix seconds: the bound's span. */
  since: number;
  now: number;
}): AgainstHolding | null {
  if (!o.historyComplete || !o.chainRead) return null;
  const years = (o.now - o.since) / YEAR_S;
  const flows: HoldingFlow[] = [];
  const now: HoldingNow[] = [];
  const prices: Record<string, HoldingPrice | null> = {};
  for (const r of o.reserves) {
    const add = (amount: number, dir: HoldingFlow["dir"], by: HoldingFlow["by"]) => {
      if (amount > 0) flows.push({ symbol: r.symbol, amount, dir, by });
    };
    add(r.supplied, "in", "owner");
    add(r.repaid, "in", "owner");
    add(r.withdrawn, "out", "owner");
    add(r.borrowed, "out", "owner");
    add(r.liquidatedCollateral, "out", "other");
    add(r.liquidatedDebt, "in", "other");
    // The balances now carry the interest: every reserve needs its chain read.
    if (r.currentSupplied == null || r.currentBorrowed == null) return null;
    const principalSupply = r.supplied - r.withdrawn - r.liquidatedCollateral;
    const principalDebt = r.borrowed - r.repaid - r.liquidatedDebt;
    if (!balanceInBound(r.currentSupplied, principalSupply, r.supplied, years)) return null;
    if (!balanceInBound(r.currentBorrowed, principalDebt, r.borrowed, years)) return null;
    if (r.currentSupplied > DUST) now.push({ symbol: r.symbol, amount: r.currentSupplied, side: "held" });
    if (r.currentBorrowed > DUST) now.push({ symbol: r.symbol, amount: r.currentBorrowed, side: "owed" });
    const p = o.priceOf(r.symbol);
    prices[r.symbol] =
      p == null ? null : { usd: p, note: aaveV4PriceNote(o.sourceOf(r.symbol), r.symbol, o.priceBlock) };
  }
  return againstHolding({ flows, now, prices, pricedAt: o.pricedAt, block: o.priceBlock, ownerChanged: false });
}
