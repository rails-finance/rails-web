// The Lifetime flows panel's Explanation lines and "?" for a LlamaLend
// position (lib/llamalend/flows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "LlamaLend").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ChartPriceBullets, TokenFlowsBullets } from "@/components/shared/flows-text";
import { LL, LLAMALEND_BLOCK_READS, type LlamalendFlowFacts } from "@/lib/llamalend/flows";
import { llamalendConverted } from "@/lib/llamalend/held-usd";
import type { TokenSide } from "@/lib/shared/flow-sums";
import { formatNumber } from "@/lib/utils/format";
import type { LlamalendFactoryKind } from "@/lib/llamalend/asset-catalog";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { notAskedWords } from "@/lib/shared/not-asked";

const DOCS = "https://docs.curve.finance/user/llamalend/overview";

export interface LlamalendFlowsNoteProps {
  facts: LlamalendFlowFacts | null;
  collSymbol: string;
  debtSymbol: string;
}

/** A position's lines by token. `bands`: the borrowed token the AMM took in for
 *  the collateral it sold, held beside what is left of it. */
export const LLAMALEND_SIDES = {
  collateral: {
    into: [
      [LL.collIn, "deposited {}"],
      [LL.boughtBack, "had {} bought back in [soft liquidation|soft-liquidation]"],
    ],
    out: [
      [LL.collOut, "{} withdrawn"],
      [LL.softSold, "{} sold in [soft liquidation|soft-liquidation]"],
      [LL.collSeized, "{} seized in liquidations"],
    ],
    word: "as collateral",
    grows: false,
  },
  bands: {
    into: [[LL.softReceived, "received {} for the collateral sold"]],
    out: [
      [LL.softSpent, "{} spent buying it back"],
      [LL.metDebt, "{} put to the debt in self-liquidation"],
      [LL.collOut, "{} withdrawn"],
      [LL.collSeized, "{} seized in liquidations"],
    ],
    word: "beside the collateral",
    grows: false,
  },
  debt: {
    into: [
      [LL.borrowed, "borrowed {}"],
      [LL.accrued, "accrued {} of [interest]"],
    ],
    out: [
      [LL.repaid, "{} repaid"],
      [LL.debtLiquidated, "{} cleared by liquidations"],
    ],
    word: "owed",
    grows: true,
  },
} as const satisfies Record<string, Pick<TokenSide, "into" | "out" | "word" | "grows">>;

const count = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);

export function LlamalendFlowsNote({ facts, collSymbol, debtSymbol }: LlamalendFlowsNoteProps): ReactNode {
  if (!facts) return null;
  const { pricing: p, sums, now } = facts;
  const traded = facts.softSold + facts.boughtBack > 0;
  const sides: TokenSide[] = [
    { ...LLAMALEND_SIDES.collateral, symbol: collSymbol, now: now.coll },
    { ...LLAMALEND_SIDES.debt, symbol: debtSymbol, now: now.debt },
  ];
  return (
    <ul className="space-y-2" data-llamalend-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets sums={sums.tokens} sides={sides} lifetimeMarked={false} />
      {facts.withConv && (
        <TokenFlowsBullets
          sums={sums.bands}
          sides={[{ ...LLAMALEND_SIDES.bands, symbol: debtSymbol, now: facts.convUnreadRows > 0 ? null : now.conv }]}
          lifetimeMarked={false}
          lead="In soft liquidation it"
        />
      )}
      {!facts.withConv && traded && (
        <ExplainBullet>
          The {debtSymbol} it received for the {collSymbol} sold was not recorded, so it is not in these amounts.
        </ExplainBullet>
      )}
      {!facts.withConv && llamalendConverted(facts.convertedTaken) > 0 && (
        <ExplainBullet>
          Liquidations also took {formatNumber(facts.convertedTaken)} {debtSymbol} held beside the collateral.
        </ExplainBullet>
      )}
      {!facts.withConv && llamalendConverted(facts.metDebt) > 0 && (
        <ExplainBullet>
          Of the {debtSymbol} repaid, {formatNumber(facts.metDebt)} came from what was held beside the collateral.
        </ExplainBullet>
      )}
      {[now.coll, now.debt].includes(null) && (
        <ExplainBullet data-today-estimated="">
          What the position holds and owes now was not read in full, so these amounts are not all compared with it.
        </ExplainBullet>
      )}
      {facts.withConv && facts.convUnreadRows > 0 && (
        <ExplainBullet>
          At {count(facts.convUnreadRows, "one event", "events")} the {debtSymbol} held beside the collateral was not
          recorded, so what soft liquidation received is counted at a later event or not at all.
        </ExplainBullet>
      )}
      {facts.withConv && facts.convEstimatedRows > 0 && (
        <ExplainBullet>
          What soft liquidation received before{" "}
          {count(facts.convEstimatedRows, "one closing repayment", "closing repayments")} is an estimate, at the price
          of that event.
        </ExplainBullet>
      )}
      {facts.unstatedRows > 0 && (
        <ExplainBullet>
          The balances after {count(facts.unstatedRows, "one event", "events")} were not read from the chain, so the
          collateral and debt stand as the event before left them, less the event&apos;s amounts, until a later event
          states them.
        </ExplainBullet>
      )}
      <ChartPriceBullets nearest={p.nearest} noFigure={p.none} unit={debtSymbol} at="block" />
      {facts.notAsked > 0 && (
        <ExplainBullet>
          {notAskedWords(
            facts.notAsked,
            p.nearest + p.none,
            ["event", "events"],
            "the price at the block",
            `the newest ${LLAMALEND_BLOCK_READS} blocks the server has not stored`,
          )}
        </ExplainBullet>
      )}
    </ul>
  );
}

/** `factory`: the market's lineage, which decides who its interest goes to. */
export function llamalendFlowsContent(factory: LlamalendFactoryKind | null): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every event the index has recorded for this position, in the market's borrowed token, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, plus what the AMM bought back, less withdrawn, less what the AMM sold in soft liquidation, less seized in liquidations, each at the AMM's oracle price, plus the change in that price since (Market move), is the collateral in the bands.",
      "Debt: borrowed, plus the interest accrued, less repaid, less cleared by liquidations, is what the position owes.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Borrowed-token units",
        text: "each market's AMM prices its collateral in the token it lends, so every figure is in that token.",
      },
      {
        bold: "Soft liquidation",
        text: "the collateral is spread over a range of price bands; inside them the AMM sells collateral as the price falls and buys it back as it rises. It sells below the oracle's price and buys above it, so each round trip loses. What it received stays in the bands, beside the collateral left.",
      },
      {
        bold: "Hard liquidation",
        text: "once the position's health falls below zero, anyone may repay its debt, in full or in part, and take what is in its bands. Health falls as the price moves down through the bands, with interest, and with each round trip's loss.",
      },
      {
        bold: "Interest",
        text: `the debt grows at the market's rate, and each event states the position after it, so the interest between two events is exact. ${
          factory === "crvusd"
            ? "It goes to Curve: scrvUSD savers and veCRV lockers. "
            : factory === "oneway"
              ? "All of it goes to the market's lenders. "
              : ""
        }It also raises the prices of the bands, so they come nearer with no move in the market.`,
      },
      {
        bold: "Prices",
        text: `an event takes the AMM's oracle price at its block, or the nearest within ${NEAR_DAYS} days. No daily price is recorded, so between events the last one stands, marked with its date once it is more than ${NEAR_DAYS} days old.`,
      },
    ],
    links: [{ label: "docs.curve.finance", url: DOCS }],
  };
}
