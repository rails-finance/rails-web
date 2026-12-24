import type { ReactNode } from "react";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { listWords } from "@/lib/shared/flows-sum";

/** A side's amounts as a Compound overview's summary says them: in words,
 *  where the headline draws each token's icon. The headline carries the
 *  receipt. Null with no amount. */
export const saidAmounts = (legs: readonly { amount: number | null; symbol: string }[]): ReactNode =>
  legs.length === 0 ? null : (
    <span data-prov-exempt="">
      {listWords(legs.map((l) => `${l.amount == null ? "—" : formatHeadlineAmount(l.amount, l.symbol)} ${l.symbol}`))}
    </span>
  );
