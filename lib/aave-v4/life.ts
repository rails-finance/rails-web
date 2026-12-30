// An Aave V4 spoke position's last life as its overview tells it, from the
// life's events (lib/aave-v4/latest-life.ts): the interest it paid and earned
// and what liquidations seized within it, in dollars at each event's on-chain
// price.
//
// Client-safe.

import { V4_POSITION_NOTES } from "@/lib/aave-v4/receipt-notes";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import type { AaveV4LatestLife } from "@/lib/aave-v4/latest-life";
import { lifeTotals, type CTokenLife, type LifeProv } from "@/lib/shared/ctoken-life";
import { endedInLiquidation } from "@/lib/shared/ended-borrowing";
import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** An event's price where it is an on-chain read, else 0 (`lifeTotals` reads
 *  a leg at 0 as unpriced). */
const priceOf = (p: { usd: number; source?: string } | undefined): number =>
  p && p.usd > 0 && p.source !== "defillama" && p.source !== "stablecoin" ? p.usd : 0;

/** One row per side an event moved: the interest since the reserve's last
 *  event, and a liquidation's seized collateral. */
function lifeRow(e: BaseActivityEvent): { ts: number; price: number; legs: { bucket: string; amount: number }[] }[] {
  if (!isAaveV4Event(e)) return [];
  const c = e.context.data;
  const legs = (rows: [bucket: string, amount: string | undefined][]) =>
    rows.flatMap(([bucket, amount]) => (Number(amount) > 0 ? [{ bucket, amount: Number(amount) }] : []));
  const liquidated = c.eventType === "liquidation";
  return [
    {
      ts: e.timestamp,
      price: priceOf(liquidated ? c.collateralPrice : c.price),
      legs: legs([
        ["earned", c.supplyInterestSincePrevious],
        ["seized", liquidated ? c.liquidatedCollateralAmount : undefined],
      ]),
    },
    {
      ts: e.timestamp,
      price: priceOf(liquidated ? c.debtPrice : c.price),
      legs: legs([["paid", c.debtInterestSincePrevious]]),
    },
  ];
}

/** `open`: the position holds something now. One closed with only a trace of
 *  shares left ended at its last event. */
export function aaveV4LifeOf(life: AaveV4LatestLife | null, open: boolean): CTokenLife | null {
  if (!life || life.from == null) return null;
  return {
    from: life.from,
    to: life.to ?? (open || life.holds ? null : (life.events.at(-1)?.timestamp ?? null)),
    reopened: life.first > 0,
    borrowed: life.borrowed,
    ...lifeTotals(life.events.flatMap(lifeRow), { paid: "paid", earned: "earned", seized: "seized" }),
    liquidations: life.liquidations,
  };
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

const prov = (words: ReceiptNote, summary: string, rule: string): Provenance => ({
  words,
  kind: "derived",
  via: "added up across the position's events, from its last start from nothing",
  summary,
  rule,
});

/** The overview's lifetime figures' receipts. */
export const AAVE_V4_LIFE_PROV: LifeProv = {
  paid: prov(
    V4_POSITION_NOTES.lifePaid,
    "Interest paid. Each debt's growth between the position's events beyond what they moved, from its drawn shares at the hub's state at each block, in dollars at the spoke oracle's price at each event, over every reserve, since the position last started from nothing.",
    "Interest accrued × the price at the event, added up",
  ),
  earned: prov(
    V4_POSITION_NOTES.lifeEarned,
    "Interest earned. Each supply's growth between the position's events beyond what they moved, from its supplied shares at the hub's state at each block, in dollars at the spoke oracle's price at each event, over every reserve, since the position last started from nothing.",
    "Interest earned × the price at the event, added up",
  ),
  seized: prov(
    V4_POSITION_NOTES.lifeSeized,
    "Collateral seized. The collateral the position's liquidations took, in dollars at the spoke oracle's price at each liquidation, over every reserve, since the position last started from nothing.",
    "Collateral seized × the price at the liquidation, added up",
  ),
};
