"use client";

// What a dormant Trove's owner is told, on Liquity V2 and its forks: why it is
// dormant, how a redemption treats it, and what the owner can do.

import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { H } from "@/lib/shared/explainer-prose";

export function dormantStatement({
  protocol,
  coll,
  symbol,
  owes,
  redeemedFirst,
  reserve,
}: {
  protocol: string;
  coll: number;
  symbol: string;
  owes: boolean;
  /** The Trove is the TroveManager's lastZombieTroveId; null where that is
   *  not read. */
  redeemedFirst: boolean | null;
  /** The gas deposit a close returns ("0.0375 WETH"). */
  reserve?: string;
}): ReactNode {
  const terms = liquityFamilyTerms(protocol);
  const deposit = reserve ? <> and the {reserve} liquidation reserve</> : null;
  return owes ? (
    <span key="zombie">
      A partial redemption left this Trove below the branch&rsquo;s minimum debt, which makes it{" "}
      <H>{terms.dormantText}</H>: out of the rate-ordered redemption queue.{" "}
      {redeemedFirst == null ? (
        <>
          A redemption reaches it only while it is the {terms.dormantNoun} the TroveManager holds as lastZombieTroveId.
        </>
      ) : redeemedFirst ? (
        <>
          The TroveManager holds it as the branch&rsquo;s last {terms.dormantNoun} (lastZombieTroveId), so the next
          redemption on the branch takes it first.
        </>
      ) : (
        <>
          A redemption reaches only the {terms.dormantNoun} the TroveManager holds as lastZombieTroveId, and this Trove
          is not it, so no redemption reaches this one.
        </>
      )}{" "}
      The owner can close it to take back the collateral{deposit}, or borrow back above the minimum to rejoin the queue.
    </span>
  ) : (
    <span key="zombie">
      Redemption cancelled all of its debt, which leaves it <H>{terms.dormantText}</H>: outside the redemption queue.
      With no debt, a redemption cannot reach it and there is nothing to liquidate. Closing the Trove returns the{" "}
      <H>
        <AmountText value={coll} /> {symbol}
      </H>
      {deposit} to the owner.
    </span>
  );
}
