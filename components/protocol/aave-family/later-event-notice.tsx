// The line under Aave V3's and SparkLend's balances where the Pool read failed
// and the account has an event after them (lib/aave-family/index-lag.ts,
// ui-jobs 1286): the card's `notice`, which the overview draws under the two
// balances (app-anatomy Z1.4).

import type { ReactNode } from "react";
import { laterEventWords, type LagStated } from "@/lib/aave-family/index-lag";

/** The line; undefined where the balances leave no known event out. */
export const laterEventNotice = ({ indexTrails }: LagStated): ReactNode =>
  indexTrails ? (
    <div className="mb-2 text-xs text-rb-500" data-index-trails={indexTrails.indexBlock}>
      {laterEventWords("The balances here", indexTrails)} Reload to try again.
    </div>
  ) : undefined;
