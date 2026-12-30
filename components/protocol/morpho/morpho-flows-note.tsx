// The Lifetime flows panel's Explanation lines and "?" for a Morpho Blue
// position (lib/morpho/flows.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "Morpho").

import { pastLineDetail } from "@/lib/aave-family/past-line";
import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { TryAgain } from "@/components/shared/try-again";
import type { MorphoFlowsNoteFacts } from "@/hooks/useMorphoFlows";
import { MORPHO_PRICE_DAYS } from "@/lib/morpho/price-days";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { ChartPriceBullets, TOKENS_ESTIMATED, TokenFlowsBullets } from "@/components/shared/flows-text";
import { MO } from "@/lib/morpho/flows";
import type { TokenSide } from "@/lib/shared/flow-sums";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { notAskedWords } from "@/lib/shared/not-asked";

const DOCS = {
  MARKET: "https://docs.morpho.org/learn/concepts/blue/",
  LIQUIDATION: "https://docs.morpho.org/learn/concepts/liquidation/",
  IRM: "https://docs.morpho.org/learn/concepts/irm/",
};

export interface MorphoFlowsNoteProps {
  facts: MorphoFlowsNoteFacts | null;
  loanSymbol: string;
  collSymbol: string | null;
  /** Reads again what `facts.unreadDays` and `facts.nowUnread` say was not. */
  again?: () => void;
}

/** A market position's lines by token. Lido Lend's settlements are lines no
 *  Morpho Blue position has. */
export const MORPHO_SIDES = {
  collateral: {
    into: [[MO.collIn, "supplied {} as collateral"]],
    out: [
      [MO.collOut, "{} withdrawn"],
      [MO.collSeized, "{} seized in liquidations"],
      [MO.collSettled, "{} taken in [settlements|settlements]"],
    ],
    word: "as collateral",
    grows: false,
  },
  supply: {
    into: [
      [MO.supplied, "supplied {} to lend"],
      [MO.earned, "earned {} of [interest]"],
    ],
    out: [
      [MO.withdrawn, "{} withdrawn"],
      [MO.supplySettled, "{} exchanged in [settlements|settlements]"],
      [MO.supplyLoss, "{} lost to other positions' bad debt"],
    ],
    word: "supplied",
    grows: true,
  },
  debt: {
    into: [
      [MO.borrowed, "borrowed {}"],
      [MO.accrued, "accrued {} of [interest]"],
    ],
    out: [
      [MO.repaid, "{} repaid"],
      [MO.debtLiquidated, "{} repaid by liquidators"],
      [MO.debtSettled, "{} cancelled in [settlements|settlements]"],
      [MO.badDebt, "{} written off as bad debt"],
    ],
    word: "owed",
    grows: true,
  },
} as const satisfies Record<string, Pick<TokenSide, "into" | "out" | "word" | "grows">>;

export function MorphoFlowsNote({ facts, loanSymbol, collSymbol, again }: MorphoFlowsNoteProps): ReactNode {
  if (!facts) return null;
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);
  const coll = collSymbol ?? "collateral";
  const { roles, now } = facts;
  return (
    <ul className="space-y-2" data-morpho-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets
        sums={facts.sums}
        sides={[
          { ...MORPHO_SIDES.collateral, symbol: coll, now: now?.collateral },
          { ...MORPHO_SIDES.supply, symbol: loanSymbol, now: now?.supply },
          { ...MORPHO_SIDES.debt, symbol: loanSymbol, now: facts.principalRows > 0 ? null : now?.debt },
        ]}
        lifetimeMarked={roles.borrower}
      />
      {facts.todayUnread && TOKENS_ESTIMATED}
      {facts.principalRows > 0 && (
        <ExplainBullet>
          {n(facts.principalRows, "One borrow or repay event states", "borrow or repay events state")} the principal
          only, so interest before {facts.principalRows === 1 ? "it" : "them"} is not counted.
        </ExplainBullet>
      )}
      {roles.borrower && (
        <>
          <ChartPriceBullets nearest={facts.nearest} noFigure={facts.noFigure} unit={loanSymbol} at="day" />
          {facts.notAsked > 0 && (
            <ExplainBullet>
              {notAskedWords(
                facts.notAsked,
                facts.nearest + facts.noFigure,
                ["event", "events"],
                "the price on the day",
                `at most ${MORPHO_PRICE_DAYS} days`,
              )}
            </ExplainBullet>
          )}
          {!facts.closes && (
            <ExplainBullet>
              No daily oracle price is in hand, so between events the chart keeps the price of the latest one.
            </ExplainBullet>
          )}
        </>
      )}
      {(facts.unreadDays > 0 || facts.nowUnread) && again && (
        <ExplainBullet>
          <TryAgain ask={again}>
            {[
              facts.nowUnread ? `${coll}'s current price was not read.` : null,
              facts.unreadDays > 0
                ? `${coll}'s price was not read for ${n(facts.unreadDays, "one day", "days")} with events.`
                : null,
            ]
              .filter(Boolean)
              .join(" ")}
          </TryAgain>
        </ExplainBullet>
      )}
    </ul>
  );
}

/** `liquidation`: what a liquidation of this position does, first of the terms. */
export function morphoFlowsContent(
  name: string,
  liquidation: { title: string; text: string } | null = null,
): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro: `The bars add up every event ${name} has recorded for this position, in the market's loan asset, and the line under them draws what it held and owed at the end of each day.`,
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: supplied, less withdrawn, less seized in liquidations, each at the market oracle's price on its day, plus the change in that price since (Market move), is what the position holds.",
      "Debt: borrowed, plus the interest accrued, less repaid, less repaid by liquidators and any bad debt realized, is what the position owes: its borrow shares at the market's totals.",
      "Supply: supplied, plus the interest earned, less withdrawn and any bad debt realized, is what a lender holds: its supply shares at the market's totals.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      ...pastLineDetail(liquidation?.text, liquidation?.title),
      {
        bold: "Loan-asset units",
        text: "each market's oracle prices its collateral in its loan asset, and Morpho has no USD price, so every figure is in the loan asset.",
      },
      {
        bold: "Shares",
        text: "debt and supply are shares of the market's totals; the market's interest raises what each share is worth, so a balance grows between events with no event of its own.",
      },
      {
        bold: "Interest",
        text: "every event states the balance just before and after it, so the interest between two events is exact. Between them the balance grows at the rate the market charged or paid, and after the last at its APY now.",
      },
      {
        bold: "Prices",
        text: `a collateral flow takes the oracle's price on its day, and a liquidation the price it ran on, where that is known. A flow with none takes the nearest within ${NEAR_DAYS} days, and an older price between events is marked with its date.`,
      },
      {
        bold: "Bad debt",
        text: "a liquidation that leaves no collateral realizes the debt it could not cover as bad debt, and the market's lenders bear it.",
      },
    ],
    links: [
      { label: "docs.morpho.org: Variable Rate Market", url: DOCS.MARKET },
      { label: "docs.morpho.org: Liquidation", url: DOCS.LIQUIDATION },
      { label: "docs.morpho.org: Interest rate model", url: DOCS.IRM },
    ],
  };
}
