"use client";

// The Chart tab's read after an Aave V4 event: each event carries the
// position's balances and prices at its block, so there is no request, and
// the totals are its sheet's (`aaveV4After`).

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import type { AfterRead } from "@/lib/shared/after-event";
import { isAaveV4Event } from "@/lib/shared/types/event-shape";
import { aaveV4After } from "./aave-v4-event-sheet";

export const AAVE_V4_READ_AFTER: ReadAfter = {
  held: () => true,
  useRead: (event) => {
    const debtMissing = useUnseenDebt() != null;
    return useMemo((): AfterRead | null => {
      if (!event) return null;
      return isAaveV4Event(event)
        ? aaveV4After(event.context.data, event.blockNumber, debtMissing)
        : { status: "none", why: "this event does not state the position after it" };
    }, [event, debtMissing]);
  },
};
