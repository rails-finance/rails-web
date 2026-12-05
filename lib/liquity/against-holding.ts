// A Liquity-family Trove → the "Against holding" line
// (lib/shared/against-holding.ts): the Trove's flows from its replayed events
// (lib/shared/liquity-flows.ts), its balances now from the live read, the
// collateral at the branch's price now and the debt token at its $1 face.
//
// The owner's acts: a deposit or a repayment is a token in; a withdrawal or a
// borrow a token out (the TroveOperation's own moves, so an upfront fee, which
// adds to the debt and pays the owner nothing, reaches the result through the
// debt owed). A redemption and a liquidation are another party's acts: the
// collateral they take and the debt they clear are left out, and reach the
// result through the balances. A liquidation's collateral surplus is the
// owner's: out once claimed, held while claimable.
//
// The gas compensation (Liquity V2's 0.0375 WETH, paid at the opening into
// the GasPool and refunded at the close) is the owner's token in. It comes
// back at a close and stands in the GasPool while the Trove is open, so it
// changes the result only where a liquidation handed it to the liquidator.

import {
  againstHolding,
  type AgainstHolding,
  type HoldingFlow,
  type HoldingNow,
  type HoldingPrice,
} from "@/lib/shared/against-holding";
import { LQ, replayLiquity, type LiquityFlowEvent } from "@/lib/shared/liquity-flows";

/** The owner's buckets of the replay, and which way each moves tokens. */
const OWNER_LEGS: Record<string, HoldingFlow["dir"]> = {
  [LQ.deposited]: "in",
  [LQ.repaid]: "in",
  [LQ.withdrawn]: "out",
  [LQ.borrowed]: "out",
};

export function liquityAgainstHolding(o: {
  events: readonly LiquityFlowEvent[];
  collSymbol: string;
  debtSymbol: string;
  /** What the Trove holds and owes now (the live read, pending
   *  redistribution and interest included); null on a closed Trove. A Trove
   *  open with no live read has no figure. */
  live: { coll: number; debt: number } | null;
  open: boolean;
  /** The collateral's price now, and whose. */
  collPrice: HoldingPrice | null;
  /** A liquidation's surplus was claimed. */
  surplusClaimed: boolean;
  /** The gas compensation and its token's price now, where the family has
   *  one; it counts only on a liquidated Trove. */
  gasComp?: { symbol: string; amount: number; price: HoldingPrice | null } | null;
  /** The Trove's NFT passed to another wallet. */
  ownerChanged: boolean;
  /** Unix seconds the prices were read. */
  pricedAt: number | null;
}): AgainstHolding | null {
  if (o.open && !o.live) return null;
  const flows: HoldingFlow[] = [];
  const now: HoldingNow[] = [];
  let surplus = 0;
  let liquidated = false;
  // The replay's legs: each act's own moves, the balances' change less what
  // a redistribution, an upfront fee and the interest added.
  for (const r of replayLiquity([...o.events])) {
    const other = r.ev.kind === "redemption" || r.ev.kind === "liquidation";
    if (r.ev.kind === "liquidation") liquidated = true;
    for (const l of r.legs) {
      if (l.bucket === LQ.surplus) {
        surplus += l.amount;
        continue;
      }
      const dir = OWNER_LEGS[l.bucket];
      if (!dir) continue;
      const symbol = l.bucket === LQ.deposited || l.bucket === LQ.withdrawn ? o.collSymbol : o.debtSymbol;
      flows.push({ symbol, amount: l.amount, dir, by: other ? "other" : "owner" });
    }
  }
  if (surplus > 0) {
    if (o.surplusClaimed) flows.push({ symbol: o.collSymbol, amount: surplus, dir: "out", by: "owner" });
    else now.push({ symbol: o.collSymbol, amount: surplus, side: "held" });
  }
  if (o.open && o.live) {
    if (o.live.coll > 0) now.push({ symbol: o.collSymbol, amount: o.live.coll, side: "held" });
    if (o.live.debt > 0) now.push({ symbol: o.debtSymbol, amount: o.live.debt, side: "owed" });
  }
  const prices: Record<string, HoldingPrice | null> = {
    [o.collSymbol]: o.collPrice,
    [o.debtSymbol]: {
      usd: 1,
      face: true,
      note: `$1, ${o.debtSymbol}'s face: one ${o.debtSymbol} counts as one dollar`,
    },
  };
  if (liquidated && o.gasComp) {
    flows.push({ symbol: o.gasComp.symbol, amount: o.gasComp.amount, dir: "in", by: "owner" });
    prices[o.gasComp.symbol] = prices[o.gasComp.symbol] ?? o.gasComp.price;
  }
  return againstHolding({ flows, now, prices, pricedAt: o.pricedAt, block: null, ownerChanged: o.ownerChanged });
}
