// A Liquity V2 Trove's lifetime figures, replayed from its events: what was
// deposited, borrowed, repaid, redeemed and liquidated, and the fees and
// interest between them. The Lifetime flows explanation
// (lib/liquity/economics-explanation.tsx) and the overview read them.

import { liquityV2LiquidationSplit } from "@/lib/shared/trove-liquidation";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import type { TroveEconomics as TroveEconomicsType } from "@/types/api/trove";
import { batchRateDebtMove } from "@/lib/liquity/batch-rate-move";
import {
  exactCollAfter,
  exactCollChange,
  exactDebtAfter,
  exactDebtChange,
  exactRateAfter,
  exactUpfrontFee,
} from "@/lib/liquity/utils/interest-calculator";
import { troveLifeDigits, type TroveLifeDigits } from "@/lib/liquity-v2/life-digits";
import type { DecimalSum } from "@/lib/utils/format";
import { interestByDifference } from "@/lib/liquity/interest-by-difference";
import { FORK_ALL_IDS } from "@/lib/shared/fork-config";

/** Minimal event shape — works with both BaseActivityEvent and TimelineEvent */
export interface MinimalEvent {
  timestamp: number;
  context?: { protocol?: string; data?: unknown };
  gas?: { gasCostEth: number; gasCostUsd: number };
}

export function isLiquityMinimal(
  e: MinimalEvent,
): e is MinimalEvent & { context: { protocol: string; data: LiquityContext } } {
  const p = e.context?.protocol;
  return (p === "liquity-v2-troves" || FORK_ALL_IDS.has(p as string)) && !!e.context?.data;
}

export interface TroveMeta {
  collateralType: string;
  stablecoinSymbol: string;
  collateralAmount: number;
  currentDebt: number;
  interestRate: number;
  isInBatch: boolean;
  batchManagementFee: number;
  isZombie: boolean;
  lastActivityAt: number;
  status: "open" | "closed" | "liquidated";
  /** The most recent event's after-state — the row `collateralAmount` and
   *  `currentDebt` are read from, with its raw and origin when delivered. */
  latestState?: LiquityContext["stateAfter"];
}

// ---- Economics calculation from events — the replay, ported unchanged ----

/** A sum in the logs' digits where they are held, else as added. */
const inFull = (digits: DecimalSum | undefined, sum: number) => (digits ? Number(digits.digits) : sum);

