// The Lifetime flows panel's text and "?" for a Polaris CDP
// (lib/polaris/flows.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "Polaris").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ExplainBullet, Fig } from "@/components/shared/explain-groups";
import { formatFlowToken } from "@/lib/shared/flows-timeline";
import { ChartPriceBullets, TokenFlowsBullets } from "@/components/shared/flows-text";
import { PETH_SYMBOL, PF, type PolarisFlowFacts } from "@/lib/polaris/flows";
import { POLARIS_DOC_LINKS } from "@/lib/polaris/docs-links";
import type { TokenSide } from "@/lib/shared/flow-sums";
import { POLARIS_LIQ_CONSTANTS } from "./polaris-liquidation-forensics";

/** A position's lines: its pETH, and the market's stablecoin. */
export const POLARIS_SIDES = {
  collateral: {
    into: [
      [PF.deposited, "deposited {}"],
      [PF.reward, "earned {} of rewards"],
      [PF.psmCollIn, "gained {} from [the market's trades|polaris-market-trades]"],
      [PF.collRedistIn, "took in {} from liquidated positions"],
    ],
    out: [
      [PF.withdrawn, "{} withdrawn"],
      [PF.psmCollOut, "{} taken by [the market's trades|polaris-market-trades]"],
      [PF.collLiquidated, "{} taken by a liquidation"],
      [PF.collRedistOut, "{} passed to other positions at a liquidation"],
      [PF.surplus, "{} left for the holder to claim"],
    ],
    word: "held",
    grows: false,
  },
  debt: {
    into: [
      [PF.borrowed, "borrowed {}"],
      [PF.interest, "accrued {} of interest"],
      [PF.psmDebtIn, "took on {} from [the market's trades|polaris-market-trades]"],
      [PF.settled, "minted {} of gains to its holder"],
      [PF.debtRedistIn, "took on {} from liquidated positions"],
    ],
    out: [
      [PF.repaid, "{} repaid"],
      [PF.stability, "{} cleared by stability gains"],
      [PF.psmDebtOut, "{} cleared by [the market's trades|polaris-market-trades]"],
      [PF.debtLiquidated, "{} cleared by a liquidation"],
      [PF.debtRedistOut, "{} passed to other positions at a liquidation"],
    ],
    word: "owed",
    grows: false,
  },
} as const satisfies Record<string, Pick<TokenSide, "into" | "out" | "word" | "grows">>;

export interface PolarisFlowsNoteProps {
  facts: PolarisFlowFacts | null;
  /** The market's stablecoin (USDp, GOLDp). */
  stable: string;
}

export function PolarisFlowsNote({ facts, stable }: PolarisFlowsNoteProps): ReactNode {
  if (!facts) return null;
  const { now, pricing: p } = facts;
  return (
    <ul className="space-y-2" data-polaris-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets
        sums={facts.sums}
        sides={[
          { ...POLARIS_SIDES.collateral, symbol: PETH_SYMBOL, now: now?.collateral },
          { ...POLARIS_SIDES.debt, symbol: stable, now: now?.debt },
        ]}
        lifetimeMarked={false}
      />
      {now?.debt != null && now.debt < 0 && (
        <ExplainBullet>
          Its debt is below zero: its next event mints the{" "}
          <Fig>{formatFlowToken(-now.debt, { symbol: stable, scale: 0 })}</Fig> over to its holder.
        </ExplainBullet>
      )}
      {now == null && (
        <ExplainBullet data-today-estimated="">
          What the position holds and owes now was not read, so what has built up since the last event is not counted.
        </ExplainBullet>
      )}
      <ChartPriceBullets nearest={p.nearest + p.today} noFigure={p.none} unit={stable} at="block" />
      {(facts.between === "unread" || facts.between === "empty") && (
        <ExplainBullet>
          {facts.between === "unread"
            ? "The daily prices did not come back"
            : "No daily prices are stored for these days"}
          , so between events the chart keeps the price of the latest one.
        </ExplainBullet>
      )}
    </ul>
  );
}

export function polarisFlowsContent(stable: string): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro: `The bars add up every change Polaris made to the position, and the line draws what it held and owed each day. A testnet has no market price, so the chart is in ${stable}, at the price the market's feed gives for pETH.`,
    stepsHeading: "How it's built:",
    steps: [
      "Collateral = deposited + reward pETH + PSM shares added − withdrawn − PSM shares taken − liquidated, plus Market move.",
      "Debt = borrowed + interest + PSM shares added + minted to the holder − repaid − stability gains − PSM shares cleared − liquidated; the mint brings a debt below zero back to zero.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Interest",
        text: "accrues continuously at the market's algorithmic rate. Each event writes what has built up into the debt.",
      },
      { bold: "Reward pETH", text: "the position's share of the bonding curve's rewards." },
      {
        bold: "PSM shares",
        text: "each mint and redemption at the market's peg stability module moves every position by its share. An event writes in the net since the last one, so its two sides can move opposite ways.",
      },
      {
        bold: "Gas compensation escrow",
        text: `${POLARIS_LIQ_CONSTANTS.gasComp.label} is held apart from the collateral. It returns at the close, or goes to the liquidator.`,
      },
      {
        bold: "Prices",
        text: "each event takes the feed's price at its block, a day between two events the price at that day's close, and today the price at the latest block.",
      },
      {
        bold: "Minted to the holder",
        text: "where gains and a net PSM share take the debt below zero, the event mints the difference to the holder.",
      },
    ],
    links: [POLARIS_DOC_LINKS.interestRates, POLARIS_DOC_LINKS.pegDefence, POLARIS_DOC_LINKS.liquidations],
  };
}
