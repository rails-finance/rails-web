"use client";

// The card slot of a position page whose positions leg the server did not
// seed (lib/shared/position-tail-page-data.ts, `positionsFailed`): the card's
// skeleton while that leg alone is read, and the index notice with Retry
// where it alone failed, so a page that drew its timeline still says why no
// card stands above it. The status is `positionsLegBefore`/`positionsLegAfter`
// (lib/shared/position-tail-legs.ts).

import { DetailCardSkeleton } from "@/components/shared/detail-body-skeleton";
import { IndexNotice } from "@/components/shared/index-notice";
import type { PositionsLegStatus } from "@/lib/shared/position-tail-legs";

export function PositionsLegSlot({ status, onRetry }: { status: PositionsLegStatus; onRetry: () => void }) {
  if (status === "pending") return <DetailCardSkeleton />;
  if (status !== "failed") return null;
  // On the card's left edge, beside the lozenge's place (12px and a 6px gap
  // below md, 40px and 8px from md).
  return (
    <div className="pl-[18px] md:pl-12" data-positions-leg="failed">
      <IndexNotice onRetry={onRetry} />
    </div>
  );
}