export function calculateEconomicsFromEvents(
  events: MinimalEvent[],
): (TroveEconomicsType & { _meta: TroveMeta; digits: TroveLifeDigits }) | null {
  const liquityEvents = events.filter(isLiquityMinimal);
  if (liquityEvents.length === 0) return null;

  // Find troves the wallet actually owns (opened or joined)
  const OPEN_OPS = new Set(["openTrove", "openTroveAndJoinBatch"]);
  const ownedTroveIds = new Set<string>();
  for (const e of liquityEvents) {
    const c = e.context.data;
    if (OPEN_OPS.has(c.operation) && c.troveId) ownedTroveIds.add(c.troveId);
  }

  // Separate third-party events (redeemer/liquidator acting on someone else's trove)
  // from trove-owner events (wallet's own trove operations). Use ownedTroveIds
  // membership rather than the presence of `troveOwner`/`redeemer` fields so
  // the predicate works for both wallet-scoped and trove-scoped event feeds —
  // on a trove page every event is on the displayed (owned) trove, so no
  // redemption gets mis-classified as "against another trove".
  const ownerEvents = liquityEvents.filter((e) => {
    const c = e.context.data;
    if (c.operation === "redeemCollateral" && c.troveId && !ownedTroveIds.has(c.troveId)) return false;
    if (c.operation === "liquidate" && c.troveId && !ownedTroveIds.has(c.troveId)) return false;
    return true;
  });

  // If no owner events remain, this wallet is a pure redeemer/liquidator — return null
  if (ownerEvents.length === 0) return null;

  // Sort chronologically
  const sorted = [...ownerEvents].sort((a, b) => a.timestamp - b.timestamp);
  const latest = sorted[sorted.length - 1];
  const ctx = latest.context.data;

  let totalBorrowed = 0;
  let totalRepaid = 0;
  let totalCollateralDeposited = 0;
  let totalCollateralWithdrawn = 0;
  let totalUpfrontFees = 0;
  let totalGasCostEth = 0;
  let totalGasCostUsd = 0;

  // Redemption metrics
  let redemptionDebtCleared = 0;
  let redemptionCollLost = 0;
  let redemptionCollValue = 0;
  let redemptionFeesRetained = 0;
  let hasRedemptions = false;

  // Liquidation metrics
  let liquidationDebtCleared = 0;
  let liquidationCollSurplus = 0;
  let surplusUnread = false;
  let hasLiquidations = false;

  // Each Trove's previous event: a wallet-scoped feed interleaves its Troves.
  const previousByTrove = new Map<string, MinimalEvent>();
  for (const event of sorted) {
    const c = event.context.data;
    const priorEvent = previousByTrove.get(c.troveId ?? "");
    previousByTrove.set(c.troveId ?? "", event);

    // Gas — only count gas the Trove owner actually paid. Passive events
    // (redemption/liquidation/pending-debt application) are sent by a third party
    // (the redeemer or liquidator pays), so their gas is not the owner's cost.
    const isPassiveOp =
      c.operation === "redeemCollateral" || c.operation === "liquidate" || c.operation === "applyPendingDebt";
    if (event.gas && !isPassiveOp) {
      totalGasCostEth += event.gas.gasCostEth;
      totalGasCostUsd += event.gas.gasCostUsd;
    }

    if (c.operation === "redeemCollateral") {
      hasRedemptions = true;
      if (c.troveOperation) {
        const debtCleared = Math.abs(exactDebtChange(c));
        redemptionDebtCleared += debtCleared;
        const collLost = Math.abs(exactCollChange(c));
        redemptionCollLost += collLost;
        redemptionCollValue += collLost * c.collateralPrice;
      }
      if (c.redemption) {
        const fee = parseFloat(c.redemption.redemptionFee) || 0;
        redemptionFeesRetained += fee;
      }
      continue;
    }

    if (c.operation === "liquidate") {
      hasLiquidations = true;
      if (c.troveOperation) {
        liquidationDebtCleared += Math.abs(exactDebtChange(c));
      }
      if (liquityV2LiquidationSplit(c)?.state === "unread") surplusUnread = true;
      if (c.liquidation) {
        liquidationCollSurplus += c.liquidation.collSurplus;
      }
      continue;
    }

    // Standard trove operations
    if (c.troveOperation) {
      const debtChange = exactDebtChange(c);
      const collChange = exactCollChange(c);

      if (debtChange > 0) totalBorrowed += debtChange;
      else if (debtChange < 0) totalRepaid += Math.abs(debtChange);

      if (collChange > 0) totalCollateralDeposited += collChange;
      else if (collChange < 0) totalCollateralWithdrawn += Math.abs(collChange);

      totalUpfrontFees += exactUpfrontFee(c);
    } else {
      // A batch manager's rate change carries no TroveOperation log; inside the
      // 7-day cooldown its upfront fee is the share of the debt's move that the
      // event row and the Lifetime flows replay name.
      totalUpfrontFees +=
        batchRateDebtMove(c, priorEvent as BaseActivityEvent | undefined, event as BaseActivityEvent)?.upfront ?? 0;
    }
  }

  // One sum for every place that states it: the overview, the lifetime figures and their receipts.
  const digits = troveLifeDigits(sorted);
  redemptionDebtCleared = inFull(digits.redeemed, redemptionDebtCleared);
  redemptionCollLost = inFull(digits.redeemedColl, redemptionCollLost);
  liquidationDebtCleared = inFull(digits.liquidated, liquidationDebtCleared);

  const realizedPL = redemptionDebtCleared - redemptionCollValue;

  const liquidatedCollateral = sorted
    .filter((e) => e.context.data.operation === "liquidate" && e.context.data.troveOperation)
    .reduce((sum, e) => sum + Math.abs(exactCollChange(e.context.data)), 0);
  const liquidatedCollSeized = inFull(digits.seized, Math.max(0, liquidatedCollateral - liquidationCollSurplus));

  const netCollateralChange =
    totalCollateralDeposited - totalCollateralWithdrawn - liquidatedCollateral - redemptionCollLost;

  const interestAndManagementFees = interestByDifference({
    position: { totalBorrowed, totalRepaid },
    costs: { totalUpfrontFees },
    redemption: { totalDebtCleared: redemptionDebtCleared },
    liquidation: { totalDebtCleared: liquidationDebtCleared },
  });

  return {
    redemption: hasRedemptions
      ? {
          totalDebtCleared: redemptionDebtCleared,
          totalCollateralLost: redemptionCollLost,
          totalCollateralValueAtRedemption: redemptionCollValue,
          totalFeesRetained: redemptionFeesRetained,
          realizedPL,
        }
      : null,
    liquidation: hasLiquidations
      ? {
          totalDebtCleared: liquidationDebtCleared,
          totalCollateralSeized: surplusUnread ? null : liquidatedCollSeized,
          totalCollateralSurplus: surplusUnread ? null : liquidationCollSurplus,
        }
      : null,
    gas: {
      totalGasUsed: 0,
      totalGasCostEth,
      totalGasCostUsd,
    },
    costs: {
      totalInterestPaid: interestAndManagementFees,
      totalUpfrontFees,
      totalManagementFees: 0,
    },
    position: {
      totalBorrowed,
      totalRepaid,
      totalCollateralDeposited,
      totalCollateralWithdrawn,
      netCollateralChange,
    },
    digits,
    _meta: {
      collateralType: ctx.collateralType,
      stablecoinSymbol: ctx.assetType || "BOLD",
      collateralAmount: exactCollAfter(ctx),
      currentDebt: exactDebtAfter(ctx),
      interestRate: exactRateAfter(ctx),
      isInBatch: ctx.isInBatch,
      batchManagementFee: ctx.batchUpdate?.annualManagementFee ?? 0,
      isZombie: ctx.isZombieTrove,
      lastActivityAt: latest.timestamp,
      latestState: ctx.stateAfter,
      status:
        exactDebtAfter(ctx) === 0 && exactCollAfter(ctx) === 0
          ? "closed"
          : ctx.operation === "liquidate"
            ? "liquidated"
            : "open",
    },
  };
}

/** The clock a Trove's interest accrues to: `now`, or the branch's shutdown
 *  where that came first (ui-jobs 626; liquity-flows.ts caps the replay the
 *  same way). */
export function liquityAccrualNow(now: number, shutdownAt: number | null | undefined): number {
  return shutdownAt != null ? Math.min(now, shutdownAt) : now;
}
