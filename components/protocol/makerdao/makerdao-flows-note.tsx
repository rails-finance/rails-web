// The Lifetime flows panel's Explanation lines and "?" for a MakerDAO / Sky
// vault (lib/makerdao/flows.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "MakerDAO").

import type { ReactNode } from "react";
import { TryAgain } from "@/components/shared/try-again";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { FlowsBullets, nEvents, PricingBullets, stillOpen } from "@/components/shared/flows-text";
import type { MakerFlowsFacts } from "@/hooks/useMakerFlows";
import { MK } from "@/lib/makerdao/flows";
import { flowSums, heldNow, type FlowPhrases } from "@/lib/shared/flow-sums";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const MAKER_DOCS = {
  VAT: "https://docs.makerdao.com/smart-contract-modules/core-module/vat-detailed-documentation",
  RATES: "https://docs.makerdao.com/smart-contract-modules/rates-module",
  OVERVIEW: "https://docs.makerdao.com/",
} as const;

export interface MakerFlowsNoteProps {
  facts: MakerFlowsFacts | null;
  timeline: FlowTimeline | null;
  collSymbol: string;
  debtSymbol: string;
  ilk: string;
  /** Reads the daily prices again, where that read failed. */
  again?: () => void;
}

export const makerPhrases = (debtSymbol: string): FlowPhrases => ({
  collIn: [
    [MK.deposited, "deposited {}"],
    [MK.returned, "put back {} an auction had credited to the vault"],
    [MK.collMovedIn, "took in {} from another vault"],
  ],
  collOut: [
    [MK.withdrawn, "{} withdrawn"],
    [MK.collMovedOut, "{} moved to another vault"],
    [MK.seized, "{} seized in liquidations"],
  ],
  debtIn: [
    [MK.generated, `generated {} of ${debtSymbol}`],
    [MK.debtMovedIn, "took on {} of debt from another vault"],
    [MK.fee, "accrued {} of [stability fees|stability-fees]"],
  ],
  debtOut: [
    [MK.repaid, "{} repaid"],
    [MK.debtMovedOut, "{} moved to another vault"],
    [MK.cleared, "{} cleared in liquidations"],
  ],
  collIdle: true,
  debtGrows: "stability fees",
});

export function MakerFlowsNote({
  facts,
  timeline,
  collSymbol,
  debtSymbol,
  ilk,
  again,
}: MakerFlowsNoteProps): ReactNode {
  if (!facts || !timeline) return null;
  const { pricing: p, between } = facts;
  const near = p["store-near"] + p.nearest;
  return (
    <ul className="space-y-2" data-makerdao-flows-note="" data-anatomy="F14">
      {/* An event takes its day's closing price, which the note on "lifetime" does not say. */}
      <FlowsBullets
        sums={flowSums(timeline)}
        phrases={makerPhrases(debtSymbol)}
        held={p.none > 0 ? null : heldNow(timeline, facts.live)}
        lifetimeMarked={false}
      />
      {!facts.live && stillOpen(timeline) && (
        <ExplainBullet data-today-estimated="">
          Today&apos;s balance was not read, so{" "}
          {timeline.live.debtUsd > 0 && "the stability fee since the last event is estimated and "}
          these amounts are not compared with what is held.
        </ExplainBullet>
      )}
      {near > 0 && (
        <ExplainBullet>
          {nEvents(near)} {near === 1 ? "has" : "have"} no {collSymbol} price for{" "}
          {near === 1 ? "its day" : "their days"}, so {near === 1 ? "it takes" : "they take"} the nearest within{" "}
          {NEAR_DAYS} days.
        </ExplainBullet>
      )}
      <PricingBullets nearest={0} noFigure={p.none} carried={null} />
      {between === "carried" && (
        <ExplainBullet>
          No daily price is stored for {ilk}, so the days between events keep the last price read.
        </ExplainBullet>
      )}
      {between === "unread" && (
        <ExplainBullet>
          {again ? (
            <TryAgain ask={again}>{collSymbol}&apos;s daily prices did not load.</TryAgain>
          ) : (
            <>{collSymbol}&apos;s daily prices are being read.</>
          )}{" "}
          The days between events keep the last price read.
        </ExplainBullet>
      )}
    </ul>
  );
}

/** `capped`: the ilk's price is the lower of a cap and the oracle (a LockStake
 *  urn), the one Maker values the vault at. */
export function makerdaoFlowsContent(opts: { debtSym: string; ilk: string; capped: boolean }): LearnMoreContent {
  const dsym = opts.debtSym;
  return {
    title: "About the lifetime flows",
    intro: `The bars add up every event Maker has recorded for this vault in USD, and the line under them draws what it held and owed at the end of each day.`,
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, plus what an auction had credited to the vault and the owner put back, less withdrawn, less seized in liquidations, each at Maker's oracle price on its day, plus the change in that price since (Market move), is what the vault holds.",
      `Debt: ${dsym} generated, plus the stability fee, less ${dsym} paid back, less what liquidations cleared, is what the vault owes.`,
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "The collateral type",
        text: `each vault belongs to one collateral type (this one is ${opts.ilk}), which sets its minimum ratio and stability fee.`,
      },
      {
        bold: "Stability fee",
        text: "a yearly rate governance sets per collateral type. The Vat keeps it in a rate accumulator that multiplies every vault's normalized debt, so the fee grows the debt with no event on the vault. Maker adds it in lumps, when someone calls Jug.drip, so a day between two events is stated to within how it was added.",
      },
      {
        bold: "Debt",
        text: `each event records what the vault owes after it, its normalized debt times the rate accumulator. The fee between two events is the debt just before the later one less the debt just after the earlier one. ${dsym} is counted at $1.`,
      },
      {
        bold: "Prices",
        text: `an event is valued at Maker's oracle price for ${opts.ilk} at the end of its day, the price the liquidation check uses, one hour behind the market. A liquidation takes the price at its block, and an event today the latest one. A day between events takes the price at its end.${opts.capped ? " This collateral type's price is the lower of its oracle and a cap governance sets." : ""}`,
      },
      {
        bold: "Liquidations",
        text: "a liquidation takes the collateral and clears the debt with its fee, and the collateral is sold at auction. What the auction does not sell goes back to the owner, who can put it back into the vault.",
      },
      {
        bold: "Moves between vaults",
        text: "an owner can move collateral and debt from one vault to another, with no tokens paid in or out.",
      },
    ],
    links: [
      { label: "Vat: the core accounting", url: MAKER_DOCS.VAT },
      { label: "Rates module (stability fees)", url: MAKER_DOCS.RATES },
      { label: "Maker protocol docs", url: MAKER_DOCS.OVERVIEW },
    ],
  };
}
