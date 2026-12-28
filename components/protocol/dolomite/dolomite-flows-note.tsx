// The Lifetime flows panel's Explanation lines and "?" for a Dolomite account
// (lib/dolomite/flows.ts, hooks/useDolomiteFlows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Dolomite").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import type { DolomiteFlowsFacts } from "@/hooks/useDolomiteFlows";
import { carriedBullet, FlowsBullets, stillOpen, TODAY_ESTIMATED } from "@/components/shared/flows-text";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { DL } from "@/lib/dolomite/flows";
import { flowSums, type FlowPhrases } from "@/lib/shared/flow-sums";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const DOCS = "https://docs.dolomite.io/";

const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);

export const DOLOMITE_PHRASES: FlowPhrases = {
  collIn: [
    [DL.deposited, "deposited {}"],
    [DL.received, "received {} by transfer"],
    [DL.bought, "bought {} in trades"],
    [DL.seizedIn, "took {} as a liquidator"],
    [DL.earned, "earned {} of [interest]"],
  ],
  collOut: [
    [DL.withdrawn, "{} withdrawn"],
    [DL.sent, "{} sent by transfer"],
    [DL.sold, "{} sold in trades"],
    [DL.seized, "{} seized in liquidations"],
    [DL.paidOut, "{} paid as a liquidator"],
  ],
  debtIn: [
    [DL.borrowed, "borrowed {}"],
    [DL.borrowedSent, "borrowed {} to send by transfer"],
    [DL.borrowedTrade, "borrowed {} in trades"],
    [DL.borrowedLiq, "borrowed {} to liquidate"],
    [DL.accrued, "accrued {} of interest"],
  ],
  debtOut: [
    [DL.repaid, "{} repaid"],
    [DL.repaidTransfer, "{} repaid by transfers in"],
    [DL.repaidTrade, "{} repaid by trades"],
    [DL.liquidated, "{} repaid by liquidators"],
    [DL.writtenOff, "{} written off"],
  ],
};

/** The rows whose price is not their block's, by where it came from. */
function pricingBullets({ pricing: p }: DolomiteFlowsFacts): string[] {
  return [
    p.day > 0 &&
      `${n(p.day, "One event takes", "events take")} the last price recorded on ${p.day === 1 ? "its" : "their"} day.`,
    p.live + p.latest > 0 &&
      `${n(p.live + p.latest, "One event takes", "events take")} the oracle's price at the latest block, within 7 days.`,
    p.carried > 0 &&
      `${n(p.carried, "One event has", "events have")} no price recorded on ${p.carried === 1 ? "its day and takes" : "their day and take"} the last one before it, within 7 days.`,
    p.nearest > 0 &&
      `${n(p.nearest, "One event takes", "events take")} the nearest price on its market, within 7 days.`,
    p.none > 0 &&
      `${n(p.none, "One event has", "events have")} no price within 7 days, so ${p.none === 1 ? "it is" : "they are"} left out of these amounts.`,
  ].filter((x): x is string => x !== false);
}

/** Who this account's transfers were with. */
function transferWords(f: DolomiteFlowsFacts): string {
  const t = f.transfers;
  const own = f.ownTransfers;
  if (own === t)
    return t === 1
      ? "Its one transfer was with another account of the same wallet."
      : t === 2
        ? "Both its transfers were with other accounts of the same wallet."
        : `All ${t.toLocaleString("en-US")} of its transfers were with other accounts of the same wallet.`;
  if (own === 0)
    return t === 1 ? "Its one transfer was with another wallet." : "Its transfers were with other wallets.";
  return `${own === 1 ? "One" : own.toLocaleString("en-US")} of its ${t.toLocaleString("en-US")} transfers ${own === 1 ? "was" : "were"} with other accounts of the same wallet, the rest with other wallets.`;
}

export function DolomiteFlowsNote({
  facts,
  timeline,
}: {
  facts: DolomiteFlowsFacts | null;
  timeline: FlowTimeline | null;
}): ReactNode {
  if (!facts || !timeline) return null;
  return (
    <ul className="space-y-2" data-dolomite-flows-note="" data-anatomy="F14">
      {/* An event takes its day's closing price, which the notes on "lifetime" and
          on prices between events do not say. */}
      <FlowsBullets
        sums={flowSums(timeline)}
        phrases={DOLOMITE_PHRASES}
        held={facts.pricing.none > 0 ? null : facts.held}
        lifetimeMarked={false}
      />
      {facts.liveFailed && stillOpen(timeline) && TODAY_ESTIMATED}
      {facts.transfers > 0 && <ExplainBullet>{transferWords(facts)}</ExplainBullet>}
      {pricingBullets(facts).map((words) => (
        <ExplainBullet key={words}>{words}</ExplainBullet>
      ))}
      {facts.between === "carried" && carriedBullet("The daily oracle prices did not load", "market", false)}
    </ul>
  );
}

export function dolomiteFlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every Dolomite event of this account, each at Dolomite's oracle price on its day, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, received by transfer, bought in trades and the interest earned, less withdrawn, sent, sold and seized in liquidations, is what the account holds in its markets above zero.",
      "Debt: borrowed (by a withdrawal or a transfer out past the balance) and the interest accrued, less repaid and repaid by liquidators, is what it owes in its markets below zero.",
      "The last line of each bar is the change in prices since each flow, with the interest since each market's last event.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Par and index",
        text: "the core stores each balance as a par; the token balance is the par × the market's supply or borrow index, which rises as interest accrues, so a balance grows between its events.",
      },
      {
        bold: "Interest",
        text: "the par moves only when the account acts, so the interest between two events is the balance just before the later one less the balance after the earlier one. After the last event it runs to today's balance.",
      },
      {
        bold: "Prices",
        text: "an event is valued at Dolomite's oracle price for its market at its block, or at the last price recorded that day, which can differ by how far the price moved within the day. A day between events takes that day's last price.",
      },
      {
        bold: "One balance per market",
        text: "Dolomite has no borrow action: a withdrawal or a transfer that takes a market below zero borrows it, and a deposit into a negative balance repays it.",
      },
      {
        bold: "Accounts",
        text: "one wallet can hold many account numbers, each with a separate margin line; a transfer between them moves a balance without leaving Dolomite.",
      },
      {
        bold: "Liquidation",
        text: "a liquidator repays part or all of the debt and takes collateral worth the repaid debt plus the liquidation spread.",
      },
    ],
    links: [{ label: "Dolomite docs", url: DOCS }],
  };
}
