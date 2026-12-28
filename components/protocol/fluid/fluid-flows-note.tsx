// The Lifetime flows panel's Explanation lines and "?" for a Fluid position
// (lib/fluid/flows.ts; rails-ops reference/lifetime-flows-scrubber.md, "Fluid").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { ChartPriceBullets, TOKENS_ESTIMATED, TokenFlowsBullets } from "@/components/shared/flows-text";
import { FL } from "@/lib/fluid/flows";
import type { TokenSide } from "@/lib/shared/flow-sums";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { FluidFlowsNoteFacts } from "@/hooks/useFluidFlows";

const DOCS = "https://docs.fluid.io";

export interface FluidFlowsNoteProps {
  facts: FluidFlowsNoteFacts | null;
  collSymbol: string;
  debtSymbol: string;
}

/** A vault position's lines by token. */
export const FLUID_SIDES = {
  collateral: {
    into: [
      [FL.collIn, "deposited {}"],
      [FL.earned, "earned {} of [interest]"],
    ],
    out: [
      [FL.collOut, "{} withdrawn"],
      [FL.collSeized, "{} seized in liquidations"],
    ],
    word: "deposited",
    grows: true,
  },
  debt: {
    into: [
      [FL.borrowed, "borrowed {}"],
      [FL.accrued, "accrued {} of [interest]"],
    ],
    out: [
      [FL.repaid, "{} repaid"],
      [FL.debtLiquidated, "{} cleared by liquidations"],
    ],
    word: "owed",
    grows: true,
  },
} as const satisfies Record<string, Pick<TokenSide, "into" | "out" | "word" | "grows">>;

export function FluidFlowsNote({ facts, collSymbol, debtSymbol }: FluidFlowsNoteProps): ReactNode {
  if (!facts) return null;
  const { now, pricing: p, borrower } = facts;
  const times = (k: number) => (k === 1 ? "Once" : `${k.toLocaleString("en-US")} times`);
  return (
    <ul className="space-y-2" data-fluid-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets
        sums={facts.sums}
        sides={[
          { ...FLUID_SIDES.collateral, symbol: collSymbol, now: now?.collateral },
          { ...FLUID_SIDES.debt, symbol: debtSymbol, now: now?.debt },
        ]}
        lifetimeMarked={borrower}
      />
      {facts.todayUnread && TOKENS_ESTIMATED}
      {facts.absorbs > 0 && (
        <ExplainBullet>
          {facts.absorbs === 1 ? "One absorb is" : `${facts.absorbs.toLocaleString("en-US")} absorbs are`} counted with
          the liquidations.
        </ExplainBullet>
      )}
      {facts.unrecorded > 0 && (
        <ExplainBullet>
          {times(facts.unrecorded)}, a balance fell between two events with no liquidation recorded. That fall is
          counted with the liquidations.
        </ExplainBullet>
      )}
      {borrower && (
        <>
          <ChartPriceBullets nearest={p.nearest} noFigure={p.none} unit={debtSymbol} at="block" />
          {facts.between === "carried" && (
            <ExplainBullet>
              No daily oracle price was read for this vault, so between events the chart keeps the price of the latest
              one.
            </ExplainBullet>
          )}
        </>
      )}
    </ul>
  );
}

export function fluidFlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every event Fluid has recorded for this position, in the vault's debt token (the collateral token where the position never borrowed), and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, plus the interest earned, less withdrawn, less seized in liquidations, each at the vault oracle's price, plus the change in that price since (Market move), is what the position holds.",
      "Debt: borrowed, plus the interest accrued, less repaid, less cleared by liquidations, is what the position owes.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Debt-token units",
        text: "each vault's oracle prices its collateral in its debt token, so every figure is in the debt token.",
      },
      {
        bold: "Exchange prices",
        text: "the vault keeps each position as raw amounts and grows them by its supply and borrow exchange prices, so a balance grows between events with no event of its own.",
      },
      {
        bold: "Interest",
        text: "each event states both balances just before and after it, so the interest between two events is exact. Between them a balance grows at the rate the vault paid or charged, and after the last at its rate now.",
      },
      {
        bold: "Prices",
        text: `a collateral flow takes the vault oracle's price at its block, and a day between events the price at the day's close. A flow with none takes the nearest within ${NEAR_DAYS} days, and an older price between events is marked with its date.`,
      },
      {
        bold: "Liquidation and absorb",
        text: "liquidators take collateral and clear debt from positions past the liquidation threshold. Past the liquidation max limit, 100% of a position gets liquidated. In an absorb, the protocol absorbs the collateral and settles the debt. Only these lower a balance between the owner's events, so a fall with none recorded is counted with them.",
      },
    ],
    links: [
      { label: "docs.fluid.io", url: DOCS },
      {
        label: "Fluid guides: Protocol Details",
        url: "https://fluid.guides.instadapp.io/vault-protocol/protocol-details",
      },
    ],
  };
}
