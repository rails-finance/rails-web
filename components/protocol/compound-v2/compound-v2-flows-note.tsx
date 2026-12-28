// The Lifetime flows panel's Explanation lines and "?" for a Compound V2
// account (lib/shared/ctoken-flows.ts, lib/compound-v2/flows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Compound V2").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import {
  carriedBullet,
  CTOKEN_PHRASES,
  FlowsBullets,
  nEvents,
  PricingBullets,
  TODAY_ESTIMATED,
} from "@/components/shared/flows-text";
import { ExplainBullet } from "@/components/shared/explain-groups";
import type { CompoundV2FlowsFacts } from "@/hooks/useCompoundV2Flows";
import { COMPOUND_V2_PRICE_PAIRS } from "@/lib/compound-v2/flows";
import { listWords } from "@/lib/shared/flows-sum";
import { notAskedWords } from "@/lib/shared/not-asked";

const DOCS = "https://docs.compound.xyz/v2/";

/** What kept the events at another moment's price from their block's: the count
 *  after it says how many the page did not ask for. */
function why(f: CompoundV2FlowsFacts): string {
  const left = f.notAsked ?? 0;
  if (left >= f.nearest + (f.noFigure ?? 0)) return "not priced at";
  const asked = left > 0 ? " or asked for" : "";
  return f.nearestWhy === "unread" ? `whose price was not read${asked} at` : `with no price recorded${asked} at`;
}

export function CompoundV2FlowsNote({ facts }: { facts: CompoundV2FlowsFacts | null }): ReactNode {
  if (!facts) return null;
  const carried = facts.between === "carried";
  const noFigure = facts.noFigure ?? 0;
  const one = facts.fixed.length === 1;
  return (
    <ul className="space-y-2" data-compound-v2-flows-note="" data-anatomy="F14">
      <FlowsBullets
        sums={facts.sums}
        phrases={CTOKEN_PHRASES}
        held={noFigure > 0 ? null : facts.held}
        whyGiven={facts.estimated || facts.unread != null}
        lifetimeMarked={!carried}
      />
      {facts.estimated && !facts.unread && TODAY_ESTIMATED}
      {facts.unread && (
        <ExplainBullet>
          {facts.unread === "all" ? "Today's balances were not read" : "Not all of today's balances were read"}, so what
          is held now shows “—” where one is missing, and these amounts are not compared with it.
        </ExplainBullet>
      )}
      <PricingBullets
        nearest={facts.nearest}
        noFigure={noFigure}
        why={why(facts)}
        carried={carried && carriedBullet("No daily oracle price is in hand")}
      />
      {facts.notAsked ? (
        <ExplainBullet>
          {notAskedWords(
            facts.notAsked,
            facts.nearest + noFigure,
            ["event", "events"],
            "the price at the block",
            `at most ${COMPOUND_V2_PRICE_PAIRS} block prices, spread over each market's history`,
          )}
        </ExplainBullet>
      ) : null}
      {facts.ethEra > 0 && (
        <ExplainBullet>
          {nEvents(facts.ethEra)} {facts.ethEra === 1 ? "is" : "are"} from before 17 Aug 2020, when Compound&apos;s
          oracle priced in ETH, and {facts.ethEra === 1 ? "is" : "are"} turned into dollars at its USDC price then.
        </ExplainBullet>
      )}
      {facts.fixed.length > 0 && (
        <ExplainBullet>
          Compound values {listWords(facts.fixed)} at {one ? "a fixed price" : "fixed prices"} set by governance.
        </ExplainBullet>
      )}
    </ul>
  );
}

export function compoundV2FlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every Compound V2 event of this account, each at Compound's oracle price at its block, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: supplied, received by transfer and the interest earned, less withdrawn, sent and seized in liquidations, is what the account holds: its cTokens at the market's exchange rate.",
      "Debt: borrowed and the interest accrued, less repaid and repaid by liquidators, is what the account owes: the market's accountBorrows.",
      "The last line of each bar is the change in prices since each flow, with the interest since the market's last event.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Exchange rate",
        text: "cTokens are receipt tokens: the market's exchange rate rises as borrowers pay interest, so a supply grows between its events.",
      },
      {
        bold: "Interest",
        text: "every event states its market's balance just before and after it, so the interest between two events is the balance before the later one less the balance after the earlier one. After the last event it runs to today's balance.",
      },
      {
        bold: "Prices",
        text: "an event is valued at Compound's oracle price at its block, and a day between events at the oracle's price at the end of that day.",
      },
      {
        bold: "Fixed prices",
        text: "for some markets governance set a number in the oracle, with no live feed behind it, and Compound values them at that number.",
      },
      {
        bold: "One account liquidity",
        text: "the Comptroller adds every market the account entered against all its borrows, so one account's markets share one liquidation line.",
      },
      {
        bold: "Oracle in ETH, then USD",
        text: "until 17 Aug 2020 Compound's oracle priced every market in ETH; the panel turns those prices into dollars with the same oracle's USDC price at the block.",
      },
    ],
    links: [{ label: "Compound V2 docs", url: DOCS }],
  };
}
