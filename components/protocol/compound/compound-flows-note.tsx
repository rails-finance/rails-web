// The Lifetime flows panel's Explanation lines and "?" for a Compound V3
// position (lib/compound/flows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Compound V3").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { carriedBullet, FlowsBullets, nEvents, PricingBullets, TODAY_ESTIMATED } from "@/components/shared/flows-text";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { CV3, type CompoundFlowFacts } from "@/lib/compound/flows";
import { flowSums, type FlowPhrases, type HeldNow } from "@/lib/shared/flow-sums";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { notAskedWords } from "@/lib/shared/not-asked";

const DOCS = {
  ACCOUNTS: "https://docs.compound.xyz/collateral-and-borrowing/",
  INTEREST: "https://docs.compound.xyz/interest-rates/",
  LIQUIDATION: "https://docs.compound.xyz/liquidation/",
};

export interface CompoundFlowsNoteProps {
  /** `liveFailed`: today's balance is the last event's, grown. */
  facts: (CompoundFlowFacts & { liveFailed?: boolean; held?: HeldNow | null }) | null;
  timeline: FlowTimeline | null;
  /** The blocks whose prices the page asks for, in words. */
  asksFor: string;
  baseSymbol: string;
}

export const compoundPhrases = (base: string): FlowPhrases => ({
  collIn: [
    [CV3.collIn, "supplied {} of collateral"],
    [CV3.supplied, `supplied {} of ${base} to lend`],
    [CV3.received, "received {} by transfer"],
    [CV3.credit, "kept {} after a liquidation"],
    [CV3.earned, "earned {} of [interest]"],
  ],
  collOut: [
    [CV3.collOut, "{} of collateral withdrawn"],
    [CV3.withdrawn, `{} of ${base} withdrawn`],
    [CV3.sent, "{} sent by transfer"],
    [CV3.seized, "{} seized in liquidations"],
  ],
  debtIn: [
    [CV3.borrowed, "borrowed {}"],
    [CV3.borrowedSent, "borrowed {} to send by transfer"],
    [CV3.accrued, "accrued {} of interest"],
  ],
  debtOut: [
    [CV3.repaid, "{} repaid"],
    [CV3.repaidReceived, "{} repaid by a transfer in"],
    [CV3.cleared, "{} cleared in liquidations"],
  ],
});

export function CompoundFlowsNote({ facts, timeline, asksFor, baseSymbol }: CompoundFlowsNoteProps): ReactNode {
  if (!facts || !timeline) return null;
  const carried = facts.between === "carried";
  const baseHeld = timeline.live.assets?.some((a) => a.symbol === baseSymbol && (a.usd ?? 0) > 0);
  return (
    <ul className="space-y-2" data-compound-flows-note="" data-anatomy="F14">
      <FlowsBullets
        sums={flowSums(timeline)}
        phrases={compoundPhrases(baseSymbol)}
        held={facts.noFigure > 0 ? null : facts.held}
        lifetimeMarked={!carried}
      />
      {facts.liveFailed && baseHeld && TODAY_ESTIMATED}
      {facts.unlogged > 0 && (
        <ExplainBullet>
          {nEvents(facts.unlogged)} moved its {baseSymbol} debt with no amount logged, so the amount is the change in
          the balance.
        </ExplainBullet>
      )}
      {facts.unsettled > 0 && (
        <ExplainBullet>
          {nEvents(facts.unsettled)} {facts.unsettled === 1 ? "was" : "were"} read from Comet&apos;s logs before the
          index had {facts.unsettled === 1 ? "it" : "them"}, so the interest up to{" "}
          {facts.unsettled === 1 ? "it" : "them"} is not counted here yet.
        </ExplainBullet>
      )}
      <PricingBullets
        nearest={facts.nearest}
        noFigure={facts.noFigure}
        why={facts.notAsked > 0 ? "not priced at" : undefined}
        of="asset"
        carried={carried && carriedBullet("No daily price is in hand", "asset")}
      />
      {facts.notAsked > 0 && (
        <ExplainBullet>
          {notAskedWords(
            facts.notAsked,
            facts.nearest + facts.noFigure,
            ["event", "events"],
            "the prices at the block",
            asksFor,
          )}
        </ExplainBullet>
      )}
    </ul>
  );
}

export function compoundFlowsContent({
  ethQuoted = false,
  senders,
}: {
  ethQuoted?: boolean;
  /** How many of the events other addresses sent (lib/compound/other-senders.ts). */
  senders?: string | null;
} = {}): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every event Compound V3 has recorded for this account, each at Comet's price feed at its block, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: supplied and received, less withdrawn, sent and seized at liquidation, each at its block's price, plus the change in those prices since (Market move), is what the account holds.",
      "Borrow balance: borrowed, plus the interest accrued, less repaid and cleared at liquidation, is what the account owes: its principal at the market's borrow index.",
      "Supply: supplied, plus the interest earned, less withdrawn, is what a lender holds: its principal at the market's supply index.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "One base balance",
        text: "a Comet account holds one signed balance of the market's base asset: above zero it lends, below zero it borrows; collateral earns nothing.",
      },
      {
        bold: "Indexes",
        text: "the market's supply and borrow indexes grow with its interest, and a balance is its principal times the index, so it grows between events with no event.",
      },
      {
        bold: "Interest",
        text: "each event's balance is the principal at the market's index, so the interest between two events is the balance just before the later one less the balance after the earlier one. After the last event it runs at the market's rate now.",
      },
      {
        bold: "Prices",
        text: `an event is valued at Comet's price feed at its block, the price its liquidations use, and a day between events at the price feed at the end of that day.${ethQuoted ? " This market prices in ETH, so each price is turned into dollars at Comet's WETH/USD price at the same block." : ""}`,
      },
      {
        bold: "Borrowing",
        text: "Comet has no borrow or repay call. A supply into a debt repays it and lends the rest, and a withdrawal past the balance borrows.",
      },
      {
        bold: "Transfers",
        text: "a transfer moves a balance between accounts inside Comet, and nothing leaves the protocol.",
      },
      {
        bold: "Absorb",
        text: "a liquidation takes the whole account: every collateral asset is seized and the debt cleared; the protocol sells the collateral later.",
      },
    ],
    extraParagraphs: senders ? [senders] : undefined,
    links: [
      { label: "docs.compound.xyz: Collateral and borrowing", url: DOCS.ACCOUNTS },
      { label: "docs.compound.xyz: Interest rates", url: DOCS.INTEREST },
      { label: "docs.compound.xyz: Liquidation", url: DOCS.LIQUIDATION },
    ],
  };
}
