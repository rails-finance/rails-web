// The Lifetime flows panel's text and "?" for a Frankencoin
// position (lib/frankencoin/flows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Frankencoin").

import type { ReactNode } from "react";
import { FrankencoinTerms } from "@/components/protocol/frankencoin/frankencoin-terms";
import type { FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { TokenFlowsBullets } from "@/components/shared/flows-text";
import { FC, type FrankencoinFlowFacts } from "@/lib/frankencoin/flows";
import type { TokenSide } from "@/lib/shared/flow-sums";

const DOCS = "https://docs.frankencoin.com";

export interface FrankencoinFlowsNoteProps {
  facts: FrankencoinFlowFacts | null;
  collSymbol: string;
  /** The live read, for the terms a mint and a challenge run on; null while it
   *  is out, where it failed and on a closed position. */
  chain: FrankencoinChainResponse | null;
}

/** A position's lines by token: its collateral's and ZCHF's. */
export const FRANKENCOIN_SIDES = {
  collateral: {
    into: [[FC.deposited, "deposited {}"]],
    out: [
      [FC.withdrawn, "{} withdrawn"],
      [FC.soldChallenge, "{} sold by challenge"],
      [FC.soldForced, "{} sold at expiry"],
    ],
    word: "held",
    grows: false,
  },
  debt: {
    into: [
      [FC.paidOut, "received {} from its mints"],
      [FC.reserve, "set aside {} as its [reserve share|reserve-share]"],
      [FC.interest, "was charged {} of interest up front"],
      [FC.minted, "minted {} (split not read)"],
    ],
    out: [
      [FC.repaid, "{} repaid"],
      [FC.reserveBack, "{} of reserve share returned"],
      [FC.repaidWhole, "{} repaid (split not read)"],
      [FC.clearedChallenge, "{} cleared by challenge sales"],
      [FC.clearedForced, "{} cleared by forced sales"],
    ],
    word: "owed",
    grows: false,
  },
} as const satisfies Record<string, Pick<TokenSide, "into" | "out" | "word" | "grows">>;

export function FrankencoinFlowsNote({ facts: f, collSymbol, chain }: FrankencoinFlowsNoteProps): ReactNode {
  const unsplit = f ? f.unsplitMints + f.unsplitRepays : 0;
  const gaps = f ? f.collGaps + f.debtGaps : 0;
  return (
    <ul className="space-y-2" data-frankencoin-flows-note="" data-anatomy="F14">
      {f && (
        <TokenFlowsBullets
          sums={f.sums}
          sides={[
            { ...FRANKENCOIN_SIDES.collateral, symbol: collSymbol, now: f.now?.collateral },
            { ...FRANKENCOIN_SIDES.debt, symbol: "ZCHF", now: f.now?.debt },
          ]}
          lifetimeMarked={false}
        />
      )}
      {f && !f.now && (
        <ExplainBullet data-today-estimated="">
          What the position holds and owes now was not read, so these amounts are not compared with it.
        </ExplainBullet>
      )}
      {unsplit > 0 && (
        <ExplainBullet>
          {unsplit === 1
            ? "The receipt of one mint or repayment was not read, so its interest and reserve share are not told apart. Reload to try again."
            : `The receipts of ${unsplit.toLocaleString("en-US")} mints or repayments were not read, so their interest and reserve share are not told apart. Reload to try again.`}
        </ExplainBullet>
      )}
      {f && f.understated > 0 && (
        <ExplainBullet>
          Its first event states less collateral than it held, so the deposit is counted from the next one.
        </ExplainBullet>
      )}
      {gaps > 0 && (
        <ExplainBullet>
          {gaps === 1
            ? "One event starts from a balance the event before it did not leave; the difference is counted with that event."
            : `${gaps.toLocaleString("en-US")} events start from a balance the event before did not leave; each difference is counted with its event.`}
        </ExplainBullet>
      )}
      {chain && !chain.isClosed && <FrankencoinTerms chain={chain} />}
    </ul>
  );
}

export function frankencoinFlowsContent(hub?: "v1" | "v2"): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up every ledger row the index has recorded for this position, the collateral in its token and the debt in ZCHF, and the line under them draws what it held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, less withdrawn, less sold by challenge or at expiry, is the collateral the position holds.",
      "Debt: paid out, plus the reserve share, plus the interest paid up front, less repaid, less the reserve share returned, less cleared by sales, is what the position owes.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Gross debt",
        text: "a mint adds its whole amount to the debt. The wallet receives it less the position's reserve share and the interest for the remaining term.",
        sources: [{ label: "what a mint pays out", url: `${DOCS}/positions/adjust` }],
      },
      {
        bold: "Interest up front",
        text:
          hub === "v1"
            ? "each mint pays the rate fixed at opening up front, to expiry and for at least 4 weeks, and it is not returned; nothing accrues afterwards."
            : "interest for the remaining term is paid at each mint, at the rate in force then, and is not returned; nothing accrues afterwards.",
        sources: [{ label: "interest on positions", url: `${DOCS}/positions` }],
      },
      {
        bold: "Reserve share",
        text: "the reserve share of each mint stays in the system reserve and is released on repayment: in full while the reserve covers every position's share, in proportion when losses have drawn it down.",
        sources: [{ label: "the reserve", url: `${DOCS}/reserve` }],
      },
      {
        bold: "Challenges",
        text: `Frankencoin has no liquidation: anyone can challenge the declared price. In the first phase anyone can avert the challenge by buying the challenger's stake at that price. In the second the position's collateral sells at a price that falls to zero, and the proceeds clear its debt.${hub === "v1" ? " The first phase ends at the position's expiry where that comes sooner." : ""}`,
        sources: [{ label: "challenges and sales", url: `${DOCS}/positions/auctions` }],
      },
      {
        bold: "Expiry",
        text:
          hub === "v1"
            ? "a position cannot mint after its expiry."
            : "after its expiry a position cannot mint, and anyone may buy its collateral in a forced sale.",
      },
      {
        bold: "No price oracle",
        text: "nothing in Frankencoin states what the collateral is worth in ZCHF, so each side is counted in its token and drawn on its own scale.",
      },
    ],
    links: [{ label: "Frankencoin docs", url: DOCS }],
  };
}
