// A fixture page's stand-in for the live Trove state read: the fixture's
// state after its last event, at that event's block. A fixture page reads
// nothing live (components/shared/page-fixture.tsx), so the figures that
// need the state now ("Against holding") read this one.

import type { TroveStateData } from "../../types/api/troveState";

interface StatedEvent {
  timestamp: number;
  context: {
    data: {
      stateAfter?: {
        debt: number;
        coll: number;
        annualInterestRate: number;
        raw?: { debt?: string; coll?: string; annualInterestRate?: string; batchDebtShares?: string };
      } | null;
    };
  };
}

/** The state after the fixture's last event, as the live read states it,
 *  with no interest or redistribution since; null without a stated event. */
export function fixtureTroveState(events: readonly StatedEvent[]): TroveStateData | null {
  let last: StatedEvent | null = null;
  for (const e of events) if (e.context.data.stateAfter && (!last || e.timestamp > last.timestamp)) last = e;
  const s = last?.context.data.stateAfter;
  if (!s) return null;
  const debtRaw = s.raw?.debt ?? "0";
  const collRaw = s.raw?.coll ?? "0";
  return {
    debt: {
      entire: s.debt,
      entireRaw: debtRaw,
      recorded: s.debt,
      recordedRaw: debtRaw,
      accruedInterest: 0,
      accruedInterestRaw: "0",
      redistGain: 0,
      redistGainRaw: "0",
      weightedRecordedRaw: "0",
      ...(s.raw?.batchDebtShares != null ? { batchDebtSharesRaw: s.raw.batchDebtShares } : {}),
    },
    collateral: { entire: s.coll, entireRaw: collRaw, redistGain: 0, redistGainRaw: "0" },
    rates: {
      annualInterestRate: s.annualInterestRate,
      annualInterestRateRaw: s.raw?.annualInterestRate ?? "0",
      accruedBatchManagementFee: 0,
      accruedBatchManagementFeeRaw: "0",
      lastInterestRateAdjTime: 0,
    },
  };
}
