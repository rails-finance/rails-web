// An f(x) position's text under the overview's summary, and the flows' "?"
// (lib/fx/flows.ts; rails-ops reference/lifetime-flows-scrubber.md, "f(x)").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { ChartPriceBullets, TokenFlowsBullets } from "@/components/shared/flows-text";
import type { FxFlowsNoteFacts } from "@/hooks/useFxFlows";
import { FxRebalanceCostLine } from "@/components/protocol/fx/fx-rebalance-cost-line";
import type { FxPoolKey } from "@/lib/fx/asset-catalog";
import { fxScheduleFull } from "@/lib/fx/row-figures";
import { fxBonusClause } from "@/lib/fx/statement-words";
import { FXF } from "@/lib/fx/flows";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { FxPoolTerms } from "@/lib/sources/chain/fx-terms";

const DOCS = "https://fxprotocol.gitbook.io/fx-docs";

export interface FxFlowsNoteProps {
  facts: FxFlowsNoteFacts | null;
  pool: FxPoolKey;
  /** The normalized unit (stETH, WBTC). */
  collSymbol: string;
}

const COLLATERAL = {
  into: [[FXF.collIn, "deposited {}"]],
  out: [
    [FXF.collOut, "{} withdrawn"],
    [FXF.funding, "{} taken as [funding|fx-funding]"],
    [FXF.collRebalanced, "{} taken by rebalances"],
    [FXF.collRedeemed, "{} taken by redemptions"],
    [FXF.collSeized, "{} seized in liquidations"],
    [FXF.collPoolLiq, "{} taken by pool-wide liquidations"],
  ],
  word: "as collateral",
  grows: false,
  falls: "funding",
} as const;

const DEBT = {
  symbol: "fxUSD",
  into: [
    [FXF.borrowed, "borrowed {}"],
    [FXF.badDebt, "took on {} of [other positions' bad debt|fx-bad-debt]"],
  ],
  out: [
    [FXF.repaid, "{} repaid"],
    [FXF.debtRebalanced, "{} cleared by rebalances"],
    [FXF.debtRedeemed, "{} cleared by redemptions"],
    [FXF.debtLiquidated, "{} repaid by liquidators"],
    [FXF.unpaid, "{} left unpaid at liquidation"],
    [FXF.debtPoolLiq, "{} cleared by pool-wide liquidations"],
  ],
  word: "owed",
  grows: false,
  rises: "other positions' bad debt",
} as const;

export function FxFlowsNote({ facts, pool, collSymbol }: FxFlowsNoteProps): ReactNode {
  if (!facts) return null;
  const { now, pricing } = facts;
  return (
    <ul className="space-y-2" data-fx-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets
        sums={facts.sums}
        sides={[
          { ...COLLATERAL, symbol: collSymbol, now: now?.collateral },
          { ...DEBT, now: now?.debt },
        ]}
        lifetimeMarked={false}
      />
      {facts.todayUnread && (
        <ExplainBullet data-today-unread="">
          Today&apos;s balances were not read, so these amounts are not compared with what is held.
        </ExplainBullet>
      )}
      {facts.unrecorded > 0 && (
        <ExplainBullet>
          {facts.unrecorded === 1 ? "Once" : `${facts.unrecorded.toLocaleString("en-US")} times`}, the debt was lower at
          an event than the one before left it, with no rebalance listed between them. That fall is counted as cleared
          by rebalances.
        </ExplainBullet>
      )}
      {facts.rebalanceCost && <FxRebalanceCostLine cost={facts.rebalanceCost} pool={pool} />}
      <ChartPriceBullets nearest={pricing.nearest} noFigure={pricing.none} unit="fxUSD" at="block" />
    </ul>
  );
}

/** `terms`: the pool's terms where the page has read them (an open position);
 *  without them the bounties and fees are said with no rate. */
export function fxFlowsContent(terms?: FxPoolTerms | null): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every change f(x) has made to this position, in fxUSD, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, less withdrawn, less the funding the pool took, less what rebalances, redemptions and liquidations took, each at the oracle price it was made at, plus the change in that price since (Market move), is what the position holds.",
      "Debt: borrowed, plus other positions' bad debt the pool added, less repaid, less what rebalances, redemptions and liquidations cleared, less what a liquidation left unpaid, is what the position owes.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Bounties",
        text: terms
          ? `the position's collateral pays the keeper ${fxBonusClause(terms.rebalanceBonus, terms.liquidateBonus)}.`
          : "on a rebalance or a liquidation, the position's collateral pays the keeper a bounty over the debt repaid.",
      },
      {
        bold: "Fees",
        text: terms
          ? `the pool's default schedule charges ${fxScheduleFull(terms.fees)}. A router can be charged a different one; each timeline row names the schedule it paid.`
          : "the pool can charge for a deposit, a withdrawal, a borrow or a repayment; each timeline row names the schedule it paid.",
      },
      {
        bold: "fxUSD units",
        text: "the pool's oracle prices the collateral in fxUSD, and fxUSD is not pinned to a dollar, so every figure is in fxUSD.",
      },
      {
        bold: "Prices",
        text: `a deposit, a withdrawal or a liquidation is valued at the oracle price the pool recorded with it, and a rebalance, a redemption or a pool-wide liquidation at the min price at the block before, the price it was judged at. An event with none takes the nearest within ${NEAR_DAYS} days. Between events the last price stands, marked with its date once it is more than ${NEAR_DAYS} days old, and today takes the anchor price.`,
      },
      {
        bold: "Balances",
        text: "the pool is read just before and after every block that moved the position, so each event's change is exact to the pool's rounding. A token the pool holds in another unit, such as wstETH in stETH, is converted at its rate at the block. Between events a balance stays as the last event left it.",
      },
      {
        bold: "Funding",
        text: "the pool charges the collateral a funding fee through its collateral index, with no event of the position's; the next event's reading states what it took.",
      },
      {
        bold: "Rebalances and redemptions",
        text: "a keeper repays part of the debt of every position in a tick past the rebalance line and takes collateral plus a bounty; a redemption takes collateral for fxUSD from the riskiest ticks. The position's owner does not act. Where several share a block, the change is on the block's last event.",
      },
      {
        bold: "Bad debt",
        text: "a liquidation that leaves debt unpaid writes it off the position and adds it to every other position's debt through the pool's debt index.",
      },
    ],
    links: [{ label: "f(x) Protocol docs", url: DOCS }],
  };
}
