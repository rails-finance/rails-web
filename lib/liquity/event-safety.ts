// A Liquity V2 event's safety figures, all at this event's oracle price
// (BRIEF 7.3: the event's price is the default for every value, ratio and
// liquidation price). Comparing the ratio before and after at one price
// separates the owner's act from the market's move; the market's move since
// the previous event is its own figure.
//
//   ratio            = collateral × price ÷ debt
//   liquidation price = debt × MCR ÷ collateral   (MCR: the branch constant,
//                                                  lib/liquity/asset-catalog.ts)

import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import { isLiquityEvent } from "@/lib/shared/types/activity";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { batchRateDebtMove } from "@/lib/liquity/batch-rate-move";
import {
  collJustBefore,
  debtJustBefore,
  exactCollAfter,
  exactCollBefore,
  exactCollChange,
  exactCollRedist,
  exactDebtAfter,
  exactDebtBefore,
  exactDebtChange,
  exactDebtRedist,
} from "@/lib/liquity/utils/interest-calculator";

/** How much of the trove's runway (the fraction the price could fall
 *  before the branch minimum, read at the previous event) a price move has
 *  to consume to be material. The same 5% is most of the runway of a trove
 *  at 116% and barely a fifth of one at 250%, so the bar is a share of the
 *  distance rather than a flat percentage. */
const RUNWAY_SHARE = 0.25;

export interface LiquityEventSafety {
  /** This event's oracle price (a liquidation's: the price it ran at). */
  price: number;
  /** The collateral and debt just before the event, with what the trove owed
   *  and no event had recorded: the interest, the batch's management fee and
   *  any redistribution. Null where the event's log does not give them. */
  collBefore: number | null;
  debtBefore: number | null;
  /** Collateral ratio before the event at this event's price, percent. */
  crBefore: number | null;
  /** Collateral ratio after the event, percent. */
  crAfter: number | null;
  /** The branch's minimum collateral ratio as a multiple (1.1 = 110%). */
  mcr: number;
  liqPriceBefore: number | null;
  liqPriceAfter: number | null;
  /** The previous event's price, where it has one. */
  prevPrice: number | null;
  /** The price's relative move since the previous event (−0.53 = −53%). */
  priceChange: number | null;
  /** The move consumed at least RUNWAY_SHARE of the trove's room above the
   *  minimum, as it stood before the move. */
  priceMoveMaterial: boolean;
}

/** The branch's MCR as a multiple, or null on an unknown branch. */
export function branchMcr(collateralType: string | undefined): number | null {
  const key = (collateralType === "ETH" ? "WETH" : (collateralType ?? "")).toLowerCase();
  return LIQUITY_V2_BRANCHES[key]?.mcr ?? null;
}

/** The trove's collateral and debt before the event. Events that log only the
 *  after-state (a redemption, a liquidation, a close the index reset) are
 *  rebuilt from their operation. */
export function liquityBeforeAmounts(ctx: LiquityContext): { coll: number; debt: number } {
  const { stateBefore, stateAfter, troveOperation: op, liquidation } = ctx;
  if (ctx.operation === "liquidate" && liquidation) {
    return {
      debt: liquidation.debtOffsetBySP + liquidation.debtRedistributed,
      coll:
        liquidation.collSentToSP +
        liquidation.collRedistributed +
        liquidation.collSurplus +
        liquidation.collGasCompensation,
    };
  }
  const isRedemption = ctx.operation === "redeemCollateral";
  // At the log's precision: printed at the ledger's decimals, as the
  // ledger's replay reads it.
  if (isRedemption && op && stateAfter) {
    return {
      debt: exactDebtAfter(ctx) + Math.abs(exactDebtChange(ctx)),
      coll: exactCollAfter(ctx) + Math.abs(exactCollChange(ctx)),
    };
  }
  if (ctx.operation === "closeTrove" && op && stateBefore && stateBefore.debt === 0 && stateBefore.coll === 0) {
    return { debt: Math.abs(exactDebtChange(ctx)), coll: Math.abs(exactCollChange(ctx)) };
  }
  return { coll: stateBefore ? exactCollBefore(ctx) : 0, debt: stateBefore ? exactDebtBefore(ctx) : 0 };
}

