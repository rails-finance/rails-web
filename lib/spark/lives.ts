// A SparkLend account's lives (lib/aave-family/account-lives.ts), from each
// row's basket after it.
//
// Client-safe.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import { logOf } from "@/lib/aave-v3/account-switches";
import { accountLives, type AccountLife } from "@/lib/aave-family/account-lives";

/** A closed account's lives; null where they do not end empty. `events` must
 *  be the whole history. */
export function sparkClosedLives(events: readonly BaseActivityEvent[]): AccountLife[] | null {
  const lives = accountLives(
    events
      .filter(isSparkEvent)
      .filter((e) => e.context.data.eventType !== "emode")
      .sort((a, b) => a.blockNumber - b.blockNumber || logOf(a) - logOf(b))
      .map((e) => {
        const d = e.context.data;
        // The basket leaves out dust already (lib/sources/api/spark-timeline.ts).
        return { timestamp: e.timestamp, holds: (d.allSupplies?.length ?? 0) + (d.allDebts?.length ?? 0) > 0 };
      }),
  );
  return lives.length > 0 && lives[lives.length - 1].to != null ? lives : null;
}
