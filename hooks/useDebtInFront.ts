"use client";

import { useEffect, useState } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";

/** What `/api/liquity-v2/debt-in-front` answers. */
export interface TroveQueueAnswer {
  debtInFront: number | null;
  trovesAhead: number | null;
  /** The branch's whole debt, which the first is a share of. */
  queueDebtTotal: number | null;
  /** TroveManager.lastZombieTroveId at the read ("0" for none): the one dormant Trove a
   *  redemption takes before the sorted list. Null where the answer did not carry it. */
  lastZombieTroveId: string | null;
}

export interface TroveQueue extends TroveQueueAnswer {
  loading: boolean;
}

const UNREAD: TroveQueueAnswer = {
  debtInFront: null,
  trovesAhead: null,
  queueDebtTotal: null,
  lastZombieTroveId: null,
};

const answerOf = (data: Partial<TroveQueueAnswer> | null | undefined): TroveQueueAnswer =>
  typeof data?.debtInFront === "number"
    ? {
        debtInFront: data.debtInFront,
        trovesAhead: typeof data.trovesAhead === "number" ? data.trovesAhead : null,
        queueDebtTotal: typeof data.queueDebtTotal === "number" ? data.queueDebtTotal : null,
        lastZombieTroveId: typeof data.lastZombieTroveId === "string" ? data.lastZombieTroveId : null,
      }
    : UNREAD;

/**
 * A Liquity V2 Trove's place in its branch's redemption queue: the BOLD debt
 * at interest rates at or below the Trove's, interest included, and the count
 * of those Troves. Redemptions take a branch's lowest rate first, so this is
 * what they take before they reach the Trove.
 *
 * The backend walks the branch on chain (MultiTroveGetter) at each request,
 * cached 30 s. One read per Trove: `collateralType` and `troveId` are unset
 * for a Trove that is not open, which asks nothing.
 */
export function useDebtInFront(collateralType: string | undefined, troveId: string | undefined): TroveQueue {
  // Null until the read ends, so a caller holds a placeholder and never
  // states "not read" of a read still to come.
  const [answer, setAnswer] = useState<TroveQueueAnswer | null>(null);
  // A fixture page reads nothing live (components/shared/page-fixture.tsx).
  const fixture = usePageFixture();
  const asks = Boolean(!fixture && collateralType && troveId);

  useEffect(() => {
    if (!asks || !collateralType || !troveId) return;
    let cancelled = false;
    setAnswer(null);
    (async () => {
      let read = UNREAD;
      try {
        const response = await fetch(
          `/api/liquity-v2/debt-in-front?${new URLSearchParams({ collateralType, troveId })}`,
        );
        if (response.ok) read = answerOf((await response.json())?.data);
      } catch (err) {
        console.error("Error fetching debt in front:", err);
      }
      if (!cancelled) setAnswer(read);
    })();
    return () => {
      cancelled = true;
    };
  }, [asks, collateralType, troveId]);

  if (fixture) return { ...answerOf(collateralType && troveId ? fixture.troveQueue : null), loading: false };
  return { ...(answer ?? UNREAD), loading: asks && answer == null };
}
