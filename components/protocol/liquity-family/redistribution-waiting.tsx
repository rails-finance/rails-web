"use client";

// The notice's statement of what other Troves' liquidations added to an open
// Trove since its last event: in the live figures, and in no event yet.

import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { Prov, type Provenance } from "@/components/shared/provenance";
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
  summary: `${side} from redistribution, not yet recorded. A liquidation the Stability Pool does not cover passes the liquidated Trove's collateral and debt to the other Troves, each in proportion to its stake. The contract holds this Trove's share apart and adds it to the recorded balance at the Trove's next change.`,
});

/** Nothing where nothing waits. */
export function redistributionWaiting(coll: Side, debt: Side): ReactNode[] {
  if (!(coll.amount > 1e-6 || debt.amount > 0.01)) return [];
  const figure = (side: "Collateral" | "Debt", s: Side) => (
    <Prov info={gainProv(side, s.read)}>
      <H>
        <AmountText value={s.amount} /> {s.symbol}
      </H>
    </Prov>
  );
  return [
    <span key="redistribution">
      {figure("Collateral", coll)} of collateral and {figure("Debt", debt)} of debt reached this Trove from other
      Troves&rsquo; liquidations since its last event. The figures above include them; the contract records them at the
      Trove&rsquo;s next change.
    </span>,
  ];
}
