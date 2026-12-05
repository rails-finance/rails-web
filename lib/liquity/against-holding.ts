// A Liquity-family Trove → the "Against holding" line
// (lib/shared/against-holding.ts): the Trove's flows from its replayed events
// (lib/shared/liquity-flows.ts), its balances now from the live read, the
// collateral at the branch's price now and the debt token at the price the
// page gives it (Liquity V2: the Curve pool's, else its $1 face).
//
// The owner's acts: a deposit or a repayment is a token in; a withdrawal or a
// borrow a token out (the TroveOperation's moves, so an upfront fee, which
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
//
// The live read is the chain's at its head and the events the index's. The
// figure stands only where the two agree on the Trove's last event: the
// collateral now less its pending redistribution gain is the last event's
// collateral, and the recorded debt its debt. A batch member's recorded debt
// moves with the batch, so there its batch debt shares stand in: they change
// only at the Trove's own events, and the head's must equal the last event's.
// A Trove the chain has closed and the index still holds open fails the same
// test.

import {
  againstHolding,
  type AgainstHolding,
  type HoldingFlow,
  type HoldingNow,
  type HoldingPrice,
  type PricedAt,
} from "@/lib/shared/against-holding";
import { LQ, replayLiquity, type LiquityFlowEvent } from "@/lib/shared/liquity-flows";

/** The owner's buckets of the replay, and which way each moves tokens. */
const OWNER_LEGS: Record<string, HoldingFlow["dir"]> = {
  [LQ.deposited]: "in",
  [LQ.repaid]: "in",
  [LQ.withdrawn]: "out",
  [LQ.borrowed]: "out",
};

/** A Liquity V2 collateral price's note: its read names no block. */
export const liquityNoBlockNote = (note: string): string => `${note}, read with this page`;

/** Why the debt token counts at its face: the pool's read failed, the
 *  pool did not exist at the block read, or the page reads no pool price. */
export type FaceWhy = "failed" | "no-pool" | "unread";

const FACE_WHY: Record<FaceWhy, string> = {
  failed: "the Curve pool's price was not read",
  "no-pool": "the Curve BOLD/USDC pool did not exist at the block read",
  unread: "this page reads no Curve pool price for this Trove",
};

/** The debt token at its $1 face, with why the pool's price stands aside. */
export const debtFacePrice = (symbol: string, why: FaceWhy): HoldingPrice => ({
  usd: 1,
  face: true,
  note: `$1, ${symbol}'s face: one ${symbol} counts as one dollar; ${FACE_WHY[why]}`,
});

/** Two share counts agree as integers; a figure that is not one agrees
 *  with nothing. */
function sameShares(a: string, b: string): boolean {
  try {
    return BigInt(a) === BigInt(b);
  } catch {
    return false;
  }
}

/** Two balances agree to the float's last digits. */
const tol = (v: number) => 1e-9 * Math.max(1, Math.abs(v));
const near = (a: number, b: number) => Math.abs(a - b) <= tol(Math.max(Math.abs(a), Math.abs(b)));

export function liquityAgainstHolding(o: {
  events: readonly LiquityFlowEvent[];
  collSymbol: string;
  debtSymbol: string;
  /** What the Trove holds and owes now (the live read: `coll` and `debt`
   *  with the pending redistribution and the interest, `collRedist` the
   *  pending collateral gain, `debtRecorded` the debt as last written,
   *  `batchShares` the Troves record's batchDebtShares as an integer string,
   *  absent where the read states none); null on a closed Trove. A Trove
   *  open with no live read has no figure. */
  live: {
    coll: number;
    debt: number;
    collRedist: number;
    debtRecorded: number;
    batched: boolean;
    batchShares?: string;
  } | null;
  open: boolean;
  /** The collateral's price now, and whose. */
  collPrice: HoldingPrice | null;
  /** The debt token's price now; absent, its $1 face. */
  debtPrice?: HoldingPrice | null;
  /** A liquidation's surplus was claimed. */
  surplusClaimed: boolean;
  /** The gas compensation and its token's price now, where the family has
   *  one; it counts only on a liquidated Trove. */
  gasComp?: { symbol: string; amount: number; price: HoldingPrice | null } | null;
  /** The Trove's NFT passed to another wallet. */
  ownerChanged: boolean;
  /** When the prices were read (lib/shared/against-holding.ts). */
  pricedAt: PricedAt;
}): AgainstHolding | null {
  if (o.open && !o.live) return null;
  const flows: HoldingFlow[] = [];
  const now: HoldingNow[] = [];
  let surplus = 0;
  let liquidated = false;
  // The replay's legs: each act's moves, the balances' change less what a
  // redistribution, an upfront fee and the interest added.
  const replayed = replayLiquity([...o.events]);
  const last = replayed[replayed.length - 1]?.ev;
  if (o.open && o.live) {
    if (!last) return null;
    if (!near(o.live.coll - o.live.collRedist, last.collAfter)) return null;
    if (o.live.batched) {
      if (o.live.batchShares == null || last.batchSharesAfter == null) return null;
      if (!sameShares(o.live.batchShares, last.batchSharesAfter)) return null;
    } else if (!near(o.live.debtRecorded, last.debtAfter)) return null;
  }
  for (const r of replayed) {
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
    [o.debtSymbol]: o.debtPrice ?? {
      usd: 1,
      face: true,
      note: `$1, ${o.debtSymbol}'s face: one ${o.debtSymbol} counts as one dollar`,
    },
  };
  if (liquidated && o.gasComp) {
    flows.push({ symbol: o.gasComp.symbol, amount: o.gasComp.amount, dir: "in", by: "owner" });
    prices[o.gasComp.symbol] = prices[o.gasComp.symbol] ?? o.gasComp.price;
  }
  return againstHolding({
    flows,
    now,
    prices,
    pricedAt: o.pricedAt,
    blocksPerRow: true,
    ownerChanged: o.ownerChanged,
  });
}
