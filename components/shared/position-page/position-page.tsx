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

import { Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import {
  ChainTruthTimeline,
  lifeCountOf,
  type ChainTruthTimelineProps,
} from "@/components/shared/chain-truth-timeline";
import {
  EventPaneRoot,
  PaneSplit,
  PaneStrip,
  StandingSlot,
  useEventPane,
  useEventPaneState,
  type PaneActivity,
} from "@/components/shared/event-pane";
import { ReadAfterContext, type ReadAfter } from "@/components/shared/chart-after";
import { EmptyHistory } from "@/components/shared/index-notice";
import { FlowFocusContext, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import { FlowsLevelsAskContext, type FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import { PartFault, PartFaultLine, type PartFaultState } from "@/components/shared/part-fault";
import { faultParts, LifetimeFlowsPanel, type LifetimeFlowsPanelProps } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber, type FlowSeriesSource } from "@/components/shared/lifetime-flows-scrubber";
import { PageCover, PageWaitStatus, usePageWait } from "@/components/shared/position-page/position-wait";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { featureOn, isOff, type Feature } from "@/lib/shared/feature-off";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { LifeCount } from "@/lib/shared/life-count-store";
import type { FigurePart } from "@/lib/shared/figure-tabs";
import { usePageMark } from "@/lib/shared/page-marks";
import { PageWaitingContext } from "@/components/shared/position-page/page-shown";
import { FLOWS_PARTS } from "@/lib/shared/pane-tabs";

/** What the strip and the Chart tab draw. */
export interface PositionFlows
  extends Pick<
    LifetimeFlowsPanelProps,
    | "read"
    | "building"
    | "explanation"
    | "standing"
    | "totals"
    | "inText"
    | "liveOut"
    | "learnMore"
    | "outcome"
    | "againstHolding"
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
  /** A reload would not read it either. */
  noReload?: boolean;
  /** Why a history that was read is not drawn, as a sentence. */
  undrawn?: string;
  /** The same history over these events alone, by event id. This page does not
   *  read it: under a filter the strip takes its days from the list
   *  (lib/shared/match-days.ts). */
  over: (events: ReadonlySet<string>) => FlowTimeline | null | undefined;
  /** The route a day's legs are read from, where the history holds sums. */
  series?: FlowSeriesSource;
  /** The read behind an event's Figures, where the Chart tab is to state the
   *  position right after the selected one. */
  after?: ReadAfter;
  /** The liquidation prices, where the page reads them once asked. */
  levels?: FlowsLevelsAsk;
}

/** The timeline, less what this page decides. A family with a switch of its own
 *  passes `displayItems`: the shared ones, then its own. */
export type PositionTimeline = Omit<ChainTruthTimelineProps, "toolbarLeading" | "still" | "landAt" | "footerWhileMore">;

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
  /** With `timeline.retryHistory`, what the page says before Retry where the
   *  index answered and its history is still not in hand. */
  unread?: string;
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
  unread,
  figureTabs,
  around,
  focus,
  still = false,
}: PositionParts) {
  const flows = featureOn(flowsPart);
  const drawn = flows?.timeline ?? null;
  const waits = flows?.liveOut === true && drawn?.lastFrom === "estimated";
  // Today's balances are called estimated once the read has ended without them.
  const flowTimeline = useMemo(() => (drawn && waits ? { ...drawn, lastFrom: undefined } : drawn), [drawn, waits]);
  const mapNode = featureOn(map);
  const activityPart = featureOn(activity);

  const list = <ChainTruthTimeline {...timeline} still={still} />;
  // A position with no event has nothing to filter, scrub or select: the page
  // says why in the timeline's place, with no strip and no pane. A picked month
  // counts its own events, and its controls undo the pick.
  const empty = timeline.tl.totalCount === 0 && timeline.segments?.month == null;
  return (
    <FlowFocusContext.Provider value={focus}>
      <EventPaneRoot still={still}>
        <PageBody heading={heading} still={still} bare={empty} count={lifeCountOf(timeline.tl)}>
          <PartFault
            part="overview"
            on={[overview]}
            // The text under it is the flows', and stands without it.
            fallback={() => (
              <div>
                <PartFaultLine />
                <StandingSlot />
              </div>
            )}
          >
            {overview}
          </PartFault>
          <PartFault part="notice" on={[notice]}>
            {notice}
          </PartFault>
          {empty ? (
            <div className="py-8 text-center text-sm text-rb-500" data-timeline-empty="">
              <EmptyHistory retry={timeline.retryHistory} unread={unread} label={timeline.emptyLabel} />
            </div>
          ) : (
            <ReadAfterContext.Provider value={flows?.after ?? null}>
              <PaneStrip>
                {flows?.ask && <AskWhenShown ask={flows.ask} />}
                {flows && (
                  <PartFault part="flows" on={[flows]} fallback={(f) => <NoCharts fault={f} />}>
                    <FlowsLevelsAskContext.Provider value={flows.levels ?? null}>
                      <LifetimeFlowsPanel
                        read={flows.read}
                        again={flows.ask ?? flows.again}
                        unread={flows.unread}
                        noReload={flows.noReload}
                        undrawn={flows.undrawn}
                        daysOnly={flows.timeline?.daysOnly != null}
                        building={flows.building}
                        explanation={flows.explanation}
                        standing={flows.standing}
                        totals={flows.totals}
                        inText={flows.inText}
                        liveOut={flows.liveOut}
                        learnMore={flows.learnMore}
                        outcome={flows.outcome}
                        againstHolding={flows.againstHolding}
                        scrubber={
                          flowTimeline ? (
                            // A chart in another token is another chart: its days and stops are its own.
                            <LifetimeFlowsScrubber
                              key={flowTimeline.unit?.symbol ?? ""}
                              timeline={flowTimeline}
                              series={flows.series}
                            />
                          ) : null
                        }
                      />
                    </FlowsLevelsAskContext.Provider>
                  </PartFault>
                )}
              </PaneStrip>
              <PaneSplit
                flows={flows ? null : isOff(flowsPart) ? FLOWS_PARTS.none : FLOWS_PARTS.unread}
                map={
                  mapNode && (
                    <PanePart part="map" data={mapNode}>
                      {mapNode}
                    </PanePart>
                  )
                }
                activity={
                  activityPart?.head
                    ? {
                        ...activityPart,
                        head: (
                          <PanePart part="activity" data={activityPart.head}>
                            {activityPart.head}
                          </PanePart>
                        ),
                      }
                    : activityPart
                }
                figureParts={figureTabs}
              >
                {around ? around(list) : list}
              </PaneSplit>
            </ReadAfterContext.Provider>
          )}
        </PageBody>
        {!still && <ProvInspectorLayer />}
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
  usePageMark("pageWaits", waiting ? "" : null);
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
        <PageWaitingContext.Provider value={waiting}>
          {
            // Where a part throws on the server the browser draws the page, and its
            // boundary holds the fault there.
            <Suspense fallback={null}>{children}</Suspense>
          }
        </PageWaitingContext.Provider>
      </div>
    </>
  );
}

/** A part of the pane, drawn again over another event. */
function PanePart({ part, data, children }: { part: string; data: unknown; children: ReactNode }) {
  const card = useEventPaneState((s) => s.card);
  return (
    <PartFault part={part} on={[data, card]}>
      {children}
    </PartFault>
  );
}

/** The whole flows panel could not be drawn: the pane's tabs say so. */
function NoCharts({ fault }: { fault: PartFaultState }) {
  const pane = useEventPane();
  useLayoutEffect(() => pane?.set({ parts: faultParts(fault) }));
  return <PartFaultLine className="py-3" />;
}

/** Starts the charts' read after the page has shown, where they show. Over the
 *  timeline that is the scrubber's panel, or the event over the screen. */
function AskWhenShown({ ask }: { ask: () => void }) {
  const waiting = useContext(PageWaitingContext);
  const seen = useEventPaneState((s) => (s.place === "over" ? s.docked || s.open : s.tab === "chart") || s.riskAsked);
  useEffect(() => {
    if (waiting || !seen) return;
    // After the frame that shows the page.
    const t = setTimeout(ask, 0);
    return () => clearTimeout(t);
  }, [waiting, seen, ask]);
  return null;
}
