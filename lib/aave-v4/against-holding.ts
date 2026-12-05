// Aave V4 → the "Against holding" line (lib/shared/against-holding.ts): a
// spoke position's flows from its reserves' lifetime sums, its balances now
// from the chain read, each token at the oracle's price now.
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
} from "@/lib/shared/against-holding";

/** A balance under this is a rounding leftover: nothing to read. */
const DUST = 1e-9;

export function aaveV4AgainstHolding(o: {
  reserves: readonly ReserveStats[];
  /** USD per token now, by symbol; null where none. */
  priceOf: (symbol: string) => number | null;
  /** The read behind each price, by symbol. */
  sourceOf: (symbol: string) => AaveV4PriceSource | null;
  priceBlock: number | null;
  /** Unix seconds the oracle read was taken, where known. */
  pricedAt: number | null;
  /** The page holds the spoke's whole history. */
  historyComplete: boolean;
}): AgainstHolding | null {
  if (!o.historyComplete) return null;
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
    // The balances now carry the interest: without the chain read there is
    // only the principal, so no figure.
    const principalSupply = r.supplied - r.withdrawn - r.liquidatedCollateral;
    const principalDebt = r.borrowed - r.repaid - r.liquidatedDebt;
    if (r.currentSupplied == null && principalSupply > DUST) return null;
    if (r.currentBorrowed == null && principalDebt > DUST) return null;
    // A balance the chain holds with no event behind it: the history the
    // page holds is behind the chain.
    if ((r.currentSupplied ?? 0) > DUST && !(r.supplied > 0)) return null;
    if ((r.currentBorrowed ?? 0) > DUST && !(r.borrowed > 0)) return null;
    if ((r.currentSupplied ?? 0) > DUST) now.push({ symbol: r.symbol, amount: r.currentSupplied!, side: "held" });
    if ((r.currentBorrowed ?? 0) > DUST) now.push({ symbol: r.symbol, amount: r.currentBorrowed!, side: "owed" });
    const p = o.priceOf(r.symbol);
    prices[r.symbol] =
      p == null ? null : { usd: p, note: aaveV4PriceNote(o.sourceOf(r.symbol), r.symbol, o.priceBlock) };
  }
  return againstHolding({ flows, now, prices, pricedAt: o.pricedAt, block: o.priceBlock, ownerChanged: false });
}
