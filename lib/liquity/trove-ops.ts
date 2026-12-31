import { runMoves } from "@/lib/liquity/run-moves";
import {
  exactCollChange,
  exactCollRedist,
  exactDebtChange,
  exactDebtRedist,
} from "@/lib/liquity/utils/interest-calculator";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";

/** Display epsilon shared by the header labels, spine icons, and filter keys —
 *  deltas below this render as "no movement". */
export const TROVE_DELTA_EPSILON = 0.01;

/** Debt or collateral taken in from another trove's liquidation counts above
 *  this, the floor both sides share. */
export const REDIST_FLOOR = 1e-9;

/** Liquity V2's minimum trove debt. A repayment can never take debt below it
 *  (short of closing the trove), so automated repay attempts against a trove
 *  already at the floor clamp to the accrued-interest dust — the cause of the
 *  no-change event streams below. */
export const LIQUITY_MIN_DEBT = 2000;

/** One adjustTrove that moved a side, each by less than the display epsilon:
 *  "Small adjustment" (rails-ops TO-DO-ui-jobs 1371). A run is settled by
 *  `runMoves`. */
export function isSmallAdjust(ctx: LiquityContext): boolean {
  if (ctx.operation !== "adjustTrove" || !ctx.troveOperation || ctx.noChangeRun) return false;
  return isUnderEpsilon(ctx) && (exactCollChange(ctx) !== 0 || exactDebtChange(ctx) !== 0);
}

const isUnderEpsilon = (ctx: LiquityContext): boolean =>
  Math.abs(exactDebtChange(ctx)) < TROVE_DELTA_EPSILON && Math.abs(exactCollChange(ctx)) < TROVE_DELTA_EPSILON;

/** An adjustTrove that left both balances as they were: its operation moved
 *  nothing and brought in no redistribution. Automated managers (bots, vault
 *  contracts) emit these when the protocol clamps their requested operation to
 *  nothing — typically a repay against a trove pinned at the 2,000 BOLD
 *  minimum, where only accrued-interest dust is repayable (a wstETH trove
 *  streams one every few minutes). They carry no flows, so calling them
 *  "Adjust" would claim a change that never happened. Header, spine, filter,
 *  and explainer all route through this one predicate. */
export function isNoChangeAdjust(ctx: LiquityContext): boolean {
  if (ctx.operation !== "adjustTrove" || !ctx.troveOperation) return false;
  // A run the api served as one row, where its balances did not change.
  if (ctx.noChangeRun) return runMoves(ctx) === "none";
  return (
    [exactCollChange, exactDebtChange].every((read) => read(ctx) === 0) &&
    [exactCollRedist, exactDebtRedist].every((read) => read(ctx) <= REDIST_FLOOR)
  );
}
