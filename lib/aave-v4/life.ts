// An Aave V4 spoke position's last life as its overview tells it, from the
// life's events (lib/aave-v4/latest-life.ts): the interest it paid and earned
// and what liquidations seized within it, in dollars at each event's on-chain
// price; and whether the position holds or owes anything now.
//
// Client-safe.

import type { Provenance } from "@/components/shared/provenance";
import type { AaveV4LatestLife } from "@/lib/aave-v4/latest-life";
import type { AaveSpokeCardInfo } from "@/lib/aave-v4/spoke-cards";
import { holdsNothingOnChain, type AaveV4SpokePositionChainResponse } from "@/lib/api/fetch-aave-v4-spoke-position";
import { lifeTotals, type CTokenLife, type LifeProv } from "@/lib/shared/ctoken-life";
import { endedInLiquidation } from "@/lib/shared/ended-borrowing";
import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** An event's price where it is an on-chain read, else 0 (`lifeTotals` reads
 *  a leg at 0 as unpriced). */
const priceOf = (p: { usd: number; source?: string } | undefined): number =>
  p && p.usd > 0 && p.source !== "defillama" && p.source !== "stablecoin" ? p.usd : 0;

/** One row per side an event moved: the interest since the reserve's last
 *  event, and a liquidation's seized collateral. */
function lifeRow(e: BaseActivityEvent): { price: number; legs: { bucket: string; amount: number }[] }[] {
  if (!isAaveV4Event(e)) return [];
  const c = e.context.data;
  const legs = (rows: [bucket: string, amount: string | undefined][]) =>
    rows.flatMap(([bucket, amount]) => (Number(amount) > 0 ? [{ bucket, amount: Number(amount) }] : []));
  const liquidated = c.eventType === "liquidation";
  return [
    {
      price: priceOf(liquidated ? c.collateralPrice : c.price),
      legs: legs([
        ["earned", c.supplyInterestSincePrevious],
        ["seized", liquidated ? c.liquidatedCollateralAmount : undefined],
      ]),
    },
    { price: priceOf(liquidated ? c.debtPrice : c.price), legs: legs([["paid", c.debtInterestSincePrevious]]) },
  ];
}

export function aaveV4LifeOf(life: AaveV4LatestLife | null): CTokenLife | null {
  if (!life || life.from == null) return null;
  return {
    from: life.from,
    to: life.to,
    reopened: life.first > 0,
    borrowed: life.borrowed,
    ...lifeTotals(life.events.flatMap(lifeRow), { paid: "paid", earned: "earned", seized: "seized" }),
    liquidations: life.liquidations,
  };
}

/** Whether the position holds or owes anything: by the spoke's read, else by
 *  its shares after its last event, else by that event's snapshot of the
 *  spoke, else as the card has it. A price never decides it. `events`: the
 *  position's, oldest first. */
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
  const last = events.findLast((e) => isAaveV4Event(e) && e.context.data.allSupplies && e.context.data.allDebts);
  const after = last && isAaveV4Event(last) ? last.context.data : null;
  const owes = after ? (after.allDebts ?? []).length > 0 : spoke.totalDebtUsd > 0;
  if (spoke.lastLife) return { holds: spoke.lastLife.to == null, owes };
  return { holds: after ? owes || (after.allSupplies ?? []).length > 0 : !spoke.isClosed, owes };
}

/** Its liquidations' times, oldest first, and whether the last event that
 *  moved its debt was one. */
export function aaveV4Liquidations(events: readonly BaseActivityEvent[]): {
  liquidations: { at: number }[];
  endedDebt: boolean;
} {
  const debt = events.filter(
    (e) => isAaveV4Event(e) && ["borrow", "repay", "liquidation"].includes(e.context.data.eventType),
  );
  const seized = (e: BaseActivityEvent) => isAaveV4Event(e) && e.context.data.eventType === "liquidation";
  return {
    liquidations: debt.filter(seized).map((e) => ({ at: e.timestamp })),
    endedDebt: endedInLiquidation(debt, () => true, seized),
  };
}

const prov = (summary: string, formula: string): Provenance => ({
  kind: "derived",
  via: "added up across the position's events, from its last start from nothing",
  summary,
  formula,
});

/** The overview's lifetime figures' receipts. */
export const AAVE_V4_LIFE_PROV: LifeProv = {
  paid: prov(
    "Interest paid. Each debt's growth between the position's events beyond what they moved, from its drawn shares at the hub's state at each block, in dollars at the spoke oracle's price at each event, over every reserve, since the position last started from nothing.",
    "Σ interest accrued × price at the event",
  ),
  earned: prov(
    "Interest earned. Each supply's growth between the position's events beyond what they moved, from its supplied shares at the hub's state at each block, in dollars at the spoke oracle's price at each event, over every reserve, since the position last started from nothing.",
    "Σ interest earned × price at the event",
  ),
  seized: prov(
    "Collateral seized. The collateral the position's liquidations took, in dollars at the spoke oracle's price at each liquidation, over every reserve, since the position last started from nothing.",
    "Σ seized × price at the liquidation",
  ),
};
