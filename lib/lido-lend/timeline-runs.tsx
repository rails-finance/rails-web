"use client";

// Lido Lend timeline runs: a controller activation step logged in the same
// transaction as a core action of the position draws as a line on that
// action's card, one row for both (lib/lido-lend/same-tx.ts says which step
// rides which action). It rides the runs seam's `asOneEvent`, Fluid's and
// Alchemix's mechanism for one transaction drawn as one row: nothing is hidden
// behind a click, and "Collapse like events" does not reach it. The count line
// still counts events, both logs; the card numbers itself by both.

import { useMemo, type ReactNode } from "react";
import { SpineTipContext } from "@/components/shared/spine-column";
import { isLidoLendEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { lidoLendRiderAnchors } from "@/lib/lido-lend/same-tx";

const logIndex = (e: LidoLendEvent) => e.context.data.log_index;

function renderMerged(
  run: BaseActivityEvent[],
  anchors: Map<string, string>,
  meta: { isLast: boolean; eventNumbers: number[] },
): ReactNode {
  const members = run.filter(isLidoLendEvent) as LidoLendEvent[];
  const core = members.find((e) => anchors.get(e.id) === e.id);
  if (!core) {
    // A filter hid the core action: its steps draw as their own cards in one
    // row, the newest holding the spine's dot.
    return (
      <div className="flex flex-col gap-2">
        {members.map((e, i) => {
          const card = (
            <LidoLendEventCard
              event={e}
              eventNumber={meta.eventNumbers[i] || undefined}
              isLast={meta.isLast && i === members.length - 1}
            />
          );
          return (
            <div key={e.id} id={i === 0 ? undefined : `event-${e.id}`}>
              {i === 0 ? card : <SpineTipContext.Provider value={null}>{card}</SpineTipContext.Provider>}
            </div>
          );
        })}
      </div>
    );
  }
  const riders = members.filter((e) => e !== core).sort((a, b) => logIndex(a) - logIndex(b));
  const numbered = meta.eventNumbers.filter((n) => n > 0);
  let node: ReactNode = (
    <LidoLendEventCard
      key={core.id}
      event={core}
      riders={riders}
      eventNumber={numbered.length > 0 ? Math.min(...numbered) : undefined}
      eventNumberLast={numbered.length > 1 ? Math.max(...numbered) : undefined}
      isLast={meta.isLast}
    />
  );
  // The timeline anchors the row on its first member; the others get an
  // anchor here, so a `?at=` link to any of the logs lands on this card.
  for (const e of members.slice(1)) node = <div id={`event-${e.id}`}>{node}</div>;
  return <div data-anatomy="T14·lido-lend">{node}</div>;
}

/** The Lido Lend position page's run spec. Memoised on the page's events: the
 *  timeline keys its rows on this array's identity. */
export function useLidoLendTimelineRuns(events: readonly LidoLendEvent[]): TimelineRunSpec[] {
  return useMemo(() => {
    const anchors = lidoLendRiderAnchors(events);
    if (anchors.size === 0) return [];
    return [
      {
        asOneEvent: true,
        match: (e: BaseActivityEvent) => anchors.has(e.id),
        min: 2,
        sameRun: (prev: BaseActivityEvent, next: BaseActivityEvent) => anchors.get(prev.id) === anchors.get(next.id),
        render: (run, meta) => renderMerged(run, anchors, meta),
      },
    ];
  }, [events]);
}
