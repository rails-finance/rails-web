"use client";

// The notice's statement of what other Troves' liquidations have added to an
// open Trove: in the live figures, and in no event yet.

import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { TROVE_NOTES } from "@/lib/liquity/receipt-notes";
import { H } from "@/lib/shared/explainer-prose";

/** One side: its amount from the page's live read, and that read's receipt
 *  (the contract and the call). */
interface Side {
  amount: number;
  symbol: string;
  read: Omit<Provenance, "summary">;
}

const gainProv = (side: "Collateral" | "Debt", read: Side["read"]): Provenance => ({
  ...read,
  words: side === "Collateral" ? TROVE_NOTES.collateralPassed : TROVE_NOTES.debtPassed,
  summary: `${side} from redistribution, not yet recorded. A liquidation the Stability Pool does not cover passes the liquidated Trove's collateral and debt to the other Troves, each in proportion to its stake. The contract holds this Trove's share apart and adds it to the recorded balance at the Trove's next change.`,
});

/** Nothing where nothing waits. */
export function redistributionWaiting(coll: Side, debt: Side): ReactNode[] {
  const hasColl = coll.amount > 1e-6;
  const hasDebt = debt.amount > 0.01;
  if (!hasColl && !hasDebt) return [];
  const both = hasColl && hasDebt;
  const figure = (side: "Collateral" | "Debt", s: Side) => (
    <Prov info={gainProv(side, s.read)}>
      <H>
        <AmountText value={s.amount} /> {s.symbol}
      </H>
    </Prov>
  );
  return [
    <span key="redistribution">
      {hasColl && <>{figure("Collateral", coll)} of collateral</>}
      {both && " and "}
      {hasDebt && <>{figure("Debt", debt)} of debt</>} from other Troves&rsquo; liquidations {both ? "have" : "has"}{" "}
      reached this Trove. The figures above include {both ? "them" : "it"}; the contract records {both ? "them" : "it"}{" "}
      at the Trove&rsquo;s next change.
    </span>,
  ];
}