/** What a liquidation's log counts that no earlier event recorded: the
 *  collateral and debt waiting from other Troves' liquidations. TroveManager
 *  applies them first, so `liquityBeforeAmounts` has them in it, and the
 *  sheet states them on a row of their own (ui-jobs 1348). */
export function liquityWaitingAtLiquidation(ctx: LiquityContext): { coll: number; debt: number } {
  if (ctx.operation !== "liquidate" || !ctx.liquidation) return { coll: 0, debt: 0 };
  return { coll: Math.max(0, exactCollRedist(ctx)), debt: Math.max(0, exactDebtRedist(ctx)) };
}

/** The collateral and debt just before the event, null where its log does not
 *  give them. A liquidation's log states the trove's whole debt and
 *  collateral. A batch manager's rate change logs no operation: it moves no
 *  collateral, and the upfront fee an early change charges is worked from the
 *  debt's move (`batchRateDebtMove`). A run of events has no one log for what
 *  stood before it. */
function justBefore(
  ctx: LiquityContext,
  previousEvent?: BaseActivityEvent,
  currentEvent?: BaseActivityEvent,
): { coll: number | null; debt: number | null } {
  if (ctx.operation === "liquidate" && ctx.liquidation) return liquityBeforeAmounts(ctx);
  if (ctx.noChangeRun) return { coll: null, debt: null };
  const rate = ctx.troveOperation ? null : batchRateDebtMove(ctx, previousEvent, currentEvent);
  if (rate) return { coll: exactCollAfter(ctx), debt: exactDebtAfter(ctx) - rate.upfront };
  return { coll: collJustBefore(ctx), debt: debtJustBefore(ctx) };
}

/** `currentEvent` is the event `ctx` is of; a batch manager's rate change
 *  needs its time. */
export function liquityEventSafety(
  ctx: LiquityContext,
  previousEvent?: BaseActivityEvent,
  currentEvent?: BaseActivityEvent,
): LiquityEventSafety {
  const price = ctx.operation === "liquidate" && ctx.liquidation ? ctx.liquidation.price : (ctx.collateralPrice ?? 0);
  const recorded = liquityBeforeAmounts(ctx);
  const { coll: collBefore, debt: debtBefore } = justBefore(ctx, previousEvent, currentEvent);
  const collAfter = exactCollAfter(ctx);
  const debtAfter = exactDebtAfter(ctx);
  const mcr = branchMcr(ctx.collateralType) ?? 0;
  const cr = (c: number | null, d: number | null) =>
    price > 0 && c != null && d != null && c > 0 && d > 0 ? ((c * price) / d) * 100 : null;
  const liq = (c: number | null, d: number | null) =>
    mcr > 0 && c != null && d != null && c > 0 && d > 0 ? (d * mcr) / c : null;

  const prevCtx = previousEvent && isLiquityEvent(previousEvent) ? previousEvent.context.data : undefined;
  const prevPrice = prevCtx && prevCtx.collateralPrice > 0 ? prevCtx.collateralPrice : null;
  const priceChange = prevPrice && price > 0 ? price / prevPrice - 1 : null;
  // The room the trove had above the minimum at the previous event: its
  // recorded amounts, at that event's price.
  const crPrev =
    prevPrice && recorded.coll > 0 && recorded.debt > 0 ? (recorded.coll * prevPrice) / recorded.debt : null;
  const runway = crPrev && mcr > 0 ? 1 - mcr / crPrev : null;
  const priceMoveMaterial =
    priceChange != null && runway != null && runway > 0 ? Math.abs(priceChange) / runway >= RUNWAY_SHARE : false;

  return {
    price,
    collBefore,
    debtBefore,
    crBefore: cr(collBefore, debtBefore),
    crAfter: cr(collAfter, debtAfter),
    mcr,
    liqPriceBefore: liq(collBefore, debtBefore),
    liqPriceAfter: liq(collAfter, debtAfter),
    prevPrice,
    priceChange,
    priceMoveMaterial,
  };
}
