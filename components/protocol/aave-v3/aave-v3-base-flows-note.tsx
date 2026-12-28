// The Lifetime flows panel's Explanation lines and "?" for an Aave V3 Pool
// account on Base: Aave V3 on Base and Seamless (lib/aave-v3-base/flows.ts;
// rails-ops reference/lifetime-flows-scrubber.md, "Aave V3 on Base and
// Seamless").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { carriedBullet, FlowsBullets, nEvents, stillOpen, TODAY_NOT_COUNTED } from "@/components/shared/flows-text";
import { ExplainBullet } from "@/components/shared/explain-groups";
import type { AaveV3BaseFlowsFacts } from "@/hooks/useAaveV3BaseFlows";
import { INTEREST_ACCRUED, INTEREST_EARNED } from "@/lib/aave-v3-base/flows";
import { listWords } from "@/lib/shared/flows-sum";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { flowSums, unpricedFlows, type FlowPhrases } from "@/lib/shared/flow-sums";
import { formatNumber } from "@/lib/utils/format";

export const AAVE_V3_BASE_PHRASES: FlowPhrases = {
  collIn: [
    ["deposited", "supplied {}"],
    ["received", "received {} by transfer"],
    ["swappedIn", "swapped in {}"],
    [INTEREST_EARNED, "earned {} of [interest]"],
  ],
  collOut: [
    ["withdrawn", "{} withdrawn"],
    ["soldToRepay", "{} sold to repay debt"],
    ["usedToRepay", "{} used to repay debt"],
    ["withdrawnSwapped", "{} withdrawn and swapped"],
    ["swappedOut", "{} swapped to another asset"],
    ["sent", "{} sent to another account"],
    ["liquidatedCollateral", "{} liquidated"],
  ],
  debtIn: [
    ["borrowed", "borrowed {}"],
    [INTEREST_ACCRUED, "accrued {} of interest"],
  ],
  debtOut: [
    ["repaid", "{} repaid"],
    ["repaidWithCollateral", "{} repaid with collateral"],
    ["repaidBySwap", "{} repaid by a debt swap"],
    ["liquidatedDebt", "{} repaid by liquidators"],
  ],
};

export function AaveV3BaseFlowsNote({
  facts,
  timeline,
}: {
  facts: AaveV3BaseFlowsFacts | null;
  timeline: FlowTimeline | null;
}): ReactNode {
  if (!facts || !timeline) return null;
  const { priced } = facts;
  const carried = facts.between !== "store";
  const near = priced.nearest + priced.today;
  const noPrice = unpricedFlows(timeline);
  return (
    <ul className="space-y-2" data-aave-base-flows-note="" data-anatomy="F14">
      <FlowsBullets
        sums={flowSums(timeline)}
        phrases={AAVE_V3_BASE_PHRASES}
        held={noPrice > 0 ? null : facts.held}
        lifetimeMarked={!carried}
      />
      {facts.liveFailed && stillOpen(timeline) && TODAY_NOT_COUNTED}
      {facts.writtenOff.length > 0 && (
        <ExplainBullet>
          {listWords(facts.writtenOff.map((w) => `${formatNumber(w.amount)} ${w.symbol}`))} of its debt was written off:
          a liquidation left no collateral to cover it.
        </ExplainBullet>
      )}
      {facts.source === "route" && (
        <ExplainBullet data-aave-base-flows-source="route">
          It has {nEvents(facts.events)}, more than this page holds, so these amounts come from Rails&apos; server,
          which replays them all.
        </ExplainBullet>
      )}
      {priced.day > 0 && (
        <ExplainBullet>
          {nAmounts(priced.day)} with no price recorded at {priced.day === 1 ? "its block takes" : "their blocks take"}{" "}
          the oracle&apos;s price at the end of the day.
        </ExplainBullet>
      )}
      {near > 0 && (
        <ExplainBullet>
          {nAmounts(near)} with no price recorded at {near === 1 ? "its block takes" : "their blocks take"} the nearest
          price in time on {near === 1 ? "its" : "their"} reserve.
        </ExplainBullet>
      )}
      {noPrice > 0 && (
        <ExplainBullet>
          {nAmounts(noPrice)} {noPrice === 1 ? "has" : "have"} no price, so {noPrice === 1 ? "it is" : "they are"} left
          out of these dollar figures.
        </ExplainBullet>
      )}
      {carried &&
        carriedBullet(
          facts.between === "unkept"
            ? "No daily prices are kept for this market"
            : "The daily oracle prices did not load",
          "reserve",
        )}
    </ul>
  );
}

/** An event can hold two, and the server counts them one by one. */
const nAmounts = (k: number) => (k === 1 ? "One amount" : `${k.toLocaleString("en-US")} amounts`);

export function aaveV3BaseFlowsContent(brand: string): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro: `The bars add up every event of this position on the Pool, each at ${brand}'s oracle price at its block, and the line under them draws what it held and owed at the end of each day.`,
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: supplied, received by transfer and the interest earned, less withdrawn, sent and liquidated, is what the position holds: its aTokens.",
      "Debt: borrowed and the interest accrued, less repaid and liquidated, is what the position owes: its variable debt tokens.",
      "The last line of each bar is the change in prices since each flow, with the interest since the reserve's last event.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "aTokens",
        text: "a supply is held as aTokens, whose balance grows with the reserve's liquidity index as borrowers pay interest.",
      },
      {
        bold: "Variable debt",
        text: "a borrow is held as variable debt tokens, whose balance grows with the reserve's borrow index.",
      },
      {
        bold: "Interest",
        text: "every event states its reserve's balance just before and after it, so the interest between two events is the balance before the later one less the balance after the earlier one. After the last event it runs to today's balance.",
      },
      {
        bold: "Prices",
        text: `an event is valued at ${brand}'s oracle price at its block, and a day between events at the oracle's price at the end of that day.`,
      },
      {
        bold: "Rounding",
        text: "the Pool rounds each balance to its token's smallest unit, so an event can move a balance a unit or two more or less than its amount. The bars' last line holds the difference.",
      },
      {
        bold: "Liquidation",
        text: "a liquidator repays part of the debt and takes collateral at a bonus; the protocol keeps a share of that bonus.",
      },
    ],
  };
}
