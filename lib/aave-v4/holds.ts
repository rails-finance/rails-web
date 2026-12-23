// Whether an Aave V4 spoke position is open: the chain read, the shares its
// events state, or the index's status. A price never decides it. Client-safe.

import type { AaveSpokeCardInfo } from "@/lib/aave-v4/spoke-cards";
import type { AaveV4ServedStatus } from "@/lib/api/fetch-aave-v4";
import { holdsNothingOnChain, type AaveV4SpokePositionChainResponse } from "@/lib/api/fetch-aave-v4-spoke-position";
import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** Whether the position holds or owes anything: by the spoke's read, else by
 *  its shares after its last event, a trace left out, else by that event's
 *  snapshot of the spoke, else as the card has it. A price never decides it.
 *  `events`: the position's, oldest first. */
export function aaveV4Holds(
  spoke: Pick<AaveSpokeCardInfo, "isClosed" | "lastLife" | "totalDebtUsd">,
  chain: AaveV4SpokePositionChainResponse | null,
  events: readonly BaseActivityEvent[],
): { holds: boolean; owes: boolean } {
  if (chain)
    return {
      holds: !holdsNothingOnChain(chain.reserves),
      owes: chain.reserves.some((r) => /[1-9]/.test(r.debtBalanceRaw)),
    };
  if (spoke.lastLife) return { holds: spoke.lastLife.holds, owes: spoke.lastLife.owes };
  const last = events.findLast((e) => isAaveV4Event(e) && e.context.data.allSupplies && e.context.data.allDebts);
  const after = last && isAaveV4Event(last) ? last.context.data : null;
  // The liquidation that took the last collateral wrote the rest of the debt
  // off (lib/aave-v4/latest-life.ts); its snapshot still lists it.
  const writtenOff =
    after?.eventType === "liquidation" && (after.allSupplies ?? []).length === 0 && Number(after.supplyAfter) === 0;
  const owes = after ? !writtenOff && (after.allDebts ?? []).length > 0 : spoke.totalDebtUsd > 0;
  return { holds: after ? owes || (after.allSupplies ?? []).length > 0 : !spoke.isClosed, owes };
}

/** `aaveV4Holds` for a page that can meet a position nothing answers for:
 *  null where there is no chain read, no life, no snapshot of the spoke and
 *  no served status. The page then says nothing of open or closed. With no
 *  chain read and no snapshot, it owes what its rows borrowed and did not
 *  clear. */
export function aaveV4OpenState(
  spoke: Pick<AaveSpokeCardInfo, "lastLife" | "totalDebtUsd"> & Partial<Pick<AaveSpokeCardInfo, "debtReserveHistory">>,
  chain: AaveV4SpokePositionChainResponse | null,
  events: readonly BaseActivityEvent[],
  served: AaveV4ServedStatus | null | undefined,
): { holds: boolean; owes: boolean } | null {
  const snapshot = events.some((e) => isAaveV4Event(e) && e.context.data.allSupplies && e.context.data.allDebts);
  if (!chain && !spoke.lastLife && !snapshot && !served) return null;
  const state = aaveV4Holds({ ...spoke, isClosed: served != null && served !== "open" }, chain, events);
  if (chain || spoke.lastLife || snapshot || !state.holds) return state;
  // A residue under a billionth of the borrowing is the sum's rounding.
  const uncleared = spoke.debtReserveHistory?.some((r) => r.borrowed - r.repaid - r.liquidated > r.borrowed * 1e-9);
  return { ...state, owes: state.owes || uncleared === true };
}
