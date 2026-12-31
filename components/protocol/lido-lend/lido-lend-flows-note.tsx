// The Lifetime flows panel's Explanation lines and "?" for a Lido Lend
// position (lib/lido-lend/flows.ts over lib/morpho/flows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Morpho").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { MORPHO_SIDES } from "@/components/protocol/morpho/morpho-flows-note";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { ChartPriceBullets, TOKENS_ESTIMATED, TokenFlowsBullets } from "@/components/shared/flows-text";
import { formatFlowToken } from "@/lib/shared/flows-timeline";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { LidoLendFlowsNoteFacts } from "@/hooks/useLidoLendFlows";
import { LIDO_LEND_FLOW_PRICE_DAYS } from "@/lib/lido-lend/flows";
import { LIDO_LEND_POSITION_DETAILS } from "@/lib/lido-lend/learn-more";
import { LIDO_LEND_DOCS } from "@/lib/lido-lend/deployment";
import { notAskedWords } from "@/lib/shared/not-asked";
import { printCount } from "@/lib/shared/plural";

export function LidoLendFlowsNote({ facts }: { facts: LidoLendFlowsNoteFacts | null }): ReactNode {
  if (!facts) return null;
  const { roles, now } = facts;
  return (
    <ul className="space-y-2" data-lido-lend-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets
        sums={facts.sums}
        sides={[
          { ...MORPHO_SIDES.collateral, symbol: "wstETH", now: now?.collateral },
          { ...MORPHO_SIDES.supply, symbol: "WETH", now: now?.supply },
          { ...MORPHO_SIDES.debt, symbol: "WETH", now: now?.debt },
        ]}
        lifetimeMarked={roles.borrower && !roles.settled}
      />
      {facts.unrated && <UnratedShares {...facts.unrated} />}
      {facts.supplyBlock != null && (
        <ExplainBullet>
          What it supplies now is as of block {facts.supplyBlock.toLocaleString("en-US")}, the latest its vault shares
          were valued at.
        </ExplainBullet>
      )}
      {facts.todayUnread && TOKENS_ESTIMATED}
      {roles.borrower && (
        <>
          <ChartPriceBullets nearest={facts.nearest} noFigure={facts.noFigure} unit="WETH" at="day" />
          {facts.notAsked > 0 && (
            <ExplainBullet>
              {notAskedWords(
                facts.notAsked,
                facts.nearest + facts.noFigure,
                ["event", "events"],
                "the price on the day",
                `at most ${LIDO_LEND_FLOW_PRICE_DAYS} days`,
              )}
            </ExplainBullet>
          )}
        </>
      )}
    </ul>
  );
}

/** What the amounts leave out where the vault's rate was not stored. */
function UnratedShares({ rows, into, out, noRate }: NonNullable<LidoLendFlowsNoteFacts["unrated"]>) {
  const shares = (v: number, way: string) =>
    v > 0 && `${formatFlowToken(v, { symbol: "vault shares", scale: 0 })} ${way}`;
  return (
    <ExplainBullet data-vault-unrated="">
      The amounts leave out {[shares(into, "received"), shares(out, "given up")].filter(Boolean).join(" and ")}: the
      vault&apos;s rate was not stored for{" "}
      {noRate ? "any of its events" : rows === 1 ? "that event" : `those ${printCount(rows)} events`}.
      {noRate
        ? " The position's chart is not drawn."
        : " The chart values them at another event's rate, marked with its date."}
    </ExplainBullet>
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
      {
        bold: "Interest",
        text: "Every event states the balance just before and after it, so the interest between two events is exact. A vault depositor's is the rise in what each vault share is worth. After the last event the balance grows at the market's APY now.",
      },
      {
        bold: "Prices",
        text: `A settlement or a liquidation keeps the oracle's price at its block, and any other collateral flow takes the price after the day's last event. A flow with none takes the nearest within ${NEAR_DAYS} days. Between events the last price stands, marked with its date once it is more than ${NEAR_DAYS} days old.`,
      },
      ...LIDO_LEND_POSITION_DETAILS,
    ],
    links: [
      { label: LIDO_LEND_DOCS.architecture.label, url: LIDO_LEND_DOCS.architecture.href },
      { label: LIDO_LEND_DOCS.market.label, url: LIDO_LEND_DOCS.market.href },
    ],
  };
}
