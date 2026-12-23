// A Compound V2 account's lifetime as its overview tells it, from the page's
// Lifetime flows (useCompoundV2Flows): its lives (lib/shared/ctoken-lives.ts)
// and the panel's own totals of the interest it paid and earned and of what
// liquidations seized, in dollars at each event's oracle price.

import type { Provenance } from "@/components/shared/provenance";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import type { AccountLife } from "@/lib/aave-family/account-lives";
import { CT, type CTokenFlowReplay } from "@/lib/shared/ctoken-flows";
import { ctokenLives } from "@/lib/shared/ctoken-lives";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

/** The page's Lifetime flows, as `useCompoundV2Flows` gives them. */
export interface CompoundV2Flows {
  read: FlowsRead;
  timeline: FlowTimeline | null;
  replay: CTokenFlowReplay | null;
}

/** A total in dollars, or "unpriced" where an event behind it has no price. */
export type CompoundV2Total = number | "unpriced";

export interface CompoundV2Life {
  lives: AccountLife[];
  paid: CompoundV2Total;
  earned: CompoundV2Total;
  seized: CompoundV2Total;
}

/** Null until the whole history is read. */
export function compoundV2Life(flows: CompoundV2Flows): CompoundV2Life | null {
  const { replay, timeline } = flows;
  if (flows.read !== "done" || !replay || !timeline) return null;
  const cum = timeline.days.at(-1)?.cum ?? {};
  const total = (bucket: string): CompoundV2Total =>
    replay.replayed.some((r) => !(r.price > 0) && r.legs.some((l) => l.bucket === bucket))
      ? "unpriced"
      : (cum[bucket] ?? 0);
  return {
    lives: ctokenLives(replay),
    paid: total(CT.accrued),
    earned: total(CT.earned),
    seized: total(CT.seized),
  };
}

// The overview's lifetime figures' receipts.
const flowsProv = (summary: string, formula: string): Provenance => ({
  kind: "derived",
  via: "added up across the account's Lifetime flows replay",
  summary,
  formula,
});
export const V2_PAID_PROV = flowsProv(
  "Interest paid. Each debt's growth between the account's events beyond what they moved, in dollars at Compound's oracle price at each event, over every market.",
  "Σ interest accrued × price at the event",
);
export const V2_EARNED_PROV = flowsProv(
  "Interest earned. Each supply's growth between the account's events beyond what they moved, from its market's exchange rate, in dollars at Compound's oracle price at each event, over every market.",
  "Σ interest earned × price at the event",
);
export const V2_SEIZED_PROV = flowsProv(
  "Collateral seized. The supplies the account's liquidations took, in dollars at Compound's oracle price at each liquidation, over every market.",
  "Σ seized × price at the liquidation",
);
