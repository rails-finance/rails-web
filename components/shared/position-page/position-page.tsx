"use client";

// The position page every protocol's position is drawn on (rails-ops
// architecture/position-page.md): the overview, the Events strip that docks
// under the header with the timeline's filters over it, and the timeline
// beside a tabbed pane, or over a sheet of the same tabs below 768px. This
// file owns their order, the docking, the selection, the tabs and the
// Display menu's place. A protocol hands it one `PositionParts`, built in its
// components/protocol/<family>/, and draws nothing around it.
//
// A part a protocol may lack is a `Feature`: the part, or the reason it has
// none. It is required, so a part added here stops every protocol's page
// compiling until it is answered. A tab with no part does not show. Nothing
// here asks which protocol it is drawing.

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  ChainTruthTimeline,
  lifeCountOf,
  type ChainTruthTimelineProps,
} from "@/components/shared/chain-truth-timeline";
import {
  EventPaneRoot,
  PaneSplit,
  PaneStrip,
  useEventPaneState,
  type PaneActivity,
} from "@/components/shared/event-pane";
import { FlowFocusContext, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import { FlowsLevelsAskContext, type FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import { LifetimeFlowsPanel, type LifetimeFlowsPanelProps } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber, type FlowSeriesSource } from "@/components/shared/lifetime-flows-scrubber";
import { PageCover, PageWaitStatus, usePageWait } from "@/components/shared/position-page/position-wait";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { WalletToolsInShare } from "@/components/shared/wallet-menu";
import { featureOn, isOff, type Feature } from "@/lib/shared/feature-off";
import { buildFlowModel, DAY_MS, type FlowTimeline } from "@/lib/shared/flows-timeline";
import type { LifeCount } from "@/lib/shared/life-count-store";
import type { FigurePart } from "@/lib/shared/figure-tabs";
import { PageWaitingContext } from "@/components/shared/position-page/page-shown";
import { FLOWS_PARTS } from "@/lib/shared/pane-tabs";

/** What the strip and the Chart tab draw. */
export interface PositionFlows
  extends Pick<
    LifetimeFlowsPanelProps,
    "read" | "building" | "explanation" | "standing" | "totals" | "learnMore" | "outcome" | "againstHolding"
  > {
  /** The flow history, or null while it is not in hand; its days alone
   *  (`daysOnly`) while the page reads the rest. */
  timeline: FlowTimeline | null;
  /** Starts the read behind the charts, where the page opens without it: once
   *  the page shows with its Chart tab open, or once that is opened. Safe to
   *  repeat. */
  ask?: () => void;
  /** Reads it again where it failed, on the reader's press alone: for a page
   *  that reads on opening, with no `ask`. */
  again?: () => void;
  /** What a failed read did not get, where it is not the history. */
  unread?: string;
  /** The same history over these events alone, by event id: the strip marks
   *  what the timeline's filters leave. Undefined where the page holds no
   *  event to tell by, and the strip keeps the life. Memoised by the page. */
  over: (events: ReadonlySet<string>) => FlowTimeline | null | undefined;
  /** The route a day's legs are read from, where the history holds sums. */
  series?: FlowSeriesSource;
  /** The liquidation prices, where the page reads them once asked. */
  levels?: FlowsLevelsAsk;
}

/** The timeline, less what this page decides. */
export type PositionTimeline = Omit<
  ChainTruthTimelineProps,
  "toolbarLeading" | "displayItems" | "still" | "landAt" | "footerWhileMore"
>;

export interface PositionParts {
  /** The row above the overview (`DetailTopRow`). */
  heading: ReactNode;
  /** Today's figures: the family's first view over `FirstViewSlots`, its map
   *  slot empty. */
  overview: ReactNode;
  /** A statement about the position or its market, under the overview; null
   *  where there is nothing to state. */
  notice: ReactNode;
  /** Undefined while the page has no event to replay. */
  flows: Feature<PositionFlows | undefined>;
  /** The Map tab: the position's map, lit where the selected events
   *  moved (`useEventPaneState`). Undefined while it is held back. */
  map: Feature<ReactNode | undefined>;
  /** The tab for something the whole market does, on the strip's axis
   *  (Liquity V2's redemptions). Undefined where this position has none. */
  activity: Feature<PaneActivity | undefined>;
  timeline: PositionTimeline;
  /** The parts Figures gives a tab each, with its breakdown always drawn; left
   *  out, the sheet is one scroll with a switch. A constant. */
  figureTabs?: readonly FigurePart[];
  /** The contexts the family's cards read, worn around the timeline; null
   *  where they read none. */
  around: ((timeline: ReactNode) => ReactNode) | null;
  /** The day and the events the strip, the charts and the cards share. */
  focus: FlowFocusValue | null;
  /** A picture of the page (the home page's example): nothing docks, scrolls
   *  or presses, and the newest row is the place. */
  still?: boolean;
}

export function PositionPage({
  heading,
  overview,
  notice,
  flows: flowsPart,
  map,
  activity,
  timeline,
  figureTabs,
  around,
  focus,
  still = false,
}: PositionParts) {
  const flows = featureOn(flowsPart);
  const { isFiltered, displayedEvents, gapped } = timeline.tl;
  const over = flows?.timeline?.daysOnly ? undefined : flows?.over;
  const drawn = flows?.timeline != null;
  const marks = useMemo(() => {
    // A list with gaps holds some of the matches: the scrubber keeps the life.
    if (!isFiltered || gapped || !drawn || !over) return null;
    const left = over(new Set(displayedEvents.map((e) => e.id)));
    if (left === undefined) return null;
    const m = left && left.days.length > 0 ? buildFlowModel(left) : null;
    return m ? m.ticks.map((t) => ({ ...t, day: t.day + m.start / DAY_MS })) : [];
  }, [isFiltered, gapped, drawn, over, displayedEvents]);

  const list = <ChainTruthTimeline {...timeline} still={still} />;
  // A position with no event has nothing to filter, scrub or select: the page
  // says why in the timeline's place, with no strip and no pane. A picked month
  // counts its own events, and its controls undo the pick.
  const empty = timeline.tl.totalCount === 0 && timeline.segments?.month == null;
  return (
    <FlowFocusContext.Provider value={focus}>
      <EventPaneRoot still={still}>
        {/* On a touch screen the heading's ⋯ carries the address's copy and save. */}
        <WalletToolsInShare.Provider value={true}>
          <PageBody heading={heading} still={still} bare={empty} count={lifeCountOf(timeline.tl)}>
            {overview}
            {notice}
            {empty ? (
              <div className="py-8 text-center text-sm text-rb-500" data-timeline-empty="">
                {timeline.emptyLabel ?? "No transaction history available."}
              </div>
            ) : (
              <>
                <PaneStrip>
                  {flows?.ask && <AskWhenShown ask={flows.ask} />}
                  {flows && (
                    <FlowsLevelsAskContext.Provider value={flows.levels ?? null}>
                      <LifetimeFlowsPanel
                        read={flows.read}
                        again={flows.ask ?? flows.again}
                        unread={flows.unread}
                        daysOnly={flows.timeline?.daysOnly != null}
                        building={flows.building}
                        explanation={flows.explanation}
                        standing={flows.standing}
                        totals={flows.totals}
                        learnMore={flows.learnMore}
                        outcome={flows.outcome}
                        againstHolding={flows.againstHolding}
                        scrubber={
                          flows.timeline ? (
                            <LifetimeFlowsScrubber timeline={flows.timeline} series={flows.series} marks={marks} />
                          ) : null
                        }
                      />
                    </FlowsLevelsAskContext.Provider>
                  )}
                </PaneStrip>
                <PaneSplit
                  flows={flows ? null : isOff(flowsPart) ? FLOWS_PARTS.none : FLOWS_PARTS.unread}
                  map={featureOn(map)}
                  activity={featureOn(activity)}
                  figureParts={figureTabs}
                >
                  {around ? around(list) : list}
                </PaneSplit>
              </>
            )}
          </PageBody>
          {!still && <ProvInspectorLayer />}
        </WalletToolsInShare.Provider>
      </EventPaneRoot>
    </FlowFocusContext.Provider>
  );
}

/** The heading over the rest of the page, which waits unseen behind its
 *  placeholder until it can be shown whole (position-wait.tsx). */
function PageBody({
  heading,
  still,
  bare,
  count,
  children,
}: {
  heading: ReactNode;
  still: boolean;
  bare: boolean;
  count: LifeCount | null;
  children: ReactNode;
}) {
  const page = useRef<HTMLDivElement>(null);
  const { waiting, has } = usePageWait(page, { still, bare });
  return (
    <>
      {!still && <PageWaitStatus waiting={waiting} count={count} />}
      <div
        ref={page}
        className="space-y-6 py-8"
        data-position-page=""
        data-anatomy="Z1"
        data-page-wait={waiting ? (has ? "run" : "html") : undefined}
        aria-busy={waiting || undefined}
      >
        {heading}
        {waiting && <PageCover has={has} count={count} />}
        <PageWaitingContext.Provider value={waiting}>{children}</PageWaitingContext.Provider>
      </div>
    </>
  );
}

/** Starts the charts' read after the page has shown, where they show. */
function AskWhenShown({ ask }: { ask: () => void }) {
  const waiting = useContext(PageWaitingContext);
  const seen = useEventPaneState((s) => (s.place === "side" || s.open) && (s.tab === "chart" || s.riskAsked));
  useEffect(() => {
    if (waiting || !seen) return;
    // After the frame that shows the page.
    const t = setTimeout(ask, 0);
    return () => clearTimeout(t);
  }, [waiting, seen, ask]);
  return null;
}

/** One event of the position at its address: its card, opened, under the
 *  position's heading. */
export function PositionEventPage({
  heading,
  timeline,
  around,
  focus,
}: Pick<PositionParts, "heading" | "timeline" | "around" | "focus">) {
  const card = <ChainTruthTimeline {...timeline} />;
  return (
    <FlowFocusContext.Provider value={focus}>
      <div className="space-y-6 py-8">
        {heading}
        {around ? around(card) : card}
        <ProvInspectorLayer />
      </div>
    </FlowFocusContext.Provider>
  );
}
