"use client";

// The liquidations between a deposit's touches are a read of their own: where
// it gave none, the page says so above the timeline their rows are missing from.

import { TryAgain } from "@/components/shared/try-again";
import type { SpLiquidationsRead } from "@/lib/liquity-v2/sp-liquidations";

export function SpLiquidationsUnread({ read, ask }: { read: SpLiquidationsRead; ask: () => void }) {
  if (read === "done" || read === "reading") return null;
  return (
    <div className="text-sm text-rb-500" data-sp-liquidations-read={read} data-anatomy="L7.2">
      {read === "refused" ? (
        <p>What each liquidation did to this deposit could not be worked out, so the timeline leaves it out.</p>
      ) : read === "asking" ? (
        <span role="status">Reading what each liquidation did to this deposit…</span>
      ) : (
        <TryAgain ask={ask}>What each liquidation did to this deposit could not be read just now.</TryAgain>
      )}
    </div>
  );
}
