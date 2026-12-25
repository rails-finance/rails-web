// The Lifetime flows panel's Explanation lines and "?" for a Lido Lend
// position (lib/lido-lend/flows.ts over lib/morpho/flows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Morpho").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { LidoLendFlowsNoteFacts } from "@/hooks/useLidoLendFlows";
import { LIDO_LEND_FLOW_PRICE_DAYS } from "@/lib/lido-lend/flows";
import { LIDO_LEND_POSITION_DETAILS } from "@/lib/lido-lend/learn-more";
import { LIDO_LEND_DOCS } from "@/lib/lido-lend/deployment";
import { notAskedWords } from "@/lib/shared/not-asked";

export function LidoLendFlowsNote({ facts }: { facts: LidoLendFlowsNoteFacts | null }): ReactNode {
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);
  const borrower = facts?.roles.borrower ?? true;
  const lender = facts?.roles.lender ?? false;
  return (
    <div className="space-y-2" data-lido-lend-flows-note="" data-anatomy="F14">
      <p>
        Every figure is in WETH, the market&apos;s loan asset: Lido Lend prices nothing in USD, and the market&apos;s
        oracle prices wstETH in WETH.
        {borrower &&
          " Each wstETH flow is converted at the oracle's price, so on the collateral side the last line, Market move, is the change in that price since each flow."}
      </p>
      {borrower && (
        <p>
          The debt side adds up to what the position owes: borrowed, plus the interest accrued, less what was repaid,
          what settlements cancelled, what liquidators repaid and any bad debt. Each event states the debt just before
          and after it as the market&apos;s totals at that event price the borrow shares, so the interest between two
          events is exact to the base unit. Between events the debt grows at the rate the market charged until the next
          one; after the last, at the market&apos;s Borrow APY now.
        </p>
      )}
      {lender && (
        <p>
          The {borrower ? "supply" : "bar"} adds up to what the position has supplied: supplied, plus the interest
          earned, less what was withdrawn or exchanged in settlements.
          {facts?.vault
            ? " A vault depositor's supply is its vault shares at the vault's rate at the end of each transaction: the vault's supply in the market over its shares. The rise in that rate between transactions is the interest earned."
            : " Each event states the supply just before and after it as the market's totals at that event price the supply shares, so the interest between two events is exact to the base unit."}{" "}
          After the last event the supply grows at the market&apos;s Supply APY now.
        </p>
      )}
      {facts && facts.settlements > 0 && (
        <p data-anatomy="F25·lido-lend">
          {n(facts.settlements, "A settlement", "settlements")} moved this position: a lender&apos;s supply cancels a
          borrower&apos;s debt and takes the same value of collateral at the oracle&apos;s price, with no incentive.
          {borrower
            ? " On a borrower, the collateral taken is Taken in settlements and the debt cancelled is Cancelled in settlements."
            : " On a lender, the supply given up is Exchanged in settlements; the collateral it took left the market."}
        </p>
      )}
      {borrower && facts && facts.liquidations > 0 && (
        <p>
          {n(facts.liquidations, "A liquidation", "liquidations")} seized collateral (Seized in liquidations) and repaid
          debt (Repaid by liquidators).
          {facts.badDebt > 0
            ? ` ${n(facts.badDebt, "One", "of them")} left no collateral, and the debt it could not cover is Bad debt, which the market's lenders bore.`
            : ""}
        </p>
      )}
      {borrower && facts && (
        <p>
          A settlement or a liquidation keeps the oracle price Rails stored for its block; every other collateral flow
          takes the oracle&apos;s price at the end of the last block with an event on its UTC day
          {facts.reads > 0 ? `, read for this page (${n(facts.reads, "one read", "reads")})` : ""}.
          {facts.nearest > 0
            ? ` ${n(facts.nearest, "One collateral flow takes", "collateral flows take")} the nearest price within ${NEAR_DAYS} days; the asterisk beside the figure names each day.`
            : ""}
          {facts.noFigure > 0
            ? ` ${n(facts.noFigure, "One collateral flow has", "collateral flows have")} no figure in WETH, with no price read within ${NEAR_DAYS} days.`
            : ""}
          {facts.notAsked > 0
            ? ` ${notAskedWords(facts.notAsked, facts.nearest + facts.noFigure, ["collateral flow", "collateral flows"], "the price on the day", `at most ${LIDO_LEND_FLOW_PRICE_DAYS} days`)}`
            : ""}{" "}
          Between days with events the collateral keeps the price of the latest priced day, and a price more than{" "}
          {NEAR_DAYS} days old is stated as such.
        </p>
      )}
    </div>
  );
}

export function lidoLendFlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every event Lido Lend has recorded for this position, in WETH, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: supplied, less withdrawn, less taken in settlements and seized in liquidations, each at the market oracle's price, plus the change in that price since (Market move), is what the position holds.",
      "Debt: borrowed, plus the interest accrued, less repaid, cancelled in settlements and repaid by liquidators, is what the position owes: its borrow shares at the market's totals.",
      "Supply: supplied, plus the interest earned, less withdrawn and exchanged in settlements, is what a lender holds: its supply shares at the market's totals, or a depositor's vault shares at the vault's rate.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "WETH units",
        text: "The market's oracle prices wstETH in WETH, and Lido Lend has no USD price, so every figure is in WETH.",
      },
      {
        bold: "Shares",
        text: "Debt and supply are shares of the market's totals; the market's interest raises what each share is worth, so a balance grows between events with no event of its own.",
      },
      ...LIDO_LEND_POSITION_DETAILS,
    ],
    links: [
      { label: LIDO_LEND_DOCS.architecture.label, url: LIDO_LEND_DOCS.architecture.href },
      { label: LIDO_LEND_DOCS.market.label, url: LIDO_LEND_DOCS.market.href },
    ],
  };
}
