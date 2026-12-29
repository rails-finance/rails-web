"use client";

// A Stability Pool deposit on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): its parts, from what the page has read.

import { copiedCards } from "@/components/shared/event-copy-context";
import { useMemo, type ReactNode } from "react";
import {
  PositionPage,
  type PositionFlows,
  type PositionParts,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { LiquityV2DepositEventCard } from "@/components/protocol/liquity/sp-event-card";
import { liquityV2DepositFlowsContent } from "@/components/protocol/liquity/sp-flows-note";
import { useSpReadAfter } from "@/components/protocol/liquity/sp-read-after";
import type { SpDeployment } from "@/lib/liquity-v2/sp-deployment";
import { liquityV2DepositEventPage } from "@/lib/liquity-v2/sp-explorer";
import { spChartWords } from "@/lib/liquity-v2/sp-first-view-words";
import type { LiquityV2DepositEventRow } from "@/lib/sources/api/liquity-v2-sp";

export interface SpDepositPositionPageProps
  extends Pick<PositionTimeline, "tl" | "notice" | "notes" | "boundary" | "loadOlder" | "liveWindow" | "closed">,
    Pick<PositionParts, "focus"> {
  dep: SpDeployment;
  branch: string;
  depositor: string;
  /** The deposit's name, for an event's copy. */
  identityText: () => string;
  heading: ReactNode;
  overview: ReactNode;
  /** The liquidations read gave none. */
  positionNotice: ReactNode;
  rowById: ReadonlyMap<string, LiquityV2DepositEventRow<string>>;
  flows: Pick<PositionFlows, "read" | "timeline" | "over">;
}

export function SpDepositPositionPage({
  dep,
  branch,
  depositor,
  identityText,
  heading,
  overview,
  positionNotice,
  rowById,
  flows,
  focus,
  ...served
}: SpDepositPositionPageProps) {
  const S = dep.stable.symbol;
  // A deposit no collateral was paid to is drawn in its stablecoin alone.
  const { sideUnits, unit } = flows.timeline ?? {};
  const scales = useMemo(() => sideUnits ?? (unit && { collateral: unit }), [sideUnits, unit]);
  const after = useSpReadAfter(scales, rowById, dep);
  const w = spChartWords(S, branch);
  const timeline: PositionTimeline = {
    ...served,
    persistKeyPrefix: `${dep.id}-sp`,
    eventPage: (slot) =>
      liquityV2DepositEventPage({ ...slot, branch, depositor, row: rowById.get(slot.event.id), dep }),
    emptyLabel: "No operations recorded for this deposit",
    renderCard: copiedCards({ position: identityText }, (event, meta) => {
      const row = rowById.get(event.id);
      return row ? (
        <LiquityV2DepositEventCard row={row} isLast={meta.isLast} eventNumber={meta.eventNumber} dep={dep} />
      ) : null;
    }),
  };
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={positionNotice}
      focus={focus}
      map={{ off: "The deposit's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions do not reach a deposit, so it has no tab of them.", standard: "S87" }}
      flows={{
        ...flows,
        after,
        explanation: (
          <div className="space-y-2 text-sm text-rb-500">
            <p>{w.pool}</p>
            {sideUnits && <p>{w.bars}</p>}
            <p>{w.deposit}</p>
            {sideUnits && <p>{w.coll}</p>}
            <p>{w.placed}</p>
            <p>{w.unknown}</p>
          </div>
        ),
        learnMore: liquityV2DepositFlowsContent(branch, S, dep.docs),
        againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
      }}
      around={null}
      timeline={timeline}
    />
  );
}
