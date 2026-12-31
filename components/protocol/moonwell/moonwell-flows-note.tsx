// The Lifetime flows panel's Explanation lines and "?" for a Moonwell account,
// Ethereum or Base (lib/shared/ctoken-flows.ts, lib/moonwell/flows.ts;
// rails-ops reference/lifetime-flows-scrubber.md, "Moonwell").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import {
  carriedBullet,
  CTOKEN_PHRASES,
  FlowsBullets,
  PricingBullets,
  TODAY_ESTIMATED,
} from "@/components/shared/flows-text";
import type { MoonwellFlowsFacts } from "@/hooks/useMoonwellFlows";

const DOCS = "https://docs.moonwell.fi/moonwell";

export function MoonwellFlowsNote({ facts }: { facts: MoonwellFlowsFacts | null }): ReactNode {
  if (!facts) return null;
  const carried = facts.between === "carried";
  return (
    <ul className="space-y-2" data-moonwell-flows-note="" data-anatomy="F14">
      <FlowsBullets
        sums={facts.sums}
        phrases={CTOKEN_PHRASES}
        held={facts.noFigure > 0 ? null : facts.held}
        whyGiven={facts.estimated}
        lifetimeMarked={!carried}
      />
      {facts.estimated && TODAY_ESTIMATED}
      <PricingBullets
        nearest={facts.nearest}
        noFigure={facts.noFigure}
        carried={carried && carriedBullet("The daily oracle prices did not load")}
      />
    </ul>
  );
}

/** `senders`: how many of the events other addresses sent (lib/moonwell/other-senders.ts). */
export function moonwellFlowsContent({ senders }: { senders?: string | null } = {}): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every Moonwell event of this account, each at Moonwell's oracle price at its block, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: supplied, received by transfer and the interest earned, less withdrawn, sent and seized in liquidations, is what the account holds: its mTokens at the market's exchange rate.",
      "Debt: borrowed and the interest accrued, less repaid and repaid by liquidators, is what the account owes: the market's accountBorrows.",
      "The last line of each bar is the change in prices since each flow, with the interest since the market's last event.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Exchange rate",
        text: "mTokens are receipt tokens: the market's exchange rate rises as borrowers pay interest, so a supply grows between its events.",
      },
      {
        bold: "Interest",
        text: "every event states its market's balance just before and after it, so the interest between two events is the balance before the later one less the balance after the earlier one. After the last event it runs to today's balance.",
      },
      {
        bold: "Prices",
        text: "an event is valued at Moonwell's oracle price at its block, and a day between events at the oracle's price at the end of that day.",
      },
      {
        bold: "One account liquidity",
        text: "the Comptroller adds every market the account entered against all its borrows, so one account's markets share one liquidation line.",
      },
      {
        bold: "Liquidation",
        text: "a liquidator repays part of the debt and takes mTokens of the collateral at a bonus; a share of what it takes stays in the market as the protocol's reserves.",
      },
    ],
    extraParagraphs: senders ? [senders] : undefined,
    links: [
      { label: "mTokens", url: `${DOCS}/developers/protocol/mtokens` },
      { label: "Comptroller", url: `${DOCS}/developers/protocol/comptroller#responsibilities` },
      { label: "Credit and liquidations", url: `${DOCS}/moonwell-overview/borrow/credit-and-liquidations` },
      { label: "Protocol information", url: `${DOCS}/protocol-information/protocol-information` },
    ],
  };
}
