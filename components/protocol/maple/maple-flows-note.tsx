// The Lifetime flows panel's text and "?" for a Maple lender
// (lib/maple/flows.ts; rails-ops reference/lifetime-flows-scrubber.md, "Maple").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { TokenFlowsBullets } from "@/components/shared/flows-text";
import type { MapleFlowsNoteFacts } from "@/hooks/useMapleFlows";
import { MP } from "@/lib/maple/flows";
import type { TokenSide } from "@/lib/shared/flow-sums";
import { listWords } from "@/lib/shared/flows-sum";

const MAPLE_DOC_URL = "https://docs.maple.finance";

/** One pool's lines, in its token. */
export const MAPLE_SIDE = {
  into: [
    [MP.deposited, "deposited {}"],
    [MP.received, "received {} by transfer"],
    [MP.interest, "earned {} of interest"],
  ],
  out: [
    [MP.withdrawn, "{} withdrawn"],
    [MP.queue, "{} withdrawn through the queue"],
    [MP.sent, "{} transferred out"],
    [MP.rateFall, "{} lost to falls in the pool's rate"],
  ],
  word: "in the pool",
  grows: true,
  falls: "a fall in the pool's rate",
} as const satisfies Pick<TokenSide, "into" | "out" | "word" | "grows" | "falls">;

export interface MapleFlowsNoteProps {
  /** One per pool the wallet has used, in the order the text names them. */
  facts: readonly MapleFlowsNoteFacts[];
  /** The position's own lines, after the flows'. */
  children?: ReactNode;
}

export function MapleFlowsNote({ facts, children }: MapleFlowsNoteProps): ReactNode {
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);
  const inPool = (f: MapleFlowsNoteFacts) => (facts.length > 1 ? ` in the ${f.assetSymbol} pool` : "");
  const unread = facts.filter((f) => f.now == null);
  return (
    <ul className="space-y-2" data-maple-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets
        // Each pool's token is its own, so no line is shared.
        sums={Object.fromEntries(facts.flatMap((f) => Object.entries(f.sums).map(([k, v]) => [k + f.assetSymbol, v])))}
        sides={facts.map((f) => ({
          ...MAPLE_SIDE,
          into: MAPLE_SIDE.into.map(([k, words]) => [k + f.assetSymbol, words] as const),
          out: MAPLE_SIDE.out.map(([k, words]) => [k + f.assetSymbol, words] as const),
          symbol: f.assetSymbol,
          now: f.now,
        }))}
        lifetimeMarked={false}
      />
      {unread.length > 0 && (
        <ExplainBullet data-today-estimated="">
          The rate now of the {listWords(unread.map((f) => f.poolSymbol))} {unread.length === 1 ? "pool" : "pools"} was
          not read, so interest since the last event is not counted and these amounts are not compared with what is
          held.
        </ExplainBullet>
      )}
      {facts.map(
        (f) =>
          f.unvalued > 0 && (
            <ExplainBullet key={`unvalued-${f.poolSymbol}`}>
              {n(f.unvalued, "One transfer", "transfers")}
              {inPool(f)} {f.unvalued === 1 ? "has" : "have"} no rate recorded in{" "}
              {f.unvalued === 1 ? "its block, so its value is" : "their blocks, so their value is"} counted in the
              interest of the next event.
            </ExplainBullet>
          ),
      )}
      {facts.map(
        (f) =>
          f.unrated > 0 && (
            <ExplainBullet key={`unrated-${f.poolSymbol}`}>
              {n(f.unrated, "One transaction", "transactions")}
              {inPool(f)} {f.unrated === 1 ? "has" : "have"} no rate recorded in{" "}
              {f.unrated === 1 ? "its block" : "their blocks"}, so the interest up to {f.unrated === 1 ? "it" : "them"}{" "}
              is counted at the next event that has one.
            </ExplainBullet>
          ),
      )}
      {facts.map(
        (f) =>
          f.unmatched > 0 && (
            <ExplainBullet key={`unmatched-${f.poolSymbol}`}>
              In {n(f.unmatched, "one transaction", "transactions")}
              {inPool(f)} the amounts do not add up to the change in what was held; the difference is counted as
              interest.
            </ExplainBullet>
          ),
      )}
      {children}
    </ul>
  );
}

export function mapleFlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every event Maple has recorded for this wallet in one pool, in the pool's token, and the line under them draws its claim at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Deposited, plus received by transfer, plus the interest earned, less withdrawn, less withdrawn through the queue, less transferred out, is the claim: the wallet's shares and its shares in the withdrawal queue at the pool's rate.",
      "Each event states the claim at the pool's rate in its block, so the interest between two events is the claim's rise less what moved.",
      "Amounts are in the pool's token, USDC or USDT, with no dollar price: pricing a stablecoin at a fixed $1 would hide the moment it stopped being worth one.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Pool shares",
        text: "a lender holds shares of the pool, a standard vault token (ERC-4626) whose value in USDC or USDT rises as the pool's borrowers pay interest. It falls when a loan loses value: the pool delegate, the manager that runs the pool's lending, marks it as impaired, or it defaults.",
      },
      {
        bold: "The pool's rate",
        text: "what the pool holds over its shares. A day between two events takes a straight line from the rate at one to the rate at the next, and after the last to the exit rate now, which is what a share pays out on withdrawal. Past rates do not set future ones.",
      },
      {
        bold: "Two pools",
        text: "a wallet that has used both pools has a chart for each, and the one drawn is the chosen event's. USDC and USDT are never added together.",
      },
      {
        bold: "Acts by another address",
        text: "another wallet can send this one shares or deposit for it, with no act of its own. Nothing can leave that way unless the wallet first signed an allowance that lets another address move up to a set number of its shares.",
      },
      {
        bold: "What the chain records",
        text: "every deposit, withdrawal, transfer and queue fill, with the rate each used. The loans behind the rate, and the borrowers' collateral that custodians hold off-chain, are Maple's records.",
      },
      {
        bold: "Withdrawal queue",
        text: "exiting means requesting a withdrawal and waiting for it to be processed, first in, first out, as the pool has cash. Shares in the queue are still the lender's until a fill pays them out, at the exit rate then.",
      },
    ],
    links: [{ label: "Maple docs", url: MAPLE_DOC_URL }],
  };
}
