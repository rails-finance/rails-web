// The Lifetime flows panel's Explanation lines and "?" for a Fluid position
// (lib/fluid/flows.ts; rails-ops reference/lifetime-flows-scrubber.md, "Fluid").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { FluidFlowsNoteFacts } from "@/hooks/useFluidFlows";

const DOCS = "https://docs.fluid.io";

export interface FluidFlowsNoteProps {
  facts: FluidFlowsNoteFacts | null;
  collSymbol: string;
  debtSymbol: string;
}

export function FluidFlowsNote({ facts, collSymbol, debtSymbol }: FluidFlowsNoteProps): ReactNode {
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);
  const borrower = facts?.borrower ?? true;
  const p = facts?.pricing;
  return (
    <div className="space-y-2" data-fluid-flows-note="" data-anatomy="F14">
      {borrower ? (
        <p>
          Every figure is in {debtSymbol}, this vault&apos;s debt token: Fluid prices nothing in USD, and the
          vault&apos;s oracle prices {collSymbol} in {debtSymbol}. Each {collSymbol} flow is converted at that price, so
          on the collateral side the last line, Market move and interest since the last event, is the change in the
          price since each flow with the interest the collateral earned since the last event.
        </p>
      ) : (
        <p>
          Every figure is in {collSymbol}, this vault&apos;s collateral token. The position never borrowed, so it is one
          bar and needs no price.
        </p>
      )}
      <p>
        Each event states both balances just before and after it, read from the vault at its block, so the interest
        between two events is exact to the base unit: the collateral&apos;s is Interest earned
        {borrower ? ", the debt's Interest accrued" : ""}. Between events each balance grows at the rate the vault paid
        {borrower ? " or charged" : ""} until the next one (its interest over the balance and the time); after the last,
        at the vault&apos;s rate now, and today&apos;s figure is the vault&apos;s live read.
      </p>
      {facts && facts.liquidations + facts.absorbs + facts.unrecorded > 0 && (
        <p>
          {facts.liquidations > 0 &&
            `${n(facts.liquidations, "A liquidation", "liquidations")} took collateral (Seized in liquidations) and cleared debt (Cleared by liquidations). `}
          {facts.absorbs > 0 &&
            `${n(facts.absorbs, "An absorb", "absorbs")}, where the protocol absorbs a position's collateral and settles its debt, ${facts.absorbs === 1 ? "is" : "are"} counted in the same lines. `}
          Each one&apos;s figures are the vault&apos;s balances read either side of its block.
          {facts.unrecorded > 0 &&
            ` ${facts.unrecorded === 1 ? "Once" : `${facts.unrecorded.toLocaleString("en-US")} times`}, a balance stood lower at an event than the event before it left it, with no liquidation recorded between them. In a Fluid vault only a liquidation lowers a balance between the owner's operations, so that fall is counted in the liquidation lines.`}
        </p>
      )}
      {borrower && p && (
        <p>
          {p.row > 0 ? rowSentence(p) : ""}
          {p.nearest + p.none > 0 ? missingSentence(p, collSymbol) : ""}
          {facts?.between === "store"
            ? `Between events the collateral takes the vault oracle's price at the close of each day, the last one carried over a day with none recorded, and a price more than ${NEAR_DAYS} days old is stated as such.`
            : `No daily oracle price was read for this vault, so between events the collateral keeps the price of its latest event, and a price more than ${NEAR_DAYS} days old is stated as such.`}
        </p>
      )}
    </div>
  );
}

/** The flows valued at their own block's price. */
function rowSentence(p: FluidFlowsNoteFacts["pricing"]): string {
  if (p.rowLiq === p.row)
    return `${p.row === 1 ? "One collateral flow, a liquidation, is" : `${p.row.toLocaleString("en-US")} collateral flows, liquidations, are`} valued at the vault oracle's price at ${p.row === 1 ? "its block" : "their blocks"}. `;
  return `${p.row === 1 ? "One collateral flow is" : `${p.row.toLocaleString("en-US")} collateral flows are`} valued at the vault oracle's price at ${p.row === 1 ? "its block" : "their blocks"}. `;
}

/** The flows whose block's price is not stored yet: at the nearest, or none. */
function missingSentence(p: FluidFlowsNoteFacts["pricing"], collSymbol: string): string {
  const k = p.nearest + p.none;
  const flows = (n: number) => (n === 1 ? "one" : n.toLocaleString("en-US"));
  const what =
    p.none === 0
      ? `${k === 1 ? "it takes" : "they take"} the nearest within ${NEAR_DAYS} days`
      : p.nearest === 0
        ? `with none within ${NEAR_DAYS} days ${k === 1 ? "it is" : "they are"} stated in ${collSymbol} only`
        : `${flows(p.nearest)} ${p.nearest === 1 ? "takes" : "take"} the nearest within ${NEAR_DAYS} days and ${flows(p.none)} with none so near ${p.none === 1 ? "is" : "are"} stated in ${collSymbol} only`;
  return `The vault oracle's price at ${k === 1 ? "the block of one collateral flow" : `the blocks of ${k.toLocaleString("en-US")} collateral flows`} is not stored yet: ${what}. `;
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
        bold: "Liquidation and absorb",
        text: "liquidators take collateral and clear debt from positions past the liquidation threshold. Past the liquidation max limit, 100% of a position gets liquidated. In an absorb, the protocol absorbs the collateral and settles the debt.",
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
