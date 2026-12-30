"use client";

// <LifetimeFlowsPanel> — the Lifetime flows panel on a position page that has a
// date scrubber (rails-ops reference/lifetime-flows-scrubber.md): the header
// that collapses the panel, the scrubber, and the Explanation. The face carries
// figures, bars, chart, controls and the axis caption ("USD at each day's
// close", beside the (i)); everything that explains or totals is in the
// Explanation (TO-DO-ui-jobs §251): the protocol's bullets, the Lifetime
// totals the scrubber reports with any outcome bullet, the Chart bullets and
// the Key. Until the scrubber's timeline lands the panel says it is reading,
// with the waiting cue over the skeleton (ui-jobs 333); where that read fails,
// that it was not read. A life the one-day rule gives nothing to draw
// (`flowsLife`) hides the panel; the scrubber stays mounted to say so.

import { useContext, useEffect, useId, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { FLOWS_PARTS, failedParts, withRetry, type PaneParts } from "@/lib/shared/pane-tabs";
import { FlowsChartsShownContext } from "@/components/shared/flows-charts-shown";
import { usePathname } from "next/navigation";
import {
  FlowsKey,
  FlowsKeyContext,
  FlowsLifeContext,
  type FlowsKeyItems,
} from "@/components/shared/lifetime-flows-scrubber";
import type { FlowsLife } from "@/lib/shared/flows-combined";
import { FlowsTotalsBullets, type FlowsTotalsData } from "@/components/shared/lifetime-flows-busy";
import { InSentence } from "@/components/shared/in-sentence";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import {
  flowsBuildingLine,
  flowsWaitingLine,
  type FlowsBuilding,
  type FlowsSkeletonShape,
  LifetimeFlowsSkeleton,
  LifetimeFlowsWaiting,
} from "@/components/shared/lifetime-flows-skeleton";
import { WaitLine } from "@/components/shared/ask-again";
import type { ReadWait } from "@/lib/shared/read-wait";
import { TryAgain } from "@/components/shared/try-again";
import { useLifeCount } from "@/lib/shared/life-count-store";
import { useSkeletonSizes } from "@/hooks/useSkeletonSizes";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import {
  FlowsCompactContext,
  FlowsKeyNodeContext,
  FlowsSectionsContext,
} from "@/components/shared/lifetime-flows-combined";
import { Plus, X } from "lucide-react";
import { readFlowsView, writeFlowsView } from "@/lib/shared/flows-view-store";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { useFlowFocusState, useFlowsWaiting } from "@/components/shared/flow-focus-context";
import {
  LearnMoreButton,
  LearnMoreModal,
  LearnMoreWords,
  type LearnMoreContent,
} from "@/components/shared/learn-more-modal";
import { lifetimeFlowsBarsContent } from "@/lib/shared/learn-more-content";
import { SectionSidebar } from "@/components/shared/section-sidebar";
import { CARD_PAD_X, CTRL_GHOST, CTRL_FILLED, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import { flowsCollapseKeyForPathname, isFlowsCollapsed } from "@/lib/shared/flows-collapse-store";
import { SectionCollapseScript, SectionCollapseToggle, useSectionCollapse } from "@/components/shared/section-collapse";
import { AgainstHoldingBullet, AgainstHoldingLine } from "@/components/shared/against-holding-line";
import type { AgainstHolding } from "@/lib/shared/against-holding";
import { featureOn, type Feature } from "@/lib/shared/feature-off";
import { createPortal } from "react-dom";
import { PART_FAULT, PartFault, PartFaultLine, type PartFaultState } from "@/components/shared/part-fault";
import { useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import type { FlowsRead } from "@/lib/shared/flows-read";

export type { FlowsRead };

/** A page that reads the position's Explanation when it is opened. */
export interface StandingAsk {
  /** "idle" until the reader opens it. */
  read: "idle" | "reading" | "failed" | "done";
  /** Starts the read: on the first opening, and on "Try again". */
  ask: () => void;
  /** Why it is "failed", where its answer is still to come. */
  wait?: ReadWait;
}

export interface LifetimeFlowsPanelProps {
  /** `<LifetimeFlowsScrubber>`, or null while its timeline is not in hand. */
  scrubber: ReactNode | null;
  /** The timeline read. Done or withheld with no scrubber: nothing to draw,
   *  and the panel renders nothing. */
  read: FlowsRead;
  /** Reads it again where it failed; the Chart tab offers it. */
  again?: () => void;
  /** Why it is "failed", where its answer is still to come. */
  wait?: ReadWait;
  /** What a failed read did not get, where it is not the history: "the
   *  collateral's prices were". */
  unread?: string;
  /** A reload would not read it either. */
  noReload?: boolean;
  /** The read is done and draws nothing: why, as a sentence. The Chart tab says
   *  it, and the Explanation stands. */
  undrawn?: string;
  /** The scrubber is drawn from the life's days while `read` is out
   *  (`FlowTimeline.daysOnly`): the charts say where it stands. */
  daysOnly?: boolean;
  /** The server is building the history in the background: the waiting cue
   *  says so, with the rows stored so far. */
  building?: FlowsBuilding | null;
  /** The Explanation's prose; the scrubber's Key follows it. */
  explanation?: ReactNode;
  /** Beside a pane, where the Explanation is read when it is opened: its button
   *  stands from the start, and `explanation`, `outcome` and the totals are
   *  drawn once the read is done. Unset, they are drawn from the history in
   *  hand. */
  standing?: StandingAsk;
  /** The Lifetime totals, where the server adds them up; else the scrubber's. */
  totals?: FlowsTotalsData | null;
  /** The Explanation is text under the summary that states the flows ("all": and
   *  the events they leave out): short, it stands with no "More"; the totals add
   *  only what nothing else on the page states; and the "?" is the words "Learn
   *  more" beside the copy button. Unset, a family not moved yet (ui-jobs 1245). */
  inText?: "flows" | "all";
  /** With `inText`: the live read the text closes on is still out. */
  liveOut?: boolean;
  /** The "?" FAQ at the foot of the Explanation. */
  learnMore?: LearnMoreContent | null;
  /** Section heading. */
  title?: string;
  /** The collapse store's id; the route's explorer by default, null for none
   *  (lib/shared/flows-collapse-store.ts). */
  collapseKey?: string | null;
  /** Bullets (`<li>`) the Explanation's Totals carry after the throughput: a
   *  Liquity Trove's redemption outcome, a Polaris CDP's PSM outcome. The
   *  panel's face keeps figures, bars, chart, controls and the axis caption
   *  (rails-ops TO-DO-ui-jobs §251). */
  outcome?: ReactNode;
  /** The skeleton's shape where the page knows it before the history lands:
   *  one side for a savings position, a switch row over the bars. Two sides
   *  by default. */
  skeleton?: FlowsSkeletonShape;
  /** The position against keeping its tokens, at today's prices
   *  (lib/shared/against-holding.ts): a line under the body and a bullet
   *  of the Lifetime totals (S86). `undefined` while it cannot be stated,
   *  `{ off }` where the family states none yet, `{ none }` where the
   *  surface has none by design (row 3.80): neither draws. */
  againstHolding: Feature<AgainstHolding | undefined>;
}

/** What the opened Explanation says until its read is in. */
export function StandingWait({ read, ask, wait }: StandingAsk) {
  return (
    <div className="text-rb-500" data-standing-read={read}>
      {read === "failed" && wait ? (
        <WaitLine wait={wait} ask={ask}>
          The position’s summary is not read yet.
        </WaitLine>
      ) : read === "failed" ? (
        <TryAgain ask={ask}>The position’s summary did not load.</TryAgain>
      ) : (
        <span role="status">Reading the position’s summary…</span>
      )}
    </div>
  );
}

const FLOWS_ANATOMY = { explanation: "F8", learnMore: "F9" };

/** What the pane's Chart tab has, by the life and by the read. */
const LIFE_PARTS: Record<FlowsLife, PaneParts> = {
  full: { chart: "drawn", flows: "drawn" },
  price: { chart: "drawn", flows: { why: "Every event is on one day, so no flows are drawn." } },
  none: {
    chart: "none",
    flows: { why: "Every event is on one day, so no flows are drawn." },
  },
};
const READ_PARTS: Record<FlowsRead, PaneParts> = {
  reading: FLOWS_PARTS.reading,
  failed: FLOWS_PARTS.failed,
  withheld: {
    chart: { why: "No chart is drawn, because part of the history is not loaded." },
    flows: { why: "No flows are drawn, because part of the history is not loaded." },
  },
  done: FLOWS_PARTS.none,
};

/** The days are drawn; the charts are the read's. */
const DAYS_PARTS = Object.fromEntries(
  Object.entries(READ_PARTS).map(([read, parts]) => [read, { ...parts, flows: "drawn" }]),
) as Record<FlowsRead, PaneParts>;

/** The charts could not be drawn: the pane says it under each tab they fill. */
export const faultParts = ({ again }: PartFaultState): PaneParts => ({
  chart: { why: PART_FAULT, again },
  flows: { why: PART_FAULT },
});

const BARS_HELP = lifetimeFlowsBarsContent();

/** The bars' how-to-read at the header's right end, for a panel whose body
 *  draws no section of its own to carry it (a position with no series). */
function HeaderHelp({ flowsKey }: { flowsKey: FlowsKeyItems | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <LearnMoreButton onClick={() => setOpen(true)} ariaLabel="How to read the bars" />
      {open && (
        <LearnMoreModal
          content={BARS_HELP}
          onClose={() => setOpen(false)}
          anatomy="F16"
          extra={flowsKey ? <FlowsKey {...flowsKey} /> : undefined}
        />
      )}
    </>
  );
}

/** The panel's view, for the shared panel and the one Aave V4 draws around the
 *  same scrubber. Collapsed by default to the events row; the viewer's choice
 *  is kept (flows-view-store). The cursor and any cut it made survive the
 *  toggle. `toggle` draws the button beside the events heading, with the label
 *  it is given. */
export function useFlowsView(bodyId: string): { compact: boolean; toggle: (label: ReactNode) => ReactNode } {
  const [compact, setCompact] = useState(true);
  // Read before paint, so a reader who keeps the charts shown never sees the
  // compact skeleton's frame (ui-jobs 591).
  useLayoutEffect(() => setCompact(readFlowsView() === "compact"), []);
  const flip = () => {
    const next = !compact;
    setCompact(next);
    writeFlowsView(next ? "compact" : "full");
  };
  const toggle = (label: ReactNode) => (
    <button
      type="button"
      onClick={flip}
      aria-expanded={!compact}
      aria-controls={bodyId}
      className={`${CTRL_GHOST} ${CTRL_FILLED} h-8 shrink-0 gap-1.5 rounded-lg px-2.5 text-xs font-medium pointer-coarse:h-11`}
      data-flows-view-toggle={compact ? "compact" : "full"}
      data-anatomy="F21"
    >
      {compact ? <Plus size={14} aria-hidden /> : <X size={14} aria-hidden />}
      {label}
    </button>
  );
  return { compact, toggle };
}

export function LifetimeFlowsPanel({
  scrubber,
  read,
  again,
  wait,
  unread: unreadWhat,
  noReload = false,
  undrawn,
  daysOnly = false,
  building,
  explanation,
  standing: standingAsk,
  totals: totalsGiven,
  inText,
  liveOut = false,
  learnMore,
  title = "Lifetime flows",
  collapseKey: collapseKeyProp,
  outcome,
  skeleton,
  againstHolding: againstHoldingFeature,
}: LifetimeFlowsPanelProps) {
  const againstHolding = featureOn(againstHoldingFeature);
  const pathname = usePathname();
  const collapseKey = collapseKeyProp !== undefined ? collapseKeyProp : flowsCollapseKeyForPathname(pathname);
  // The scrubber's Key, drawn inside the Explanation.
  const [flowsKey, setFlowsKey] = useState<FlowsKeyItems | null>(null);
  // What the life draws under the one-day rule, as the scrubber reports it.
  const [life, setLife] = useState<FlowsLife>("full");
  const [fault, setFault] = useState<PartFaultState | null>(null);
  const card = useEventPaneState((s) => s.card);
  // Whether the body draws its sections, each with its "?".
  const [sections, setSections] = useState(false);
  // Collapsed, per protocol (components/shared/section-collapse.tsx).
  const { collapsed, set: setCollapsed, sectionAttrs } = useSectionCollapse(collapseKey);
  // collapseKey anchors the id so it matches between server and browser.
  const reactId = useId();
  const bodyId = collapseKey ? `flows-body-${collapseKey}` : reactId;
  const registry = useReceiptRegistry();
  // A card's "View on chart" opens a panel closed at its heading;
  // opening an event does not.
  const move = useFlowFocusState((s) => (s.move && !s.move.quiet ? s.move.n : 0));
  useEffect(() => {
    if (move === 0 || !collapseKey || !isFlowsCollapsed(collapseKey)) return;
    setCollapsed(false);
    // The move alone reopens: setCollapsed is a new function each render.
  }, [move, collapseKey]);
  // The (i) open, or the history still loading: the height is not the one a
  // return visit should reserve (TO-DO-ui-jobs §266).
  const [infoOpen, setInfoOpen] = useState(false);
  const { remembered } = useSkeletonSizes();
  // The timeline's event count, for the waiting cue's scale line.
  const lifeCount = useLifeCount(pathname);
  const { compact, toggle: viewButton } = useFlowsView(bodyId);
  // Beside a pane the panel is the strip alone, with no header or ground: its
  // Explanation stands under the overview's summary (first-view.tsx), and how
  // the chart is drawn in the charts' "?".
  const pane = useEventPane();
  const beside = useEventPaneState((s) => s.place === "side") && pane != null;
  const standing = useEventPaneState((s) => s.slots.standing);
  // The end of the overview's summary, where the Explanation's "More" stands.
  const moreAt = useEventPaneState((s) => s.slots.more);
  const learnSlot = useEventPaneState((s) => s.slots.learn);
  const learnAt = inText ? learnSlot : null;
  const unreadParts = useMemo(() => (unreadWhat ? failedParts(unreadWhat, noReload) : null), [unreadWhat, noReload]);
  const undrawnParts = useMemo<PaneParts | null>(
    () => (undrawn ? { chart: { why: undrawn }, flows: { why: undrawn } } : null),
    [undrawn],
  );
  const unreadLine = unreadWhat
    ? `${unreadWhat.charAt(0).toUpperCase()}${unreadWhat.slice(1)} not read.`
    : "The flow history was not read.";
  const reload = noReload ? "" : " Reload to try again.";
  const stands =
    scrubber == null
      ? (read === "failed" && unreadParts) || (read === "done" && undrawnParts) || READ_PARTS[read]
      : daysOnly
        ? DAYS_PARTS[read]
        : LIFE_PARTS[life];
  const retry = read === "failed" ? again : undefined;
  const parts = useMemo<PaneParts>(
    () => (fault ? faultParts(fault) : retry ? withRetry(stands, retry, unreadWhat, wait) : stands),
    [fault, stands, retry, unreadWhat, wait],
  );
  useLayoutEffect(() => {
    pane?.set({ parts });
  }, [pane, parts]);
  const reportChartsShown = useContext(FlowsChartsShownContext);
  useEffect(() => reportChartsShown?.(!compact), [reportChartsShown, compact]);
  // The line against holding goes with the figures; the Explanation's bullet
  // stands in both views.
  const figuresHidden = compact && sections && life === "full";
  // The timeline holds back its Date pill while this reads (ui-jobs 764).
  useFlowsWaiting((scrubber == null || daysOnly) && read === "reading");
  // The pane alone has a place for why nothing is drawn.
  if (scrubber == null && ((read === "done" && !(undrawn && pane)) || read === "withheld")) return null;
  const loading = scrubber == null && read !== "failed";
  const none = scrubber != null && life === "none";
  const chartWords = scrubber != null &&
    flowsKey &&
    (flowsKey.basis || flowsKey.priceBasis || (flowsKey.chart && flowsKey.chart.length > 0)) && (
      <ExplainGroup title="Chart" data-flow-chart-words="">
        {flowsKey.basis && <ExplainBullet data-flow-basis="">{flowsKey.basis}</ExplainBullet>}
        {flowsKey.priceBasis && <ExplainBullet data-flow-price-basis="">{flowsKey.priceBasis}</ExplainBullet>}
        {flowsKey.chart?.map((t) => (
          <ExplainBullet key={t}>{t}</ExplainBullet>
        ))}
      </ExplainGroup>
    );
  const totals = totalsGiven ?? flowsKey?.totals;
  const unread = pane && standingAsk && standingAsk.read !== "done" ? standingAsk : null;
  // Words of the text still to come, or not read.
  const flowsOut = (scrubber == null || daysOnly) && (read === "reading" || read === "failed") ? read : undefined;
  const textOut = flowsOut ?? (inText && liveOut ? "reading" : undefined);
  const charts = scrubber != null && (
    <PartFault
      part="charts"
      on={[scrubber, card]}
      retry
      onFault={setFault}
      // The Chart tab beside the strip has the button.
      fallback={(f) => <PartFaultLine again={beside ? undefined : f.again} className="py-3" />}
    >
      {scrubber}
    </PartFault>
  );
  const infoTabs = (
    <PartFault part="text under the overview" on={[explanation, standingAsk, outcome]}>
      <ProvenanceInfoTabs
        className={moreAt ? undefined : inText ? "mt-3 leading-relaxed text-ink-body" : "mt-3"}
        explanation={
          unread ? (
            <StandingWait {...unread} />
          ) : explanation == null && !outcome && !totals && (pane || !chartWords) ? undefined : (
            <InSentence>
              {explanation}
              {inText ? (
                <ul className="mt-2 space-y-2 empty:hidden" data-flow-totals="">
                  {totals && <FlowsTotalsBullets t={totals} said={inText} />}
                  {outcome}
                  {scrubber != null && <AgainstHoldingBullet result={againstHolding} />}
                </ul>
              ) : (
                (totals || outcome || (scrubber != null && againstHolding)) && (
                  <ExplainGroup title="Lifetime totals" data-flow-totals="">
                    {totals && <FlowsTotalsBullets t={totals} />}
                    {outcome}
                    {scrubber != null && <AgainstHoldingBullet result={againstHolding} />}
                  </ExplainGroup>
                )
              )}
              {!pane && chartWords}
            </InSentence>
          )
        }
        learnMore={learnAt ? undefined : learnMore}
        standsShort={inText != null && !standingAsk && (textOut === "reading" ? "wait" : true)}
        anatomy={FLOWS_ANATOMY}
        label={pane ? "about this position" : `${title} explanation`}
        moreAt={moreAt}
        onExplanationToggle={(open) => {
          setInfoOpen(open);
          if (open && unread?.read === "idle") unread.ask();
        }}
      />
    </PartFault>
  );
  const keyNode = flowsKey && (
    <>
      <FlowsKey {...flowsKey} />
      {pane && chartWords}
    </>
  );
  const drawn = (
    <FlowsLifeContext.Provider value={setLife}>
      <FlowsKeyContext.Provider value={setFlowsKey}>
        <FlowsKeyNodeContext.Provider value={keyNode}>
          <FlowsSectionsContext.Provider value={setSections}>
            <FlowsCompactContext.Provider value={{ compact, toggle: viewButton }}>
              {charts}
            </FlowsCompactContext.Provider>
          </FlowsSectionsContext.Provider>
        </FlowsKeyNodeContext.Provider>
      </FlowsKeyContext.Provider>
    </FlowsLifeContext.Provider>
  );
  if (pane)
    return (
      <ProvReceiptsScope registry={registry}>
        <section
          data-prov-scope="flows"
          data-lifetime-flows-panel=""
          data-flows-life={scrubber != null ? life : undefined}
          hidden={none || undefined}
          aria-label={title}
        >
          {scrubber != null && drawn}
          {(scrubber == null || daysOnly) && (
            <p className="sr-only" role="status" data-flows-read={read}>
              {read === "failed"
                ? `${unreadLine}${again ? "" : reload}`
                : undrawn
                  ? undrawn
                  : building
                    ? flowsBuildingLine(building)
                    : flowsWaitingLine(lifeCount)}
            </p>
          )}
        </section>
        {standing &&
          createPortal(
            <div
              data-prov-scope="flows"
              // The copy button reads it: words under More still to come, or not read (copy-prose.tsx).
              data-flows-out={standingAsk ? undefined : textOut}
            >
              {infoTabs}
            </div>,
            standing,
          )}
        {learnAt &&
          learnMore &&
          createPortal(
            <PartFault part="Learn more" on={[learnMore]}>
              <LearnMoreWords content={learnMore} anatomy={FLOWS_ANATOMY.learnMore} />
            </PartFault>,
            learnAt,
          )}
      </ProvReceiptsScope>
    );

  return (
    // Its own receipts scope: every traced figure in the panel registers here.
    <ProvReceiptsScope registry={registry}>
      {/* The card's sidebar carried on (P2.1, TO-DO-position-card 427). */}
      <SectionSidebar section="flows" hidden={none || undefined}>
        <section
          data-prov-scope="flows"
          data-skel-section="detail-economics"
          {...(loading || infoOpen ? { "data-skel-pause": "" } : {})}
          data-lifetime-flows-panel=""
          data-flows-life={scrubber != null ? life : undefined}
          hidden={none || undefined}
          data-anatomy="P2"
          {...sectionAttrs}
          suppressHydrationWarning
          className={`rounded-2xl bg-raised ${CARD_PAD_X} py-4`}
          // The remembered height is another position's on this route shape:
          // where the page states the sides, the skeleton's measured shape holds.
          style={
            loading && skeleton?.sides == null && remembered["detail-economics"]
              ? { minHeight: remembered["detail-economics"] }
              : undefined
          }
        >
          <SectionCollapseScript collapseKey={collapseKey} />
          {/* The chevron follows the heading. The button is the disclosure row,
              so its words and chevron turn on the same hover, at the same
              150ms ease, and it lights no ground (ui-jobs 730, Miles). */}
          <div
            className="pointer-events-none relative z-10 flex min-h-[28px] items-center justify-between gap-2"
            data-anatomy="F1"
          >
            {collapseKey ? (
              <SectionCollapseToggle
                title={title}
                collapsed={collapsed}
                bodyId={bodyId}
                onToggle={() => setCollapsed(!collapsed)}
              />
            ) : (
              <span className={`${SECTION_HEADING} pointer-events-auto min-w-0 text-rb-500`}>{title}</span>
            )}
            {!sections && scrubber != null && (
              <div className="pointer-events-auto shrink-0 text-rb-500" data-flows-menu-slot="">
                <HeaderHelp flowsKey={flowsKey} />
              </div>
            )}
          </div>
          <div id={bodyId} {...(collapseKey ? { "data-flows-body": "" } : {})}>
            {scrubber != null ? (
              <FlowsLifeContext.Provider value={setLife}>
                <FlowsKeyContext.Provider value={setFlowsKey}>
                  <FlowsKeyNodeContext.Provider value={flowsKey ? <FlowsKey {...flowsKey} /> : null}>
                    <FlowsSectionsContext.Provider value={setSections}>
                      <FlowsCompactContext.Provider value={{ compact, toggle: viewButton }}>
                        <div className="mt-2">{charts}</div>
                      </FlowsCompactContext.Provider>
                    </FlowsSectionsContext.Provider>
                  </FlowsKeyNodeContext.Provider>
                </FlowsKeyContext.Provider>
              </FlowsLifeContext.Provider>
            ) : read === "failed" ? (
              <p
                className="mt-2 flex h-24 items-center justify-center rounded-md bg-sunken px-3 text-center text-xs text-rb-500"
                data-flows-read={read}
              >
                {`${unreadLine}${reload}`}
              </p>
            ) : (
              <div className="relative" data-flows-read={read}>
                <p className="sr-only" role="status">
                  {building ? flowsBuildingLine(building) : flowsWaitingLine(lifeCount)}
                </p>
                <LifetimeFlowsSkeleton compact={compact} {...skeleton} />
                <LifetimeFlowsWaiting count={lifeCount} line={building ? flowsBuildingLine(building) : undefined} />
              </div>
            )}
            {scrubber != null && !figuresHidden && <AgainstHoldingLine result={againstHolding} className="mt-3" />}
            {pane ? null : infoTabs}
          </div>
        </section>
      </SectionSidebar>
    </ProvReceiptsScope>
  );
}
