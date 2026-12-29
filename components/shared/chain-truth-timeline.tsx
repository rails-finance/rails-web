"use client";

// Shared timeline body for the chain-state-tier detail pages (Morpho, MakerDAO,
// Spark, Aave V3, Compound, …). Every one of those pages wired the SAME scaffold
// by hand: the SingleWalletProvider + TimelineDisplayProvider wrappers, the
// TimelineToolbar, the displayedEvents map with the per-day date-prefix
// (EventDateContext), and the filtered / empty states. That block is identical
// modulo the per-protocol card renderer — so it lives here, once, and each page
// passes only `tl` (its useTimelineEvents result) and a `renderCard` closure.
//
// renderCard receives the event plus its spine meta (1-based number, first/last
// flags). The page's closure narrows the event to its protocol type and returns
// the protocol's own event card; returning null for a non-matching event is fine.
//
// WINDOWING. Whale wallets reach tens of thousands of events (a SparkLend wallet
// hit 23.7k), and painting that many cards locks the page. The full set still
// feeds the aggregates (heatmap density, filter type-counts, chronological
// numbering) and the chain-state math (position card + economics tower come from
// the server summary, not these events), so windowing is a pure *render* cap: we
// paint a prefix of the displayed rows and grow it a CHUNK at a time as a
// bottom sentinel scrolls into view (with an explicit "Show more" fallback). The
// slice is a prefix, so each card keeps its true full-list index — `isLast`
// (spine terminus) only fires once the window covers everything, so the spine
// connector continues correctly while more remain below. Any filter/sort/date
// change swaps the `displayedEvents` reference and resets the window to the top.
//
// RUN-COLLAPSE. Consecutive passive events (redemption touches — a heavily
// redeemed Liquity V1 Trove collects them back to back) collapse into one
// expandable run row, the same client-side de-noising the V2 trove page
// hand-wires (its RedemptionRunCard / delegate-adjust runs). A page opts in via
// `runs`: a predicate + minimum length + a renderer for the collapsed row. The
// member cards are pre-rendered (renderCard, date-prefixed) and handed to the
// renderer as `children` so the row can expand in place. Runs are computed on
// the DISPLAYED list, so type/date filters and sort direction reshape them
// naturally; a run counts as ONE windowed row.
//
// A run's own `render` can nest further groupings INSIDE itself (by kind, by
// counterparty — see Moonwell's timeline-runs.tsx) using the same
// TimelineRunCard shell at each level; that stays entirely inside one spec's
// render function, so the row this file computes is always exactly what its
// `min` consecutive members were — never events pulled in from elsewhere in
// the list. An earlier version of this file had a second `clusters` pass that
// grouped matching events by key regardless of position (a wallet spraying
// the same mToken to dozens of addresses, interleaved with everything else it
// did); that traded away chronological honesty — a "Sent ×1,000" row could
// span the same stretch of time as a "Repaid ×500" row sitting elsewhere on
// the page, with no way for the reader to see the overlap. Retired in favor
// of nesting inside the run instead: the outer row's date range is then
// always the true span of everything nested under it.
//
// SERVED FOLDERS. Decision 0019's evening amendment moved grouping into the
// index for the families whose rows carry their own running state — SparkLend
// and Aave V3 today. Those pages hand `tl.displayedRows` (folders and
// ungrouped events already interleaved) and a `folderRegister`, and the run
// memo below is skipped entirely: there is nothing to detect, the answer
// arrived grouped. Every other family is unchanged and still passes `runs`.
// The two paths draw the SAME card, and both stay until the last family is
// across.
//
// Opening a served folder is a fetch (`FolderMembersProvider`), because a
// folder carries its members' aggregate and never its members. That read may
// be genuinely slow and is designed for rather than against: the header has
// already answered the question, so an open is an audit.
//
// THE FOLDERS ARE NOT A READER'S CHOICE (rails-ops decision 0021, and
// TO-DO-position-card 326 for the client-grouped pages): like events always
// collapse. A folder opens when the reader opens it, when a date filter leaves
// it standing, or when a permalink lands in it.

import { SectionSidebar } from "@/components/shared/section-sidebar";
import { LedgerAssetFilterContext } from "@/components/shared/event-ledger";
import { UnreadTokensProvider } from "@/components/shared/unread-tokens-context";
import {
  useFlowFocus,
  useFlowFocusState,
  useFlowsStore,
  useFlowsStoreState,
  useFollowPreference,
  useRewindParam,
} from "@/components/shared/flow-focus-context";
import { FlowDayMark, utcDay } from "@/components/shared/flow-day-mark";
import { useEventPane, useEventPaneState, type PanePlace } from "@/components/shared/event-pane";
import { usePaneScroll, useRowsAhead } from "@/components/shared/pane-scroll";
import { usePaneEmpty, usePaneSelect } from "@/components/shared/pane-select";
import { TodayRow } from "@/components/shared/today-row";
import { listFault, PartFault } from "@/components/shared/part-fault";
import { FaultRow } from "@/components/shared/fault-row";
import { ListPlaceLine } from "@/components/shared/pane-place-line";
import { TimelineGapRow } from "@/components/shared/timeline-gap-row";
import { readRoundLanding, useFilterRead, type PlacedLanding, type PlacedTimeline } from "@/hooks/usePlacedTimeline";
import type { PlaceGap } from "@/lib/shared/timeline-place";
import { NearRows, PRINTED, type NearRow, type NearRowsHandle } from "@/components/shared/near-rows";
import { rewindEvents, rewindRows, timelineCut } from "@/lib/shared/flow-focus";
import {
  DATES_WAIT_MS,
  resetMonthOnTie,
  tieDropped,
  timelineDates,
  type TimelineDates,
} from "@/lib/shared/timeline-dates";
import { useHydrated } from "@/hooks/useHydrated";
import { flowMoment } from "@/lib/shared/flow-moment";
import { FlowMomentCard, type MomentNeighbour } from "@/components/shared/flow-moment-card";
import { Link2, List, Lock, X } from "lucide-react";
import { previousEventOf } from "@/lib/shared/event-order";
import {
  BlockTransactionsContext,
  blockTransactionsOf,
  PreviousEventContext,
} from "@/components/shared/chain-truth-event";
import { CARD_INSET_START, FOOT_LINK } from "@/lib/shared/ui-grammar";
import { unreadTokensIn } from "@/lib/shared/decimals-unread";
import {
  type ComponentProps,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useParams, usePathname } from "next/navigation";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { SingleWalletProvider, useTimelineScale } from "@/components/shared/activity-timeline";
import { TimelineDisplayProvider, useTimelineDisplay } from "@/components/shared/timeline-display-context";
import { TimelineBoundaryCard, TimelineBoundaryRow } from "@/components/shared/timeline-boundary-card";
import { SpineTipContext, type SpineTip } from "@/components/shared/spine-column";
import { wholeHistoryExportable } from "@/lib/shared/timeline-row-ceiling";
import { lifetimeFiguresKnown } from "@/lib/shared/timeline-opening-balance";
import { boundaryFromWindow, type TimelineBoundary } from "@/lib/shared/timeline-boundary";
import { boundaryStateFromOldestRow } from "@/lib/shared/timeline-boundary-state";
import {
  TimelineToolbar,
  CHAIN_TRUTH_DISPLAY_ITEMS,
  MARKET_NOTE_ITEMS,
  eventCountState,
  type TimelineDisplayItem,
} from "@/components/shared/timeline-toolbar";
import { usePublishLifeCount, type LifeCount } from "@/lib/shared/life-count-store";
import { NoteGap, noteRowHeight, SPINE_X, type GapItem } from "@/components/shared/note-gap";
import { INPLACE_TEXT } from "@/lib/shared/ui-grammar";
import { SpineBreakRow } from "@/components/shared/spine-break";
import { protocolChangeNotes, statingNote, type ProtocolChangeNote } from "@/lib/shared/protocol-change-note";
import { lifeChanges } from "@/lib/shared/flows-combined";
import { SpineLine } from "@/components/shared/spine-line";
import { SkeletonBlock } from "@/components/shared/skeleton-card";
import {
  anchorMarketNotes,
  liveNoteGroup,
  liveNoteStated,
  mergePsmGaps,
  type MarketNote,
} from "@/lib/shared/market-note";
import { noteDayStamp } from "@/components/shared/market-note-row";
import { TIMELINE_PAGE_ROWS } from "@/lib/shared/timeline-opening-balance";
import { folderTerminus } from "@/lib/shared/run-folders";
import { lastOf } from "@/lib/shared/after-event";
import { ChartAfterEvent, type AfterTarget } from "@/components/shared/chart-after";
import { GROUP_MIN_TRANSACTIONS, settleRunRows } from "@/lib/shared/timeline-chunks";
import { GROUP_LIST_EVENT, isStepsPress, useGroupLate } from "@/components/shared/group-list";
import { folderEnds, GROUP_SHEET_MOST } from "@/lib/shared/group-ends";
import { MemberRevealContext, MemberRow, WholeRunContext } from "@/components/shared/group-frame";
import type { DisplayedTimelineRow, TimelineAxesView, TimelineEventsState } from "@/hooks/useTimelineEvents";
import { FolderMembersProvider, useFolderMembers, type FolderMembersReader } from "@/lib/shared/folder-members";
import { filteredEventCount } from "@/lib/shared/timeline-folder-filter";
import { allDaysWords, matchDays, sameDays, wholeGroup } from "@/lib/shared/match-days";
import { FilterPillChip, PILL_NEUTRAL, PILL_SET_TONE } from "@/components/shared/filter-bar/filter-pill";
import {
  folderAggregates,
  type FolderResponseId,
  type ServedFolder,
  type ServedFolderRegister,
  folderNamed,
  readOnPress,
} from "@/lib/shared/timeline-folder";
import { TimelineRunCard } from "@/components/shared/timeline-run-card";
import { EventDateContext, EventDayMarkContext } from "@/components/shared/event-time";
import { EventCaptionContext, SpineViewProvider } from "@/components/shared/mobile-spine";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { EventShareProvider } from "@/components/shared/event-share-context";
import { eventPageHref, positionPathOf, subjectQueryOf } from "@/lib/shared/event-page-href";
import { EventPageContext, EventPageTitle } from "@/components/shared/event-page-aside";
import type { EventPageContract, EventPageSlot } from "@/lib/shared/explorer-adapter";
import { setCardOpen } from "@/lib/shared/card-open-store";
import { EmptyHistory, IndexNotice } from "@/components/shared/index-notice";
import {
  TimelineSearchedNotice,
  timelineSearched,
  TimelineTooLong,
} from "@/components/shared/timeline-searched-notice";
import { cutFootWords, cutUnloadedWords, type TimelineLoadOlder } from "@/lib/shared/timeline-size";
import { featureOn, type Feature } from "@/lib/shared/feature-off";
import { useChainId } from "@/lib/shared/chain-context";
import { chainMeta, explorerUrl, type ChainId } from "@/lib/shared/chains";
import { formatDate } from "@/lib/date";
import { useLandingEvent } from "@/hooks/useOnEventPage";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { eventIdIn } from "@/lib/shared/event-landing";
import { cancelTimer, restartTimer, type TimerClock } from "@/lib/shared/restart-timer";
import {
  eventsWithin,
  monthEndTs,
  monthIdxOf,
  monthLabel,
  monthStartTs,
  newestLifeDayBefore,
} from "@/lib/shared/timeline-segments";
import { TIMELINE_ROW_GAP, TIMELINE_ROW_GAP_CLASS } from "@/lib/shared/spine-metrics";
import { TryAgain } from "@/components/shared/try-again";
import { AskAgain, WaitLine, WaitWords } from "@/components/shared/ask-again";
import { stillOut } from "@/lib/shared/waited-read";
import { notYet, rowWaitWords, waitHook, type ReadWait } from "@/lib/shared/read-wait";

// The small-print register a pinned/not-found notice draws in — the same
// `text-[11px]` scale `TimelineCoverageFooter`'s NOTE uses, so a reader who has
// already seen that register elsewhere on a windowed page recognises this as
// the same kind of disclosure rather than a new one.
const NOTICE_TEXT = "text-[11px] leading-relaxed text-rb-500";

/** A hex-64 transaction hash inside an event id — Maple's bare-hash ids and a
 *  malformed/fabricated id won't match, and the not-found notice's explorer
 *  link is omitted then rather than pointed at nothing. */
const TX_HASH_IN_ID = /0x[0-9a-f]{64}/i;

/** Click the card's own header toggle if its detail panel isn't already
 *  open — the DOM fallback for opening a card whose `persistKey` prefix this
 *  page didn't hand `ChainTruthTimeline` (see `persistKeyPrefix` below), and
 *  the only mechanism available for a `?at=` landing at all: that card is
 *  already mounted by the time the landing runs, so writing `card-open-store`
 *  after the fact can't retroactively flip a mount effect that already ran.
 *  `[data-anatomy="T2"]` is the detail panel (`EventCard`), mounted exactly
 *  while it is open, in the row from 640px and in the event drawer below. */
function clickToOpenIfClosed(id: string): void {
  if (typeof document === "undefined") return;
  const wrapper = document.getElementById(`event-${id}`);
  if (!wrapper || wrapper.querySelector('[data-anatomy="T2"]')) return;
  // The row's controls: the phone segment's button, then the header. Either
  // opens the card at the viewport's width. On a phone the open card's panel
  // is in the event drawer, outside the row: the control says it is open.
  const toggle = wrapper.querySelector('[data-spine-toggle], [role="button"]');
  if (toggle instanceof HTMLElement && toggle.getAttribute("aria-expanded") !== "true") toggle.click();
}

/** The window's timers, for `restartTimer`. */
const TIMER_CLOCK: TimerClock<ReturnType<typeof setTimeout>> = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (t) => clearTimeout(t),
};

/** After a `?at=` landing's first scroll, re-centre the target each time the
 *  document's height changes for the next `KEEP_CENTRED_MS` — the content
 *  above the timeline (chain-state reads, market tables) keeps landing after
 *  the scroll on a live page and would otherwise push the card back under
 *  the fold. Ends early on the reader's own wheel/touch/key scroll, so it
 *  never fights them. */
const KEEP_CENTRED_MS = 2500;
function keepCentred(el: HTMLElement, reduced: boolean): void {
  if (typeof window === "undefined" || typeof ResizeObserver === "undefined") return;
  let lastHeight = document.documentElement.scrollHeight;
  const stop = () => {
    observer.disconnect();
    for (const type of USER_SCROLL_EVENTS) window.removeEventListener(type, stop);
    clearTimeout(timer);
  };
  const observer = new ResizeObserver(() => {
    const height = document.documentElement.scrollHeight;
    if (height === lastHeight) return;
    lastHeight = height;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  });
  observer.observe(document.documentElement);
  for (const type of USER_SCROLL_EVENTS) window.addEventListener(type, stop, { passive: true });
  const timer = setTimeout(stop, KEEP_CENTRED_MS);
}
const USER_SCROLL_EVENTS = ["wheel", "touchstart", "keydown"] as const;

/** An event the page does not hold, where the history is too long to load: the
 *  page cannot tell whether the event is this account's. */
const TOO_LONG_NOT_LOADED =
  "This account has too many events to load in full, and this event isn\u2019t among those loaded.";

/** The same on a page that loads only the newest rows of a longer history. */
const notInNewest = (n: number) =>
  `This event isn\u2019t among the newest ${n.toLocaleString("en-US")} events of this position.`;

/** An event, pinned or landed on, that the page's read could not return. */
function EventReadFailedNotice({ again, wait }: { again?: () => void; wait?: ReadWait }) {
  return (
    <div className={`${NOTICE_TEXT} border-b border-rb-200 pb-3 dark:border-rb-800`} data-pinned-read-failed="">
      {again && wait && notYet(wait) ? (
        <WaitLine wait={wait} ask={again}>
          This event is not read yet.
        </WaitLine>
      ) : again ? (
        <TryAgain ask={again}>This event could not be read.</TryAgain>
      ) : (
        <p>
          <span className="text-foreground">This event could not be read.</span> Reload to try again.
        </p>
      )}
    </div>
  );
}

/** Why what the list is being read for is not here yet: over the rows, in the
 *  space above them, or a line of its own where a notice stands there. */
function ListWait({ wait, ask, children }: { wait: ReadWait; ask: () => void; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none relative z-20 h-0 not-first:h-auto not-first:[&>p]:static"
      data-prov-exempt=""
      data-timeline-wait=""
    >
      <p className="absolute inset-x-0 bottom-1.5 text-center text-sm text-rb-500 max-sm:text-xs">
        <span className="pointer-events-auto rounded bg-[var(--spine-ground,var(--background))] px-2">
          <WaitLine wait={wait} ask={ask}>
            {children}
          </WaitLine>
        </span>
      </p>
    </div>
  );
}

const noWait = () => undefined;
const noSubscribe = () => () => {};
/** Why the read of an event by its id has no answer, on a list read by place. */
const useEventWait = (placed: PlacedTimeline | null | undefined, id: string | null | undefined) =>
  useSyncExternalStore(placed?.subscribe ?? noSubscribe, () => (id ? placed?.waitOfEvent(id) : undefined), noWait);

/** The one message for "an event id this page can't find among what it has
 *  fetched" — pinned mode's id-not-served case and a `?at=` landing's
 *  not-found case draw it identically (see §2 of the Phase 3 share brief).
 *  Not a 404: the window a windowed family served, an id from another
 *  position, or a typo are all the same reader-facing fact — "not among
 *  what's here" — so the wording never guesses which. */
export function EventNotFoundNotice({ id, chainId, words }: { id: string; chainId: ChainId; words?: string }) {
  const hashMatch = TX_HASH_IN_ID.exec(id);
  return (
    <div className={`${NOTICE_TEXT} border-b border-rb-200 pb-3 dark:border-rb-800`} data-event-not-found="">
      <p>
        <span className="text-foreground">
          {words ?? <>This event isn&rsquo;t among the events Rails has served for this position.</>}
        </span>
        {hashMatch && (
          <>
            {" "}
            <a
              href={explorerUrl(chainId, "tx-logs", hashMatch[0])}
              target="_blank"
              rel="noopener"
              className="link-external"
            >
              View the transaction on {chainMeta(chainId).explorerName}
            </a>
            .
          </>
        )}
      </p>
    </div>
  );
}

/** What a pinned page reserves while the folder route is asked for its card:
 *  about one closed event card. */
const PINNED_SKELETON_HEIGHT = 96;

/** Cards painted before the first sentinel hit, and added per subsequent hit. */
/** The flash id of the cut's moment card (flow-moment-card.tsx). */
const MOMENT_FLASH = "flow-moment";
const WINDOW_CHUNK = TIMELINE_PAGE_ROWS;
const NO_ROWS: never[] = [];
/** From this many rows a list beside a pane draws only the ones near the
 *  window (near-rows.tsx). */
const NEAR_FROM = 80;
const NO_IDS: string[] = [];

/** Stable empties for the notes path, so a page that passes none re-renders
 *  no more than it did before notes existed. */
const NO_ANCHORS: ReadonlyMap<string, MarketNote[]> = new Map();
const NO_NOTES: MarketNote[] = [];
const NO_CHANGES: ProtocolChangeNote[] = [];
const NO_CHANGE_ANCHORS: ReadonlyMap<string, ProtocolChangeNote[]> = new Map();
const NO_STATED: { block: number; noteId: string }[] = [];
/** Newest first, as the list reads; a tie keeps the given order. */
const byBlockDesc = <T extends { to: { block: number } }>(xs: T[]): T[] =>
  xs
    .map((x, i) => ({ x, i }))
    .sort((a, b) => b.x.to.block - a.x.to.block || a.i - b.i)
    .map((e) => e.x);

/** One closed event card's height, the unit the segment skeleton stacks. */
const SEGMENT_SKELETON_ROW = 72;
/** The most rows a month's skeleton draws: a landing, not a reading list. */
const SEGMENT_SKELETON_ROWS = 8;

/** The month being loaded: its label, then a skeleton sized from the days
 *  the life holds in it, capped (0019, amendment 2026-09-24, rule 3). */
function SegmentSkeleton({ monthIdx, lifeDays }: { monthIdx: number; lifeDays: ReadonlyMap<number, number> }) {
  const holds = eventsWithin(lifeDays, monthStartTs(monthIdx), monthEndTs(monthIdx));
  const count = Math.max(1, Math.min(SEGMENT_SKELETON_ROWS, holds));
  return (
    <div data-segment-skeleton={monthIdx} aria-busy="true" className={`flex flex-col ${TIMELINE_ROW_GAP_CLASS}`}>
      <div className="px-1 text-xs text-rb-500">{monthLabel(monthIdx)}</div>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonBlock key={i} height={SEGMENT_SKELETON_ROW} />
      ))}
    </div>
  );
}

/** One collapsible run kind — only passive/automated events should collapse;
 *  owner actions always stand as their own rows (the V2 rule). */
export interface TimelineRunSpec {
  /** Events matching this predicate are candidates for one run. */
  match: (e: BaseActivityEvent) => boolean;
  /** Read only by an `asOneEvent` spec, in rows. A collapse spec groups at
   *  `GROUP_MIN_TRANSACTIONS` consecutive transactions (lib/shared/
   *  timeline-chunks.ts, rails-ops decision 0039). */
  min?: number;
  /** Optional neighbor test for keyed runs: two consecutive matches only join
   *  the same run when this returns true (e.g. auction slices grouped by
   *  challenge number). Omit for a plain streak of any matching events. */
  sameRun?: (prev: BaseActivityEvent, next: BaseActivityEvent) => boolean;
  /** What counts as one act toward the floor. Absent counts transactions;
   *  a redemption run keys on the event id, one per `redeemCollateral` call
   *  (decision 0039, amended 2026-10-15). */
  actKeyOf?: (e: BaseActivityEvent) => string;
  /** This spec's row IS one event's row, not a collapse of like rows: several
   *  logs of ONE TRANSACTION drawn as one card (Alchemix's opening: the NFT's
   *  mint, the deposit that funded it and the forwarding hop). Two things
   *  follow. It has no folder, because nothing is being hidden behind a
   *  click; and the row is wrapped the way a single card is, with the day
   *  prefix, the share link and the `?at=`
   *  landing target all taken from the run's first member. A spec that leaves
   *  this off keeps the collapse behaviour unchanged. */
  asOneEvent?: boolean;
  /** A collapse spec's own floor in acts, under `GROUP_MIN_TRANSACTIONS`
   *  where a ruling sets one (Polaris's touches group from two, ui-jobs 404). */
  floor?: number;
  /** What its events are, after the count on a run's one row ("6 redemptions"). */
  plural?: string;
  /** Render the collapsed row. `children` holds the run's member cards
   *  (already rendered via renderCard, date-prefixed) for in-place expansion,
   *  one per member in run order; isLast is the run's spine-terminus flag. */
  render: (
    run: BaseActivityEvent[],
    meta: {
      isLast: boolean;
      children: ReactNode[];
      /** Each member's event number, in run order: an `asOneEvent` row numbers
       *  itself by the logs it draws. */
      eventNumbers: number[];
      /** The member a `?at=` landing wants opened in place: the folder holding
       *  it opens (`renderRunFolders`). */
      landingId?: string;
    },
  ) => ReactNode;
}

/** One displayed row: a lone event (with its index in the flat displayed
 *  list, for date-prefix + spine flags), a collapsed run starting there, or a
 *  folder the INDEX served (which stands for members that are not on the page
 *  until the reader opens it). */
type TimelineRow =
  | { kind: "event"; event: BaseActivityEvent; flatIdx: number }
  | {
      kind: "run";
      spec: TimelineRunSpec;
      events: BaseActivityEvent[];
      flatIdx: number;
      /** Beside a pane: the run is this row alone, which nothing opens. */
      sealed?: true;
    }
  | Extract<DisplayedTimelineRow, { kind: "folder" }>;

/** A pane's rows with "Group like events" on: a run is one row, and one a
 *  filter left under the floor stands as its events, as does the run holding
 *  `loose`, the event a link landed on. With it off every run does. */
function sealRuns(rows: TimelineRow[], on: boolean, loose: string | null): TimelineRow[] {
  return rows.flatMap((row): TimelineRow[] => {
    if (row.kind !== "run" || row.spec.asOneEvent) return [row];
    const { events, flatIdx } = row;
    if (on && events.length >= GROUP_MIN_TRANSACTIONS && !events.some((e) => e.id === loose))
      return [{ ...row, sealed: true }];
    return events.map((event, i) => ({ kind: "event", event, flatIdx: flatIdx + i }));
  });
}

export interface ChainTruthTimelineProps {
  /** The page's useTimelineEvents result. */
  tl: TimelineEventsState;
  /** Render one event's card, given its spine position. */
  renderCard: (event: BaseActivityEvent, meta: { eventNumber: number; isLast: boolean }) => ReactNode;
  /** Toolbar leading text (default "replayed from chain"). */
  toolbarLeading?: ReactNode;
  /** A title on the toolbar's event-count line, for a family whose count is a
   *  true but surprising number — e.g. Alchemix, where an opening or a close
   *  combines two of the position's own logs into one card, so the count runs
   *  ahead of the cards on screen. Unset renders identically to today. */
  countTooltip?: string;
  /** Words after the count on an unfiltered whole-history line ("in 11
   *  transactions"), where a family's counter elsewhere on the page counts
   *  something else (MakerDAO: the card counts the owner's transactions).
   *  Unset renders identically to today. */
  countDetail?: string;
  /** Display-menu items (default CHAIN_TRUTH_DISPLAY_ITEMS). */
  displayItems?: TimelineDisplayItem[];
  /** Message when the wallet has no events at all (vs filtered out). A history
   *  that was not read is `retryHistory`'s to say. */
  emptyLabel?: ReactNode;
  /** Set where the history's read failed, and only there: reads it again. The
   *  empty list then draws the index notice (ui-jobs 461), and no event is said
   *  to be missing. The list can also hold rows from another read. */
  retryHistory?: () => void;
  /** Run-collapse specs, in match order (see RUN-COLLAPSE above). Hoist the
   *  array to module scope — a fresh identity per render recomputes the rows. */
  runs?: TimelineRunSpec[];
  /** How this family draws a folder the INDEX served — label, tone, spine
   *  glyph, corner mark (`lib/<family>/timeline-runs.tsx`'s
   *  `*_FOLDER_REGISTER`). Passed together with a `tl` that carries
   *  `displayedRows`; without both, the page takes the client-side run
   *  detection path and nothing here changes. */
  folderRegister?: ServedFolderRegister;
  /** This family's members read — what opening a folder fetches. Passed from
   *  the same module its timeline read lives in, so this component stays
   *  family-agnostic. Omitted leaves every folder closed, which is the right
   *  answer for a page that has no folders. */
  readFolderMembers?: FolderMembersReader;
  /** Market notes: receipted facts about the MARKET the account was in,
   *  observed between two of the account's own events (lib/shared/market-note.ts).
   *
   *  A note is NOT an event and is never counted as one. It reaches the list
   *  through this prop alone, is attached to a row at render time by the id of
   *  the event it sits beside, and touches nothing the page counts —
   *  `tl.displayedEvents`, `rows`, `windowSize`, `hasMore`, `isLast`,
   *  `eventNumberOf`, the toolbar's count line, the filter option counts, the
   *  heatmap, run counts and the export tables all read exactly what they read
   *  with the array empty. Passing at least one note also adds Display's
   *  "Market notes" item; passing none leaves the menu as it was.
   *
   *  Memoise it on the page: a fresh array identity per render recomputes the
   *  anchoring. */
  notes?: MarketNote[];
  /** Live market notes: this position's own quantity read at the chain head
   *  against its own newest event that carries it (`market-note.ts`'s
   *  `live*Note` builders) — "what has the market done to this position
   *  since it last touched it". Never anchored (there is no second event to
   *  sit between) and never in `rows`/`tl.displayedEvents` — the same
   *  never-counted guarantee `notes` carries, just via a dedicated slot
   *  instead of an anchor: above the newest row, which is the top. Hidden
   *  by the same `showMarketNotes` flag as `notes`, and drawn as markers the
   *  same way (under the tip's dot on desktop). Pass `[]` once the
   *  position's live reads have settled and found none (closed/liquidated,
   *  or no live quantity exists); see `liveNotesPending` for the in-flight
   *  state. */
  liveNotes?: MarketNote[];
  /** True while this OPEN position's live reads are still in flight —
   *  reserves the live-note slot so
   *  the list does not shift under a reader once they land. Never pass this
   *  for a closed/liquidated position: it gets no live note at all, ever, so
   *  there is nothing to reserve room for. */
  liveNotesPending?: boolean;
  /** THE LIVE WINDOW — the stretch between this ONE position's last touch and
   *  now, drawn as a pinned row in the head slot above the newest event
   *  (rails-ops TO-DO-ui-jobs §44). Every window between two touches is told on
   *  the spine; this is the window that has no second touch yet.
   *
   *  A CLASS OF ITS OWN, not a market note, and the difference decides its
   *  rules. A note happened to every holder at once, so it can be put away as
   *  a category; this window is this position's own, so:
   *
   *    - it is NOT counted in `marketNoteCount` — it is not a note, and it
   *      never becomes a marker;
   *    - the notes switch does NOT reach it — `showMarketNotes` off leaves it
   *      standing;
   *    - it keeps every note EXCLUSION all the same: out of `eventOptions`,
   *      out of the type/asset/address filters, out of the boundary card's
   *      by-type histogram, out of `rows` and `tl.displayedEvents`. Nothing the
   *      page counts moves because this row rendered.
   *
   *  It is never ANCHORED to a place in the sequence: it ends at now, and now
   *  is the top of a newest-first list — so it sits in the head slot always,
   *  above the live notes, and takes the spine's lead-in dot from the newest
   *  row.
   *
   *  Pass `undefined` wherever the window is not a fact — a closed position, a
   *  read that has not landed — and the slot draws nothing; `{ off }` where
   *  the family has no window yet, `{ none }` where the surface has none
   *  by design (row 3.80; S106). */
  liveWindow: Feature<(() => ReactNode) | undefined>;
  /** What the rows' marks mean, under the last row drawn. */
  marksKey?: ReactNode;
  /** Rendered beneath the last event, once the whole list is on screen.
   *
   *  For the statement a SWEPT timeline owes its reader: where the history
   *  starts and whether any of it is missing (see <TimelineCoverageFooter>).
   *  Held back while rows are still paging in, because a note that says "this
   *  is the end of the history" under a list that has more to load would be
   *  claiming something the screen contradicts.
   *
   *  It also renders under an EMPTY timeline, and that case is the one that
   *  matters most: a sweep that could not read the chain shows no events, and
   *  without the footer beneath it an empty list reads as "there is nothing
   *  here" when the truth is "nobody looked". */
  footer?: ReactNode;
  /** In the footer's place while rows are still paging in: a statement that
   *  holds whatever part of the list is drawn (the Arbitrum store's
   *  confirmation line, <TimelineConfirmationFooter>). Gone once the whole
   *  list is drawn and `footer` stands. */
  footerWhileMore?: ReactNode;
  /** A statement about what this list IS, rendered between the toolbar and the
   *  first card and never held back.
   *
   *  Distinct from `footer`, which is a closing note about where the history
   *  ENDS and so waits for the list to finish paging. A windowed page's opening
   *  balance is not a closing note — it is the frame the reader needs before
   *  reading the first card, and on a position with 900 loaded rows the footer
   *  slot would hide it behind seventeen presses of "Show N more". */
  notice?: ReactNode;
  /** A line under the count (timeline-toolbar.tsx, `CountNote`): what a late
   *  read left out of the list. It moves no row. */
  countNote?: ReactNode;
  /** The backend refuses to read the history by place or under a filter,
   *  because it is too long; the page says so. */
  tooLong?: boolean;
  /** Lands on one event in place, as a `?at=` landing does on load (reveal,
   *  open, scroll, highlight). A new `seq` lands again. Unset, it changes
   *  nothing. */
  landAt?: { id: string; seq: number } | null;
  /** The boundary — the events before the oldest drawn row, stated as ONE
   *  card on the spine after that row (rails-ops decision 0019; see
   *  <TimelineBoundaryCard>). The WINDOW arm needs no prop: the card is
   *  derived here from `tl.historyWindow` (the opening balance's counts and
   *  the oldest served row's own before-figures). The arms that trim the list
   *  server-side — the Base replays, the vault loaders, a `limit` fetch —
   *  pass theirs, built from the coverage the route returned
   *  (`boundaryFromChainCoverage` / `boundaryFromVaultDrawn` /
   *  `boundaryFromLimit`), and pass the same count to `useTimelineEvents` as
   *  `olderCount` so the numbering runs over the whole history. Null or
   *  undefined draws no card; a whole life gets none.
   *
   *  Placed where the omitted events actually sit: after the last row, once
   *  the local paging has drawn every loaded row. It takes the spine terminus
   *  there — the neighbouring row's own `isLast` is handed to it, so the spine
   *  runs through into the glyph and ends there. */
  boundary?: TimelineBoundary | null;
  /** The page's read of the events past its cut, where it has one (the Trove
   *  page's whole-history read): the cut-page notice (L11) offers it under a
   *  Size or Type filter (S109). `undefined` while the page has no older
   *  events to offer, `{ off }` where the family has no such read yet,
   *  `{ none }` where the surface has none by design (row 3.80): either way
   *  the notice states what was searched and offers nothing. */
  loadOlder: Feature<TimelineLoadOlder | undefined>;
  /** The boundary card names the CSV download when the page's export menu
   *  can fetch the whole history in one answer. Pass the arm's whole-answer
   *  ceiling (`INDEX_ROW_CEILING`, `DRAINED_ROW_CEILING`) or null where the
   *  source has none; the card then offers the download only when the
   *  position's total is within it. Omit on a page with no export menu (the
   *  Base lanes, the vault holders, Liquity V2). */
  csvExportCeiling?: number | null;
  /** This family's `EventCard` `persistKey` prefix (`` `${prefix}:${event.id}` ``
   *  — confirmed against the three families in the Phase 3 batch: aave-v3,
   *  spark, liquity-v2). Lets pinned mode force a landed card's detail panel
   *  open on its FIRST mount by writing `card-open-store` before the card's
   *  own restore-from-storage effect runs (see the pinned branch below) —
   *  without it, pinned mode still renders, just not force-opened, and a
   *  `?at=` landing still opens the card (that path always uses the DOM
   *  fallback, since the card is already mounted by the time a landing
   *  applies — see `clickToOpenIfClosed`). Omit for a family this batch
   *  doesn't touch. */
  persistKeyPrefix?: string;
  /** The event page (rails-ops TO-DO-ui-jobs 236) for a family that has moved
   *  onto it: on the `/event/<id>` route the event's card draws in page mode
   *  with the shared side column, from the family's contract
   *  (`lib/<family>/explorer.ts`). Unset, the route draws the pinned card. */
  eventPage?: (slot: EventPageSlot) => EventPageContract;
  /** An event's row as it reads, its word and its amounts, for a row the list
   *  has not drawn (near-rows.tsx). Unset, the event's label and assets. */
  rowWords?: (event: BaseActivityEvent) => string;
  /** The page reads a pinned event it had not loaded (a pETH account row past
   *  the first read): "loading" draws the skeleton, "failed" a notice to
   *  reload; unset, a pinned event the list lacks is not found. */
  pinnedRead?: "loading" | "failed";
  /** Why the pinned event is not found, where the family knows (a pETH
   *  account's Swap router trade that its ledger does not list): the notice's sentence in
   *  place of the default sentence (notInNewest, TOO_LONG_NOT_LOADED). Unset, that sentence. */
  pinnedNotFound?: string;
  /** A row's event page where it lives on another position's page (the
   *  Liquity V2 redeemer page's rows are Troves' events). Unset, it is this
   *  page's `/event/<id>`. */
  eventHref?: (id: string) => string | null;
  /** True once this position is closed/liquidated. Suppresses the pulsing
   *  "live" tip dot — the newest row is no longer a claim about an ongoing
   *  position. Does NOT touch which row IS the tip (numbering, the stale-tip
   *  boundary logic) — only whether that row's dot renders. Omit for a page
   *  with no open/closed concept (a vault share-transfer timeline). */
  closed?: boolean;
  /** The SECOND PATH a month click in the Date panel can take, on a page that
   *  can read a month from the index as a segment (decision 0019,
   *  amendment 2026-09-25). The page owns the segment and its reads; this
   *  component forwards the months to the panel and draws the skeleton while
   *  one is in flight.
   *
   *  ⚠️ IT WAS A PICKER ABOVE THE ROWS for a day (2026-09-24), sticky, with
   *  Previous / Next / Newest of its own. Miles put the grid back in the Date
   *  panel on 2026-09-25 (live's form with dev's reach) and
   *  `timeline-segment-picker.tsx` went with the ruling. */
  segments?: TimelineSegments;
  /** The list is read by place (hooks/usePlacedTimeline.ts): its gaps, drawn
   *  where their events would stand, and the reads into them. */
  placed?: PlacedTimeline;
  /** The toolbar as a picture: its leading words and the position's whole
   *  count, no controls (the home page's live example, whose rows are the
   *  newest few of the history). */
  still?: boolean;
}

export interface TimelineSegments {
  /** The whole life's events per UTC day (lib/shared/timeline-segments.ts). */
  lifeDays: ReadonlyMap<number, number>;
  /** The month the page holds, or null at rest — when it holds the rows it
   *  opened with. */
  month: number | null;
  /** The month being loaded, while one is: the rows give way to a skeleton
   *  sized from that month's days, under its label. */
  loading: number | null;
  /** The month whose read the index did not answer, until a read lands: the
   *  timeline draws the index notice, whose Retry is `onRetry` (ui-jobs 275). */
  failed?: number | null;
  onRetry?: (() => void) | null;
  /** A month was picked that the loaded rows do not hold: read it. `until`
   *  is a cut inside it, whose top the read must hold. */
  onPick: (monthIdx: number, until?: number) => void;
  /** Back to the rows the page opened with. Null at rest. */
  onReset: (() => void) | null;
}

// Thin shell: mount the wallet + display providers, then delegate to the body.
// The body reads the display context (for the collapse-runs flag), so it must
// live INSIDE TimelineDisplayProvider — hence the split.
export function ChainTruthTimeline(props: ChainTruthTimelineProps) {
  const { tl, placed } = props;
  return (
    <PartFault part="timeline" on={[tl.sortedEvents, tl.filterKey, placed]}>
      <WholeTimeline {...props} />
    </PartFault>
  );
}

function WholeTimeline(props: ChainTruthTimelineProps) {
  // The members map is dropped whenever the page's own answer changes: a
  // folder id is scoped to the response it came in, and after a backfill or a
  // new event at the head the boundaries those ids name are no longer the
  // boundaries the server would compute. The position's served event count
  // and its row count move on both, so the pair is the answer's identity.
  // Under a filter read over the whole history a group's members are the ones
  // that match.
  const { placed } = props;
  const placedTip = placed && `${placed.tip}${placed.filterKey ?? ""}`;
  const tip = placedTip ?? `${props.tl.totalCount}:${props.tl.servedRowCount ?? props.tl.sortedEvents.length}`;
  // The toolbar's asset filter, where it narrows: an opened card's multi-asset
  // ledger shows the same assets (ui-jobs 306).
  const assetFilter =
    props.tl.assetOptions.length > 1 && props.tl.visibleAssetKeys.size < props.tl.assetOptions.length
      ? props.tl.visibleAssetKeys
      : null;
  // The count the toolbar states, for the Lifetime flows panel's loading cue.
  usePublishLifeCount(usePathname(), lifeCountOf(props.tl));
  // The same-block chip's wording: whether a block's events share one
  // transaction, read off the unfiltered list.
  const sorted = props.tl.sortedEvents;
  const blockTxs = useMemo(() => blockTransactionsOf(sorted), [sorted]);
  // A list read by place can miss events its numbers do not show.
  const { eventNumberOf } = props.tl;
  const byPlace = placed != null;
  const previous = useMemo(
    () => (byPlace ? null : previousEventOf(sorted, eventNumberOf)),
    [byPlace, sorted, eventNumberOf],
  );
  return (
    <SingleWalletProvider value={true}>
      <TimelineDisplayProvider>
        <LedgerAssetFilterContext.Provider value={assetFilter}>
          <BlockTransactionsContext.Provider value={blockTxs}>
            <PreviousEventContext.Provider value={previous}>
              <FolderMembersProvider readMembers={props.readFolderMembers} tip={tip}>
                <ChainTruthTimelineBody {...props} />
              </FolderMembersProvider>
            </PreviousEventContext.Provider>
          </BlockTransactionsContext.Provider>
        </LedgerAssetFilterContext.Provider>
      </TimelineDisplayProvider>
    </SingleWalletProvider>
  );
}

/** Calls what draws a part as the part is drawn, so a throw in the call is the
 *  part's too. */
function Drawn({ draw }: { draw: () => ReactNode }) {
  return draw();
}

/** A row in its boundary: where its card throws, the row keeps its place. */
function RowFault({
  on,
  draw,
  ...row
}: ComponentProps<typeof FaultRow> & { on: readonly unknown[]; draw: () => ReactNode }) {
  return (
    <PartFault part={`row ${row.id}`} tx={row.tx} on={on} fallback={() => <FaultRow {...row} />}>
      <Drawn draw={draw} />
    </PartFault>
  );
}

/** The position's event count where the toolbar states one: none while a
 *  window's opening balance is pending, and none on a month segment, whose
 *  line counts the month. */
export function lifeCountOf(tl: TimelineEventsState): LifeCount | null {
  if (tl.historyWindow.state === "span" || tl.totalCount <= 0) return null;
  const state = eventCountState(tl);
  if (state.total === "pending") return null;
  return { n: tl.totalCount, atLeast: state.total === "floor" };
}

/**
 * One folder the index served, drawn from its header and opened on demand.
 *
 * The card is the SAME `TimelineRunCard` a client-grouped folder draws — the
 * register supplies the words and the glyphs, the wire supplies the figures —
 * so the two paths are indistinguishable on the page, which is the point of
 * splitting display from grouping rather than reimplementing one in the other.
 */
function ServedFolderRow({
  folder,
  register,
  forceOpen,
  sealed = false,
  loose = false,
  loads = false,
  memberPasses,
  onlyDates,
  matched,
  given,
  isLast,
  aave,
  renderMember,
}: {
  folder: ServedFolder;
  register: ServedFolderRegister;
  forceOpen: boolean;
  /** Beside a pane: the group is this row alone, which nothing opens. */
  sealed?: boolean;
  /** Beside a pane: its events stand as the list's rows, read as they come
   *  near the window. */
  loose?: boolean;
  /** Its events are read on the reader's press, and stand as rows then. */
  loads?: boolean;
  /** The page's filters as one predicate, or null when nothing is filtered. A
   *  folder stands while ANY member can pass, so an open one holds members
   *  of both kinds and only the first answers the filter. The header above
   *  them is deliberately NOT re-grained: it keeps its own count and its own
   *  span (`0019` rule 3). */
  memberPasses: ((e: BaseActivityEvent) => boolean) | null;
  /** The date range is the only filter in force — the empty line then names
   *  the dates rather than the filters. */
  onlyDates: boolean;
  /** How many members a filter read over the whole history admits, where it
   *  mixes, and those it carried. */
  matched?: number;
  given?: { ordinal: number; event: BaseActivityEvent }[];
  isLast: boolean;
  /** A page of the Aave family, whose index can store a principal for a balance. */
  aave: boolean;
  /** One member's card, numbered from the folder's own ordinals — the same
   *  literal numbering the rest of the list runs on, one level down. */
  renderMember: (
    event: BaseActivityEvent,
    eventNumber: number,
    isLastMember: boolean,
    isNewest: boolean,
    /** The member drawn above this one; null for the first. */
    above: BaseActivityEvent | null,
  ) => ReactNode;
}) {
  const folders = useFolderMembers();
  const entry = register(folder);
  const state = folders.stateOf(folder.responseId);
  // Numbered from the folder's own ordinals BEFORE the filter narrows them, so
  // a member keeps the number it has in the position's history whichever day
  // the reader selected. The route sends the members oldest first; they draw
  // newest first, as the list around them runs.
  const shown = given
    ? given.map(({ event, ordinal }) => ({ event, eventNumber: ordinal })).reverse()
    : state?.status === "ready" && state.events
      ? state.events
          .map((event, i) => ({ event, eventNumber: state.pages?.ordinals[i] ?? folder.ordinalFirst + i }))
          .filter(({ event }) => !memberPasses || memberPasses(event))
          .reverse()
      : undefined;
  // The newest shown member (the first on a tie), which carries the day's
  // mark on a page with day marks.
  const newest = shown?.reduce((best, m, j) => (m.event.timestamp > shown[best].event.timestamp ? j : best), 0) ?? -1;
  // A folder is admitted on its header — its SPAN for the date range — so a
  // narrow selection can reach none of its members (a day inside a wide span,
  // a counterparty the header cannot name). The card then says so in one line
  // rather than opening onto nothing — the header above it is still true.
  const members =
    shown && shown.length === 0
      ? [
          <p key="none" className="px-5 text-[11px] leading-relaxed text-muted-foreground">
            {onlyDates
              ? "No event in this group falls within the selected dates."
              : "No event in this group passes the filters."}
          </p>,
        ]
      : shown?.map((m, i) => {
          return (
            <MemberRow
              key={m.event.id}
              at={m.event.timestamp}
              n={m.eventNumber}
              words={memberWords(m.event)}
              // Members the filter hides, as rows are between the list's own.
              over={
                (matched != null || (loose && memberPasses)) &&
                i > 0 &&
                shown[i - 1].eventNumber > m.eventNumber + 1 ? (
                  <SpineBreakRow />
                ) : undefined
              }
              draw={() =>
                renderMember(
                  m.event,
                  m.eventNumber,
                  // Its oldest events may still be to read.
                  i === shown.length - 1 && (given != null || state?.pages?.older == null),
                  i === newest,
                  i > 0 ? shown[i - 1].event : null,
                )
              }
            />
          );
        });
  // A long group is read in pages (lib/shared/folder-members.tsx).
  const pages = given ? undefined : state?.pages;
  // The Figures tab reads every member, whatever a filter hides.
  const held = state?.status === "ready" ? state.events : undefined;
  const part = given != null || state?.pages?.older != null || state?.pages?.newer != null;
  const cardOf = (event: BaseActivityEvent, i: number) => (
    <MemberRow
      key={event.id}
      at={event.timestamp}
      n={state?.pages?.ordinals[i] ?? folder.ordinalFirst + i}
      words=""
      draw={() => renderMember(event, state?.pages?.ordinals[i] ?? folder.ordinalFirst + i, false, false, null)}
    />
  );
  const endCards =
    held && !part && held.length > GROUP_SHEET_MOST
      ? { first: cardOf(held[0], 0), last: cardOf(held[held.length - 1], held.length - 1) }
      : null;
  const further = (side: "older" | "newer") => {
    if (pages?.[side] == null || !members) return null;
    const left = pages.count - pages.ordinals.length;
    const status = state?.more?.side !== side ? "idle" : state.more.failed ? "failed" : "reading";
    const onLate = () => folders.late(folder);
    const name = `${folder.responseId} ${side}`;
    if (loose)
      return (
        <GroupWait
          key={side}
          data-holds={left}
          side={side}
          name={name}
          count={left}
          status={status}
          wait={state?.more?.wait}
          onRead={(pressed, wanted) => folders.more(folder, side, pressed, wanted)}
          onLate={onLate}
        />
      );
    return (
      <GroupPageRow
        key={side}
        side={side}
        name={name}
        left={left}
        status={status}
        wait={state?.more?.wait}
        onRead={(pressed) => folders.more(folder, side, pressed)}
        onLate={onLate}
      />
    );
  };
  // Its events not read yet, or not to be had.
  const waits = loose && !members && (
    <GroupWait
      key="wait"
      data-holds={matched ?? folder.count}
      name={`${folder.responseId} first`}
      count={matched ?? folder.count}
      range={matched == null && !memberPasses ? [folder.ordinalFirst, folder.ordinalLast] : undefined}
      status={state?.status === "error" ? "failed" : state ? "reading" : "idle"}
      why={state?.status === "error" && !state.again ? state.error : undefined}
      wait={state?.wait}
      onRead={(pressed, wanted) => (state?.again ? folders.again(folder, pressed) : folders.open(folder, wanted))}
      onLate={() => folders.late(folder)}
    />
  );
  // Rule 6 (decision 0019, amended 2026-09-25): "a folder header is complete
  // about its members" — one sum per kind of event the folder holds, with its
  // count, and nothing else. `other` is what keeps that promise: with it the
  // header's parts sum to `count`. The header no longer names a lone standout
  // member; a reader who wants it opens the folder.
  const extras: ReactNode[] = [];
  if (folder.other > 0) {
    extras.push(
      <span
        key="other"
        data-prov-exempt=""
        className="px-1.5 py-0.5 rounded-full text-[9px] font-bold leading-none whitespace-nowrap text-rb-500 bg-rb-500/10"
      >
        {folder.other.toLocaleString("en-US")} other
      </span>,
    );
  }
  const card = (
    <TimelineRunCard
      count={folder.counts.find((c) => c.key === entry.countKey)?.count || folder.count}
      rows={folder.count}
      memberNoun={entry.memberNoun}
      named={folderNamed(folder, entry)}
      aggregates={folderAggregates(folder, entry)}
      tone={entry.tone}
      spineIcon={entry.spineIcon}
      // A shape run's label is its kind word too (the phone caption's).
      kindWord={entry.kindWord ?? entry.shapeLabel}
      // A shape's label states its repeats; any other group is named by its count.
      groupWord={entry.kindWord ? undefined : entry.shapeLabel}
      byOwner={entry.byOwner}
      muted={entry.muted}
      folder
      lead={entry.lead}
      sheetLead={entry.sheetLead}
      extraHeader={extras.length > 0 ? <>{extras}</> : undefined}
      firstTimestamp={folder.firstAt}
      lastTimestamp={folder.lastAt}
      isLast={isLast}
      summedByIndex
      eventRange={[folder.ordinalFirst, folder.ordinalFirst + folder.count - 1]}
      readingLine={entry.readingLine}
      namesTokens={entry.namesTokens}
      effectivePrice={entry.effectivePrice}
      forceOpen={forceOpen || loose}
      onOpen={() => !given && !loose && folders.open(folder)}
      onLate={() => folders.late(folder)}
      onRetry={() => folders.again(folder, !isStepsPress())}
      wait={!given && !loose && state?.again ? (state.wait ?? { why: "failed" }) : undefined}
      sheetMembers={part ? null : held && held.length <= GROUP_SHEET_MOST ? held.map(cardOf) : undefined}
      ends={folderEnds(folder, aave)}
      endCards={endCards}
      membersNote={
        matched != null && !loose ? (
          <p
            key="matched"
            className="relative z-10 py-1 text-center text-xs text-rb-500 sm:pl-[calc(var(--spine-x)+0.75rem)] sm:text-left"
            style={{ "--spine-x": SPINE_X } as CSSProperties}
            data-prov-exempt=""
            data-folder-matched={matched}
          >
            <span className="bg-[var(--spine-ground,var(--background))] px-2">
              {matched.toLocaleString("en-US")} of {folder.count.toLocaleString("en-US")} in this group match
            </span>
          </p>
        ) : undefined
      }
      members={waits ? [waits] : pages && members ? [further("newer"), ...members, further("older")] : members}
      error={!given && !loose && state?.status === "error" && !state.again ? state.error : null}
      stale={!given && state?.stale}
    />
  );
  return sealed ? (
    <WholeRunContext.Provider value={{ words: `${folder.count.toLocaleString("en-US")} events` }}>
      {card}
      {loads && (
        <p
          className="px-5 pb-3 text-center text-sm sm:pl-[calc(var(--spine-x)+0.75rem)] sm:text-left"
          style={{ "--spine-x": SPINE_X } as CSSProperties}
          data-prov-exempt=""
          data-anatomy="L6.1"
          data-group-load=""
        >
          <button
            type="button"
            onClick={() => folders.open(folder)}
            className={`${INPLACE_TEXT} relative rounded bg-[var(--spine-ground,var(--background))] px-2 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
          >
            Load {folder.count.toLocaleString("en-US")} events
          </button>
        </p>
      )}
    </WholeRunContext.Provider>
  ) : (
    card
  );
}

/** A row's height with the space under it, in the place held for events to be
 *  read. */
const WAIT_ROW = 72;
/** How far past the window events are read: a dozen rows. */
const WAIT_AHEAD = 12 * WAIT_ROW;
/** The page's rest before they are asked for. */
const WAIT_REST_MS = 150;

/** The place of a group's events not read yet, as tall as their rows. They are
 *  asked for once the page rests with it near the window. */
function GroupWait({
  side,
  name,
  count,
  range,
  status,
  why,
  wait,
  onRead,
  onLate,
}: {
  "data-holds": number;
  side?: "older" | "newer";
  /** Names these events to a step or a jump that needs them (group-list.ts). */
  name: string;
  count: number;
  /** Their numbers in the history, where every one of them is wanted. */
  range?: [number, number];
  status: "idle" | "reading" | "failed";
  /** Why they cannot be asked for again. */
  why?: string;
  /** Why they are not here, where they can be. */
  wait?: ReadWait;
  onRead: (pressed: boolean, wanted?: () => boolean) => void;
  onLate: () => void;
}) {
  const page = status === "failed" ? waitHook(wait) : status;
  const box = useRef<HTMLDivElement>(null);
  const late = useGroupLate(onLate);
  const near = useRef(false);
  const live = useRef({ status, onRead });
  live.current = { status, onRead };
  const rest = useRef(0);
  const ask = useCallback(() => {
    window.clearTimeout(rest.current);
    if (!near.current || live.current.status !== "idle") return;
    rest.current = window.setTimeout(() => {
      if (near.current && live.current.status === "idle") live.current.onRead(false, () => near.current);
    }, WAIT_REST_MS);
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new IntersectionObserver(
      (entries) => {
        near.current = entries[entries.length - 1].isIntersecting;
        ask();
      },
      { rootMargin: `${WAIT_AHEAD}px 0px` },
    );
    seen.observe(el);
    window.addEventListener("scroll", ask, { passive: true });
    return () => {
      near.current = false;
      seen.disconnect();
      window.clearTimeout(rest.current);
      window.removeEventListener("scroll", ask);
    };
  }, [ask]);
  useEffect(ask, [ask, status]);
  useLayoutEffect(() => {
    box.current?.dispatchEvent(new CustomEvent(GROUP_LIST_EVENT, { bubbles: true }));
  }, [page, count]);
  const n = (x: number) => x.toLocaleString("en-US");
  const events = range
    ? range[0] === range[1]
      ? `event ${n(range[0])}`
      : `events ${n(range[0])} to ${n(range[1])}`
    : `${n(count)} ${side ? `${side} ` : ""}${count === 1 ? "event" : "events"}`;
  return (
    <div
      ref={(el) => {
        box.current = el;
        return late(el);
      }}
      className="relative"
      style={{
        height: count * WAIT_ROW - TIMELINE_ROW_GAP,
      }}
      data-prov-exempt=""
      data-anatomy="L6.1"
      data-group-wait=""
      data-group-page={page}
      data-group-page-side={side}
      data-group-page-of={name}
      data-group-page-left={side ? count : undefined}
    >
      <p
        className="sticky z-10 px-5 py-5 text-center text-sm text-rb-500 sm:pl-[calc(var(--spine-x)+0.75rem)] sm:text-left"
        style={{ "--spine-x": SPINE_X, top: "calc(var(--pane-strip-h, 0px) + 1rem)" } as CSSProperties}
      >
        <span className="bg-[var(--spine-ground,var(--background))] px-2">
          {status === "failed" ? (
            <>
              <span role="status">
                {events.charAt(0).toUpperCase() + events.slice(1)}{" "}
                {wait && notYet(wait) ? "not read yet" : "did not load"}.{" "}
                {why ?? (wait && notYet(wait) ? <WaitWords wait={wait} /> : null)}
              </span>{" "}
              {why == null && <AskAgain wait={wait} ask={() => onRead(!isStepsPress())} />}
            </>
          ) : status === "idle" ? (
            <>
              {events.charAt(0).toUpperCase() + events.slice(1)} not loaded.{" "}
              <button
                type="button"
                onClick={() => onRead(!isStepsPress())}
                className={`${INPLACE_TEXT} rounded font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
              >
                Load
              </button>
            </>
          ) : (
            <span role="status">Loading {events}…</span>
          )}
        </span>
      </p>
    </div>
  );
}

/** A group's members by id, made once for each list of them. */
const membersIndex = new WeakMap<
  readonly BaseActivityEvent[],
  { times: Map<string, number>; at: Map<string, number> }
>();
function membersById(list: readonly BaseActivityEvent[]) {
  let got = membersIndex.get(list);
  if (!got) {
    got = { times: new Map(list.map((e) => [e.id, e.timestamp])), at: new Map(list.map((e, i) => [e.id, i])) };
    membersIndex.set(list, got);
  }
  return got;
}

/** What a member not drawn holds of its card. */
const memberWords = (e: BaseActivityEvent): string =>
  [
    e.actionLabel,
    ...new Set(e.flows.map((f) => f.tokenSymbol)),
    `${shortDate(e.timestamp)} ${shortDateYear(e.timestamp)}`,
  ].join(" ");

/** The members of a long group not read yet, at the end they stand at. */
function GroupPageRow({
  side,
  name,
  left,
  status,
  wait,
  onRead,
  onLate,
}: {
  side: "older" | "newer";
  /** Names these members to a step or a jump that needs them (group-list.ts). */
  name: string;
  left: number;
  status: "idle" | "reading" | "failed";
  wait?: ReadWait;
  /** `pressed`: by the reader; a step's press is the page's. */
  onRead: (pressed: boolean) => void;
  /** A step or a jump gave up waiting for them. */
  onLate: () => void;
}) {
  const page = status === "failed" ? waitHook(wait) : status;
  const row = useRef<HTMLParagraphElement>(null);
  const late = useGroupLate(onLate);
  // A step or a jump can wait for these members.
  useLayoutEffect(() => {
    row.current?.dispatchEvent(new CustomEvent(GROUP_LIST_EVENT, { bubbles: true }));
  }, [page, left]);
  return (
    <p
      ref={(el) => {
        row.current = el;
        return late(el);
      }}
      className="relative z-10 py-2 text-center text-sm text-rb-500 sm:pl-[calc(var(--spine-x)+0.75rem)] sm:text-left"
      style={{ "--spine-x": SPINE_X } as CSSProperties}
      data-prov-exempt=""
      data-anatomy="L6.1"
      data-group-page={page}
      data-group-page-side={side}
      data-group-page-of={name}
      data-group-page-left={left}
    >
      <span className="bg-[var(--spine-ground,var(--background))] px-2">
        {status === "reading" ? (
          <span role="status">Loading…</span>
        ) : status === "failed" && wait && notYet(wait) ? (
          <>
            <span role="status">
              <WaitWords wait={wait} words={rowWaitWords} />
            </span>{" "}
            <AskAgain wait={wait} ask={() => onRead(!isStepsPress())} />
          </>
        ) : (
          <button
            type="button"
            onClick={() => onRead(!isStepsPress())}
            className={`${INPLACE_TEXT} rounded font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
          >
            {status === "failed"
              ? "They did not load. Try again"
              : `Show more of the ${left.toLocaleString("en-US")} not shown`}
          </button>
        )}
      </span>
    </p>
  );
}

function ChainTruthTimelineBody({
  tl,
  renderCard,
  toolbarLeading = "replayed from chain",
  countTooltip,
  countDetail,
  displayItems = CHAIN_TRUTH_DISPLAY_ITEMS,
  emptyLabel,
  retryHistory,
  runs,
  folderRegister,
  notes,
  liveNotes,
  liveNotesPending,
  liveWindow: liveWindowFeature,
  footer,
  footerWhileMore,
  marksKey,
  notice,
  countNote,
  tooLong = false,
  landAt,
  boundary,
  loadOlder: loadOlderFeature,
  csvExportCeiling,
  persistKeyPrefix,
  eventPage,
  pinnedRead,
  pinnedNotFound,
  eventHref,
  closed,
  segments,
  placed,
  still,
  rowWords,
}: ChainTruthTimelineProps) {
  const liveWindow = featureOn(liveWindowFeature);
  const loadOlder = featureOn(loadOlderFeature);
  const { showMarketNotes, groupEvents, syncTimeline: syncChosen } = useTimelineDisplay();
  // The scroll chooses the event only beside a pane; where the event opens
  // over the page (a phone) the list is the free one, and the saved choice
  // waits for a wider window (ui-jobs 1199).
  const besidePane = useEventPaneState((s) => s.place === "side");
  const syncTimeline = syncChosen && besidePane;
  // A window widened back beside the pane brings the saved choice back on the
  // event chosen while the list was free, wherever its row now stands.
  // The last committed place, so a render thrown away or run twice reads the same.
  const wasBeside = useRef(besidePane);
  useEffect(() => {
    wasBeside.current = besidePane;
  }, [besidePane]);
  const widened = besidePane && !wasBeside.current;
  const activeRuns = runs;
  // The cut (lib/shared/flow-focus.ts): once the Lifetime flows chart's
  // "Sync to chart" is pressed, the list holds every event up to that
  // day's close. What goes is the list's top, so the rows keep their order
  // and move up by what was cut. With "Timeline follows the chart" on, the cut
  // is the chart's cursor wherever it goes (`timelineCut`, ui-jobs 305).
  const cut = useFlowFocusState((st) => timelineCut(st)?.endTs ?? null);
  const cutWord = useFlowFocusState((st) => timelineCut(st)?.word ?? null);
  const following = useFlowFocusState((st) => st.follow);
  const rewind = useMemo(() => (cut != null && cutWord != null ? { endTs: cut, word: cutWord } : null), [cut, cutWord]);
  // Where the cut falls on a day with no events of its own, the cut list
  // opens with a card for that moment (components/shared/flow-moment-card.tsx).
  const flowFocusValue = useFlowFocus();
  const focusModel = flowFocusValue?.model ?? null;
  const lifeModel = focusModel ?? flowFocusValue?.days ?? null;
  const focusEvents = flowFocusValue?.events;
  const moment = useMemo(
    () => (focusModel && focusEvents && cut != null ? flowMoment(focusModel, focusEvents, cut) : null),
    [focusModel, focusEvents, cut],
  );
  const allEvents = tl.displayedEvents;
  const events = useMemo(() => rewindEvents(allEvents, cut), [allEvents, cut]);
  const cutOff = allEvents.length - events.length;
  const [windowSize, setWindowSize] = useState(WINDOW_CHUNK);
  const nearHandle = useRef<NearRowsHandle>(null);
  // The rows drawn change as the page scrolls, which the timeline is not drawn
  // again for: the count is written to its root.
  const rootRef = useRef<HTMLDivElement>(null);
  const markDrawn = useCallback(
    (n: number) => rootRef.current?.setAttribute("data-timeline-rows-drawn", String(n)),
    [],
  );
  const nearHere = useRef(false);
  const folders = useFolderMembers();
  // A SERVED list arrives already grouped, so there is nothing to detect and
  // the run memo below is skipped. Both halves have to be present: a register
  // without served rows would have nothing to draw, and served rows without a
  // register would have no words for it.
  const servedRows = useMemo(
    () =>
      folderRegister && tl.displayedRows
        ? // The rows held are no answer to a filter whose read failed.
          tl.reach === "failed"
          ? []
          : rewindRows(
              tl.displayedRows,
              cut,
              (r) => (r.kind === "event" ? r.event.timestamp : r.folder.firstAt),
              cutOff,
            )
        : null,
    [folderRegister, tl.displayedRows, tl.reach, cut, cutOff],
  );
  // A FILTER OPENS WHAT IT SPLITS. A folder stands while any of its members
  // can pass, so a standing folder can hold members the filter admits beside
  // members it hides — four supplies among ninety-six transfers, or a day
  // inside a folder's span. Its header cannot be re-grained (rule 3: `byDay`
  // carries a day's COUNT and not its per-leg amounts), so it opens and its
  // members answer the filter row by row. A folder every member of which
  // passes stays shut: its header already describes exactly what the filter
  // admits. `matched` is the header's own answer
  // (lib/shared/timeline-folder-filter.ts).
  //
  // A date range opens the folders it cuts through, a month as a day or a
  // custom range: a group can straddle any of them (rails-ops decision 0039).
  // `useTimelineEvents` has already dropped every folder whose span misses
  // the range, so this is a few reads, through the queued, cached provider
  // (`lib/shared/folder-members.tsx`).
  const splitByFilter = (row: { folder: ServedFolder; matched: number | null }) => row.matched !== row.folder.count;
  // The count line's numerator counts those members too, and the header can
  // say how many only on one countable axis at a time. Where it cannot, the
  // members are READ — a folder outside the drawn window included, since the
  // line counts the whole list — through the same queued, cached provider,
  // and the line states a floor ("at least") until the last one lands.
  const unsettledFolders = useMemo(
    () =>
      servedRows
        ? servedRows.flatMap((row) => (row.kind === "folder" && row.matched === null ? [row.folder] : []))
        : [],
    [servedRows],
  );
  useEffect(() => {
    for (const folder of unsettledFolders) folders.open(folder);
  }, [unsettledFolders, folders]);
  // How this timeline picks a day (ui-jobs 764): where the Lifetime flows
  // chart draws with its cursor tied here, by the chart ("Sync to chart", the
  // cards' "View on chart") and no Date pill; elsewhere by the Date pill. Read
  // from what the chart draws, held back while the page's panel reads.
  const hydratedHere = useHydrated();
  const tieStore = useFlowsStore();
  const cursorDrawn = useFlowsStoreState((st) => st.cursor != null);
  const flowsStanding = useFlowsStoreState((st) => st.flows);
  // A panel still reading after DATES_WAIT_MS: the pill stands until a tie
  // takes over, so the page is never without both it and "Sync to chart".
  const [waitedOut, setWaitedOut] = useState(false);
  const holding = tieStore != null && !cursorDrawn && !waitedOut;
  useEffect(() => {
    if (!holding) return;
    const t = setTimeout(() => setWaitedOut(true), DATES_WAIT_MS);
    return () => clearTimeout(t);
  }, [holding]);
  const datesBy = timelineDates(
    tieStore ? { cursor: cursorDrawn ? true : null, flows: flowsStanding ?? null } : null,
    hydratedHere,
    waitedOut,
  );
  const chartTied = datesBy === "chart";
  const { setTimelineDates } = tl;
  useEffect(() => setTimelineDates(datesBy), [setTimelineDates, datesBy]);
  // A tie that drops once it stood (the chart's cursor gone) takes its cut
  // with it, in the store and in the address bar: no cut stands beside a
  // Date pill with no "Sync to chart".
  const lastDates = useRef<TimelineDates>(datesBy);
  useEffect(() => {
    if (tieDropped(lastDates.current, datesBy)) {
      if (tieStore?.get().rewind) tieStore.set({ rewind: null });
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has("to") && !url.searchParams.has("from")) {
          url.searchParams.delete("to");
          window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        }
      } catch {
        /* non-fatal: the stale param stays in the link */
      }
    }
    lastDates.current = datesBy;
  }, [datesBy, tieStore]);
  const toolbarTl = useMemo<TimelineEventsState>(() => {
    const pill = tl.datesAxis && datesBy === "pill";
    if (!servedRows || !tl.isFiltered || (tl.reach != null && tl.reach !== "loaded"))
      return pill === tl.datesAxis ? tl : { ...tl, datesAxis: pill };
    const { count, floor } = filteredEventCount(
      tl.filteredCount,
      servedRows.flatMap((row) => (row.kind === "folder" ? [{ folder: row.folder, matched: row.matched }] : [])),
      (folder) => {
        const state = folders.stateOf(folder.responseId);
        return state?.status === "ready" ? state.events : undefined;
      },
      tl.memberPasses,
    );
    return { ...tl, datesAxis: pill, filteredCount: count, filteredCountIsFloor: floor };
  }, [tl, servedRows, folders, datesBy]);

  // What a Size or Type filter searched on a page holding fewer events than
  // the history (L11, ui-jobs 752 and 753).
  const searched = still ? null : timelineSearched(toolbarTl);
  const refused = !still && (tooLong || placed?.tooLong === true);
  const notLoaded = refused ? TOO_LONG_NOT_LOADED : undefined;

  // The pill editors' draft count: the applied count's rule over an
  // unapplied view (ui-jobs 735), a floor while a folder it splits is unread.
  const countsOver = placed && tl.gapped && !placed.unfiltered ? placed.counts : null;
  const countDraft = useCallback(
    (view: TimelineAxesView) => {
      if (countsOver) {
        const { hiddenActions, hiddenAssets } = view;
        return countsOver(tl.dateRange).then((table) => {
          if (!table) throw new Error("no counts of the whole history");
          const count = table
            .filter((c) => !hiddenActions.has(c.action) && c.assets.some((a) => !hiddenAssets.has(a)))
            .reduce((n, c) => n + (tl.dateRange ? c.inSpan : c.count), 0);
          return { count, floor: false };
        });
      }
      const d = tl.draftView(view);
      return filteredEventCount(
        d.loose,
        d.folders,
        (folder) => {
          const state = folders.stateOf(folder.responseId);
          return state?.status === "ready" ? state.events : undefined;
        },
        d.passes,
      );
    },
    [tl, folders, countsOver],
  );

  // ── Share: pinned event mode + `?at=` landing ──────────────────────────
  // Lives here (not in useTimelineEvents) because both need `usePathname`
  // (the position's own path, with any trailing `/event/…` stripped) and the
  // rendered row DOM (the scroll/highlight/open-detail targets) — this is
  // already the one place that owns row rendering, and keeping the route
  // concern beside it means no family's page has to learn about either mode.
  const pathname = usePathname() ?? "";
  // The position's own path — right on the position page (a no-op strip
  // there) AND on the event page itself (strips the `/event/<id>` suffix),
  // so `EventShareProvider` below composes the same href shape everywhere.
  const positionPath = positionPathOf(pathname);
  const routeParams = useParams<{ eventId?: string | string[] }>();
  const rawEventId = Array.isArray(routeParams?.eventId) ? routeParams.eventId[0] : routeParams?.eventId;
  const landingId = useLandingEvent();
  const pinnedId = rawEventId != null && !landingId ? decodeEventId(rawEventId) : null;
  const chainId = useChainId();
  // The query params that are part of WHICH position this is, not view state:
  // Aave V3's `?market=` (Core vs Prime is a different account), Liquity V1's
  // `?epoch=` (a life), PWN's `?loan=`. A share href or a "View in timeline"
  // link that dropped one would land on a different subject. Read after mount
  // (not during render) so server and client agree on the first paint; the
  // href only has to be right by the time someone clicks copy.
  const [subjectQuery, setSubjectQuery] = useState("");
  useEffect(() => {
    try {
      setSubjectQuery(subjectQueryOf(window.location.search));
    } catch {
      setSubjectQuery("");
    }
  }, [pathname]);

  // A ring that fades in ~2s on the event a `?at=` landing scrolled to;
  // `prefers-reduced-motion` skips it entirely (see the landing effect).
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // The highlight's 2 s clear: a new landing's highlight restarts it, so an
  // earlier landing's clear never cuts a later one short.
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => cancelTimer(highlightTimer, TIMER_CLOCK), []);
  // The one event a `?at=` landing is still working to reveal/open/scroll to
  // — set once the id is found among `tl.sortedEvents` (revealEvent already
  // applied), cleared once the DOM row exists and has been acted on. Distinct
  // from pinned mode entirely: this only ever applies on the ordinary,
  // multi-event view.
  const [pendingLandingId, setPendingLandingId] = useState<string | null>(null);
  const [landingNotFoundId, setLandingNotFoundId] = useState<string | null>(null);
  const [landingFailedId, setLandingFailedId] = useState<string | null>(null);
  // A `?at=` target inside a collapsed run: the run's folder holding it opens
  // (`landingId` on the spec's render), and the DOM step below retries until
  // the member's card has mounted.
  const [landingRunMember, setLandingRunMember] = useState<string | null>(null);
  // Beside a pane, the event a link landed on inside a grouped run: that run
  // stands as its events until the reader sets the grouping.
  const [looseFor, setLooseFor] = useState<string | null>(null);
  const wasGrouped = useRef(groupEvents);
  useEffect(() => {
    if (wasGrouped.current !== groupEvents) {
      setLooseFor(null);
      setLandedFolderId(null);
    }
    wasGrouped.current = groupEvents;
  }, [groupEvents]);
  const [landingTries, setLandingTries] = useState(0);
  // Applied at most once per mount — a visitor toggling filters afterward
  // must not re-trigger the landing off a stale `at=` the hook already
  // dropped from the address bar.
  const appliedAtRef = useRef(false);
  /** The event of the address the page last landed on (`useLandingEvent`). */
  const landedRoute = useRef<string | null>(null);
  // The `at` id read off the URL, until it is either found among the served
  // events (→ `pendingLandingId`) or given up on (→ `landingNotFoundId`).
  const [landingWantedId, setLandingWantedId] = useState<string | null>(null);
  useEffect(() => {
    if (pinnedId || landingId || appliedAtRef.current) return;
    let raw: string | null;
    try {
      raw = new URLSearchParams(window.location.search).get("at");
    } catch {
      return;
    }
    if (!raw) return;
    appliedAtRef.current = true;
    setLandingWantedId(decodeEventId(raw));
  }, [pinnedId, landingId]);

  // The folder a `?at=` landing resolved its event key to — held open while
  // the landing runs, so the member card mounts and the DOM step below can
  // find it. Response-scoped, so it never leaves this component.
  const [landedFolderId, setLandedFolderId] = useState<string | null>(null);

  const startLanding = useCallback((id: string) => {
    setPendingLandingId(null);
    setLandingRunMember(null);
    setLandingNotFoundId(null);
    setLandingFailedId(null);
    setLandingTries(0);
    setLandedFolderId(null);
    setLandingWantedId(id);
  }, []);

  // The same landing, asked for in place by the page (`landAt`): each new one
  // starts from a clean landing state, a stalled earlier landing's target
  // included. Without `landAt` this never runs.
  const landSeq = landAt?.seq;
  const landId = landAt?.id;
  useEffect(() => {
    if (!landingId || landedRoute.current === landingId) return;
    landedRoute.current = landingId;
    startLanding(landingId);
  }, [landingId, startLanding]);
  // The landing a folder lookup was asked for: a lookup that answers after a
  // newer `landAt` is dropped. Without `landAt` it stays unset.
  const landSeqRef = useRef<number | undefined>(undefined);
  /** The event a list read by place was asked for. */
  const placedLanding = useRef<PlacedLanding | null>(null);
  useEffect(() => {
    if (pinnedId || landSeq == null || !landId) return;
    landSeqRef.current = landSeq;
    startLanding(landId);
  }, [pinnedId, landSeq, landId, startLanding]);

  // Second stage of the `?at=` landing: resolve the wanted id against
  // whatever is served now; re-runs as the served list grows.
  //
  // An id that is not among the served EVENTS is not necessarily missing: on
  // a grouped page it may sit inside a folder, whose members are not on the
  // page until someone asks. So the folder route is asked next, BY EVENT KEY
  // — the durable coordinate, and the reason every share href in the wild
  // keeps working unchanged. It answers with the folder of the current
  // response that holds the event, and its members in the same breath.
  useEffect(() => {
    if (!landingWantedId) return;
    const target = tl.sortedEvents.find((e) => e.id === landingWantedId);
    if (target) {
      // Un-hides the event's type/asset/counterparty and clears any date
      // range, without persisting the correction or writing it into the URL —
      // see `revealEvent`'s own doc for why.
      tl.revealEvent(target);
      setPendingLandingId(target.id);
      setLandingWantedId(null);
      return;
    }
    // Beside rows from another read, a history that failed cannot say the
    // event is not in it.
    if (retryHistory) {
      setLandingFailedId(landingWantedId);
      setLandingWantedId(null);
      return;
    }
    // A list read by place reads the rows round the event first, once.
    if (placed && placedLanding.current?.id !== landingWantedId) {
      const landing: PlacedLanding = { id: landingWantedId, read: false, at: null };
      placedLanding.current = landing;
      void placed.readEvent(landing.id).then((found) => {
        if (found === "failed") {
          setLandingWantedId((id) => (id === landing.id ? null : id));
          return setLandingFailedId(landing.id);
        }
        if (found) {
          /** The filters stop hiding it, and the list they leave is read round
           *  it (the effect on `placeKey`). */
          const show = (e: BaseActivityEvent | undefined) => {
            if (e && tl.placeFilter) {
              landing.at = e.timestamp;
              tl.revealEvent(e);
            } else landing.read = true;
            setLandingTries((n) => n + 1);
          };
          if (found !== "group") return show(found);
          if (!tl.placeFilter) return show(undefined);
          return void folders
            .resolveEventKey(landing.id)
            .then((id) => show(id ? folders.stateOf(id)?.events?.find((e) => e.id === landing.id) : undefined));
        }
        setLandingWantedId((id) => (id === landing.id ? null : id));
        setLandingNotFoundId(landing.id);
      });
      return;
    }
    // Nor is a filter's list the one to look in until it stands.
    if (placed && (!placedLanding.current?.read || tl.reach === "reading")) return;
    if (folders.enabled) {
      const wanted = landingWantedId;
      const seq = landSeqRef.current;
      setLandingWantedId(null);
      void folders.resolveEventKey(wanted).then((id) => {
        if (landSeqRef.current !== seq) return;
        // A refusal is a stated fact and the notice says the same thing it
        // says for any id this page has not served — the route distinguishes
        // "already its own row", "below the window" and "no such folder", and
        // none of those is a different sentence for the reader.
        if (!id) {
          if (folders.eventUnread(wanted)) setLandingFailedId(wanted);
          else setLandingNotFoundId(wanted);
          return;
        }
        setLandedFolderId(id);
        setPendingLandingId(wanted);
      });
      return;
    }
    setLandingNotFoundId(landingWantedId);
    setLandingWantedId(null);
    // `tl` is a fresh object every render; the effect keys on the served
    // list and is idempotent once the id has resolved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landingWantedId, tl.sortedEvents, tl.reach, folders.enabled, landingTries]);
  // Rows the page adds from another read (an account's e-mode changes)
  // can come after the event was given up on. The page lands on it then, while
  // the address still names it.
  useEffect(() => {
    if (!landingId || (landingNotFoundId !== landingId && landingFailedId !== landingId)) return;
    if (eventIdIn(window.location.pathname) !== landingId) return;
    if (tl.sortedEvents.some((e) => e.id === landingId)) startLanding(landingId);
  }, [landingId, landingNotFoundId, landingFailedId, tl.sortedEvents, startLanding]);
  // "Try again" that reads the history brings new rows, and the event is looked
  // for in them. Until they come it stays "could not be read".
  const unreadRows = useRef<BaseActivityEvent[] | null>(null);
  useEffect(() => {
    if (retryHistory) {
      unreadRows.current = tl.sortedEvents;
      if (landingNotFoundId) {
        setLandingFailedId(landingNotFoundId);
        setLandingNotFoundId(null);
      }
      return;
    }
    if (!unreadRows.current || unreadRows.current === tl.sortedEvents) return;
    unreadRows.current = null;
    if (landingFailedId) startLanding(landingFailedId);
  }, [retryHistory, tl.sortedEvents, landingNotFoundId, landingFailedId, startLanding]);
  const emptyWords = <EmptyHistory retry={retryHistory} label={emptyLabel} />;
  // A history that was not read cannot say the event is not in it, however the
  // landing ended.
  const landingWait = useEventWait(placed, landingFailedId ?? landingWantedId);
  const pinWait = useEventWait(placed, pinnedId);
  const unreadLanding = landingFailedId ?? (retryHistory ? landingNotFoundId : null);

  // Pinned mode: the route's id against the served list first. On a page that
  // serves folders, a member of one is not among the served events until
  // someone asks, so a miss is then put to the folder route by EVENT KEY — the
  // `?at=` landing's path above — and the card is drawn from the members it
  // answers with (TO-DO-ui-jobs §11: a SparkLend transfer_in inside a
  // 100-event folder read "not found" on its own event page). A pinned page
  // draws the one card, so the folder itself is not drawn.
  //
  // What neither path reaches is an event below the page's window: the
  // per-event reads are windowed like the position page (the aave family's
  // pass `recent: TIMELINE_WINDOW_ROWS`), and the folder route refuses a key
  // below the window. That is a stated miss and the notice says so. A page
  // read by place holds the rows round its event, and has no such miss.
  const pinnedServed = pinnedId ? tl.sortedEvents.find((e) => e.id === pinnedId) : undefined;
  // undefined: not asked yet, or in flight. null: the route refused the key.
  const [pinnedFolderId, setPinnedFolderId] = useState<FolderResponseId | null | undefined>(undefined);
  // The read for a row the page adds failed, and the reader's asks for it again.
  const [pinFailed, setPinFailed] = useState(false);
  const [pinTries, setPinTries] = useState(0);
  const pinAdded = pinnedId != null && placed?.adds(pinnedId) === true;
  const askFolderForPin = Boolean(pinnedId) && !pinnedServed && (folders.enabled || pinAdded);
  useEffect(() => {
    if (!askFolderForPin || !pinnedId) return;
    let live = true;
    setPinnedFolderId(undefined);
    setPinFailed(false);
    // A row the page adds is in no group: the rows round its date are read.
    const asked = pinAdded
      ? placed!.readEvent(pinnedId).then((found) => {
          if (found === "failed" && live) setPinFailed(true);
          return found && found !== "failed" ? undefined : null;
        })
      : folders.resolveEventKey(pinnedId);
    void asked.then((id) => {
      if (live) setPinnedFolderId(id);
    });
    return () => {
      live = false;
    };
    // `folders` is a fresh object whenever any folder's members land; the
    // question is keyed on the id and on whether the served list holds it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askFolderForPin, pinnedId, pinTries]);
  const pinnedFolder = pinnedFolderId ? folders.stateOf(pinnedFolderId) : undefined;
  const pinnedMemberIdx = pinnedFolder?.events?.findIndex((e) => e.id === pinnedId) ?? -1;
  const pinnedMember = pinnedMemberIdx >= 0 ? pinnedFolder?.events?.[pinnedMemberIdx] : undefined;
  const pinnedEvent = pinnedServed ?? pinnedMember;
  // A member keeps the number it has in the position's history: the folder's
  // own first ordinal plus its place in it, as an open folder numbers it.
  // An added row has none.
  const pinnedNumber = pinnedServed
    ? placed?.extras.has(pinnedServed.id)
      ? 0
      : tl.eventNumberOf(pinnedServed)
    : pinnedMember && pinnedFolder?.folder
      ? (pinnedFolder.pages?.ordinals[pinnedMemberIdx] ?? pinnedFolder.folder.ordinalFirst + pinnedMemberIdx)
      : 0;
  // The page reads a pinned event it had not loaded (`pinnedRead`): the
  // skeleton shows while the read runs, the notice where it failed.
  const pinnedPending = (askFolderForPin && pinnedFolderId === undefined) || pinnedRead === "loading";

  // Settle the displayed list into rows (`settleRunRows`, rails-ops decision
  // 0039): runs are found on the list before the date range and the cut, and
  // each group is then sliced to what the page shows. Without `activeRuns`
  // this is the identity mapping.
  const dateRange = tl.dateRange;
  const pane = useEventPane();
  const paneHere = pane != null;
  useEffect(() => {
    if (!pane) return;
    pane.choose = startLanding;
    return () => {
      pane.choose = () => {};
    };
  }, [pane, startLanding]);
  // The days the scrubber keeps at full strength under a filter.
  const found = useMemo(() => {
    if (!paneHere || !tl.isFiltered) return null;
    if (tl.daysOfMatches) return tl.daysOfMatches;
    if (!tl.matchesWhole) return "unread";
    return (
      matchDays({
        events: tl.displayedEvents,
        groups: tl.displayedRows?.flatMap((r) => (r.kind === "folder" ? [r] : [])) ?? [],
        axes: tl.folderAxes,
        membersOf: (folder) => wholeGroup(folders.stateOf(folder.responseId)),
        passes: tl.memberPasses,
      }) ?? "unread"
    );
  }, [paneHere, tl, folders]);
  // The same days again keep the set the bars drew.
  useLayoutEffect(() => {
    if (pane && !sameDays(pane.get().matches, found)) pane.set({ matches: found });
  }, [pane, found]);
  const scrubbed = useEventPaneState((s) => s.placeBy === "strip");
  const rows = useMemo<TimelineRow[]>(() => {
    // Beside a pane the grouping is a list of its own: the page keeps its place in it.
    if (servedRows) return paneHere ? [...servedRows] : servedRows;
    if (!activeRuns || activeRuns.length === 0) {
      return events.map((event, flatIdx) => ({ kind: "event", event, flatIdx }) as const);
    }
    const all = dateRange ? [...tl.visibleEvents].reverse() : allEvents;
    const inRange = (e: BaseActivityEvent) =>
      (cut == null || e.timestamp <= cut) &&
      (dateRange == null || (e.timestamp >= dateRange[0] && e.timestamp <= dateRange[1]));
    const settled = settleRunRows(all, activeRuns, inRange);
    if (!paneHere) return settled;
    return sealRuns(settled, groupEvents, looseFor);
  }, [events, allEvents, activeRuns, servedRows, dateRange, tl.visibleEvents, cut, paneHere, groupEvents, looseFor]);

  // Market notes, attached by anchor event id — OUTSIDE the rows.
  //
  // This is deliberately not a row kind. `rows` above is the one list every
  // count on the page is taken from ("Showing X of Y rows", the window, the
  // spine's first/last flags), so a note that entered it would move all of
  // them, and a fact about the market would start counting as an event of the
  // account's. Instead the notes stay in their own map and are rendered
  // alongside the row they anchor to, at the point of render.
  //
  // Computed regardless of `showMarketNotes`: Display offers the notes'
  // switch on a page that has any, whether they are showing or not.
  // "desc" is the page's one order now. The parameter stays on the function
  // because the MARKDOWN EXPORTS still render a life ascending, and a note has
  // to be placed the way the list around it reads.
  //
  // A date range keeps the notes that end inside it: a note from outside the
  // range would otherwise anchor to the nearest row in it.
  // The rewind keeps the notes that end by its cut, a live note none.
  const notesInView = useMemo(() => {
    if (!notes?.length) return NO_NOTES;
    const range = tl.dateRange;
    const byRange = range
      ? notes.filter((n) => !(n.to.timestamp > 0) || (n.to.timestamp >= range[0] && n.to.timestamp <= range[1]))
      : notes;
    return cut == null ? byRange : byRange.filter((n) => !n.live && n.to.timestamp > 0 && n.to.timestamp <= cut);
  }, [notes, tl.dateRange, cut]);
  const anchored = useMemo(
    () => (notesInView.length ? anchorMarketNotes(notesInView, events, "desc") : NO_ANCHORS),
    [notesInView, events],
  );
  /** The notes newer than every row a filter left standing, or every note
   *  when the filter left none. A marker stays when a filter hides the
   *  events either side of it (item 118), so these stand in the head slot,
   *  above the newest row, newest first. Bounded by the newest event the page
   *  holds, so a note past the loaded rows never lands here. */
  const headNotes = useMemo(() => {
    if (!notesInView.length) return NO_NOTES;
    const placed = new Set<string>();
    for (const list of anchored.values()) for (const n of list) placed.add(n.id);
    const newest = tl.sortedEvents.length ? tl.sortedEvents[tl.sortedEvents.length - 1].blockNumber : -Infinity;
    const out = notesInView.filter((n) => !placed.has(n.id) && n.to.block <= newest);
    return out.length ? out.sort((a, b) => b.to.block - a.to.block) : NO_NOTES;
  }, [notesInView, anchored, tl.sortedEvents]);

  /** The notes the history holds in this view, whatever the notes switch
   *  says: every anchored note, every head note and, unrewound, every live
   *  one. A change one of them states takes no row (ui-jobs 449). */
  const notesHeld = useMemo(() => {
    const out: MarketNote[] = [...headNotes];
    for (const list of anchored.values()) out.push(...list);
    if (cut == null && liveNotes) out.push(...liveNotes.filter(liveNoteStated));
    return out;
  }, [anchored, headNotes, liveNotes, cut]);

  /** The protocol's changes inside the life (ui-jobs 448): the list the
   *  Lifetime flows events row draws as its diamonds, from the same model,
   *  placed as the notes are, less those a held note states (`stated`, each
   *  with that note's id). Outside the notes switch: the diamonds stand
   *  whatever it says. */
  const { changesInView, statedChanges } = useMemo(() => {
    const all = protocolChangeNotes(lifeChanges(lifeModel, utcDay(Date.now() / 1000)));
    if (all.length === 0) return { changesInView: NO_CHANGES, statedChanges: NO_STATED };
    const range = tl.dateRange;
    const inView = all.filter(
      (n) =>
        (range == null || (n.to.timestamp >= range[0] && n.to.timestamp <= range[1])) &&
        (cut == null || n.to.timestamp <= cut),
    );
    const rows: ProtocolChangeNote[] = [];
    const stated: { block: number; noteId: string }[] = [];
    for (const n of inView) {
      const note = statingNote(n.change, notesHeld);
      if (note) stated.push({ block: n.to.block, noteId: note.id });
      else rows.push(n);
    }
    return {
      changesInView: rows.length ? rows : NO_CHANGES,
      statedChanges: stated.length ? stated : NO_STATED,
    };
  }, [lifeModel, tl.dateRange, cut, notesHeld]);
  const changesAnchored = useMemo(
    () => (changesInView.length ? anchorMarketNotes(changesInView, events, "desc") : NO_CHANGE_ANCHORS),
    [changesInView, events],
  );
  /** The changes newer than every row standing: in the head slot, newest first. */
  const headChanges = useMemo(() => {
    if (!changesInView.length) return NO_CHANGES;
    const placed = new Set<string>();
    for (const list of changesAnchored.values()) for (const n of list) placed.add(n.id);
    const out = changesInView.filter((n) => !placed.has(n.id));
    return out.length ? byBlockDesc(out) : NO_CHANGES;
  }, [changesInView, changesAnchored]);
  /** The changes the page places, for a machine: how many
   *  (`data-protocol-changes`) and their blocks (`data-protocol-change-blocks`),
   *  the drawn window's and the rest alike; and the changes a note states
   *  instead, as `block@noteId` (`data-protocol-change-stated`). */
  const placedChanges = useMemo(() => {
    const all = [...headChanges];
    for (const list of changesAnchored.values()) all.push(...list);
    return {
      count: all.length,
      blocks: [...new Set(all.map((n) => n.to.block))].sort((a, b) => a - b).join(","),
      stated: statedChanges.map((c) => `${c.block}@${c.noteId}`).join(","),
    };
  }, [changesAnchored, headChanges, statedChanges]);

  /** How many notes the page places: every anchored note, every head note
   *  and every live one. Stated on the root for a machine
   *  (`data-market-notes`); Display offers the notes' items when it is not
   *  zero. */
  const marketNoteCount = useMemo(() => {
    let n = (liveNotes?.length ?? 0) + headNotes.length;
    for (const list of anchored.values()) n += list.length;
    return n;
  }, [anchored, headNotes, liveNotes]);

  // The head slot: rendered above the newest row, which is the top of the
  // list. It holds two classes of pinned row — the live WINDOW (`liveWindow`,
  // topmost, and no business of the notes toggle) and the live NOTES, the
  // latter split into "rows" (once settled) and "skeleton" (their read still
  // in flight) so the two never show at once. Whatever stands highest there
  // takes the spine's lead-in dot, and every other claim on it is suppressed
  // below, so no two rows draw it.
  // A rewound list ends at its cut, so it holds no live notes.
  const liveRowsShown = showMarketNotes && cut == null ? (liveNotes ?? NO_NOTES) : NO_NOTES;
  /** Two or more live notes stand as one card (`liveNoteGroup`); one keeps
   *  its own row. */
  const liveGroup = useMemo(() => liveNoteGroup(liveRowsShown), [liveRowsShown]);
  /** Everything in the head slot's note stack: the live notes (as one group
   *  where there are several), then the historical notes a filter left above
   *  the newest row. */
  const topNotes = useMemo<GapItem[]>(() => {
    const live: GapItem[] = liveGroup ? [liveGroup, ...liveRowsShown.filter((n) => !n.live)] : liveRowsShown;
    const shownHead = !showMarketNotes ? NO_NOTES : headNotes;
    if (shownHead.length === 0 && headChanges.length === 0) return live;
    return [...live, ...byBlockDesc<MarketNote | ProtocolChangeNote>([...shownHead, ...headChanges])];
  }, [showMarketNotes, headNotes, headChanges, liveRowsShown, liveGroup]);
  const liveSlotAtTop = topNotes.length > 0;
  /** The live WINDOW's own occupancy of the head slot — read off the prop, not
   *  off `showMarketNotes`: it is not a market note, so putting the notes away
   *  leaves it standing (see the prop). It draws above the live notes, so when
   *  both are there this is the row the spine's lead-in dot belongs to. */
  const liveWindowAtTop = !!liveWindow && cut == null;

  // The boundary card. A page that trims its own list passes one; the window
  // arm's is derived from the opening balance here, with the position at the
  // cut read off the OLDEST SERVED row's own before-figures (`sortedEvents[0]`
  // — ascending, so index 0 is the oldest). A prop wins over the derivation
  // so a page can never get two.
  const windowBoundary = useMemo(
    () => boundaryFromWindow(tl.historyWindow, tl.servedEventCount, boundaryStateFromOldestRow(tl.sortedEvents[0])),
    [tl.historyWindow, tl.sortedEvents],
  );
  const effectiveBoundary = placed ? null : boundary === undefined ? windowBoundary : boundary;
  const notFoundWords =
    notLoaded ?? (effectiveBoundary || (!placed && tl.olderCount > 0) ? notInNewest(tl.servedEventCount) : undefined);
  // The download is offered only where the export exists and can be whole:
  // the total must be known (a window's opening balance in hand) and within
  // the arm's one-answer ceiling.
  const csvExport =
    csvExportCeiling !== undefined &&
    wholeHistoryExportable(lifetimeFiguresKnown(tl.historyWindow) ? tl.totalCount : null, csvExportCeiling);
  // The cut's own glyph is `boundaryAtBottom`, declared further down where
  // `hasMore` is: the omitted events are older than every drawn row, and the
  // older end of a newest-first list is its bottom.

  // Second half of the `?at=` landing (see the effect above): once
  // `revealEvent` has made the target visible, find it in `rows`, grow the
  // render window if it is a windowed prefix's job to reveal it, then — once
  // its wrapper row is actually in the DOM — open its detail panel, scroll it
  // into view (centered) and give it the fade highlight. A target inside a
  // COLLAPSED run has no row until its folder opens: the effect
  // opens that folder and looks again.
  useEffect(() => {
    if (!pendingLandingId) return;
    const idx = rows.findIndex((r) => {
      if (r.kind === "event") return r.event.id === pendingLandingId;
      if (r.kind === "run") return r.events.some((e) => e.id === pendingLandingId);
      // A served folder holds its members by coordinate, not on the page —
      // the resolve step above named which folder holds this event.
      return r.folder.responseId === landedFolderId;
    });
    if (idx === -1) return;
    if (nearHandle.current?.isDrawn(idx) === false && nearHere.current) {
      nearHandle.current.draw(idx);
      const t = setTimeout(() => setLandingTries((n) => n + 1), 50);
      return () => clearTimeout(t);
    }
    if (!nearHere.current && idx >= windowSize) {
      setWindowSize(Math.min(rows.length, idx + 1));
      return;
    }
    const el = document.getElementById(`event-${pendingLandingId}`);
    if (!el) {
      // Inside a collapsed run the member mounts once its folder opens: name
      // it to the run, then look again (bounded, ~5 s). A group's member
      // window draws down to the event on the next commit, so a served
      // folder's member is looked for again the same way.
      const row = rows[idx];
      if (row.kind === "event" || landingTries > 50) return;
      if (row.kind === "run") {
        if (row.sealed) setLooseFor(pendingLandingId);
        else setLandingRunMember(pendingLandingId);
      }
      const t = setTimeout(() => setLandingTries((n) => n + 1), 100);
      return () => clearTimeout(t);
    }
    if (!pane) clickToOpenIfClosed(pendingLandingId);
    let reduced = false;
    try {
      reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      /* matchMedia unavailable — treat as no preference */
    }
    if (pane) {
      pane.land(pendingLandingId);
      pane.set({ landed: pendingLandingId });
    } else el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    // The page above the timeline is still settling on a live landing — the
    // position card's chain-state reads and market tables land after this
    // scroll and grow it, pushing the target back under the fold (Aave V3
    // and Maple measured ~100px below a 900px viewport). Keep the target
    // centred while the document's height is still changing, for a short
    // window, and stop the moment the reader scrolls themselves.
    if (!pane) keepCentred(el, reduced);
    if (!reduced) {
      setHighlightId(pendingLandingId);
      restartTimer(highlightTimer, () => setHighlightId(null), 2000, TIMER_CLOCK);
    }
    setPendingLandingId(null);
    // `at` is read-only and dropped once applied — see useTimelineEvents.ts's
    // header on the same rule for the view-state params it owns.
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("at");
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, "", next);
    } catch {
      /* non-fatal — the event stays revealed either way */
    }
    // `folders` is in the deps because a landing inside a served folder has
    // to re-run once the members mount: the row exists before the card does.
    // `pane` is in them because its provider hands it over after the first
    // commit.
  }, [pendingLandingId, rows, windowSize, landedFolderId, folders, landingTries, pane]);

  // Any filter/sort/date change produces a fresh `displayedEvents` reference —
  // reset the window to the top so the user sees the head of the new list.
  // Beside a pane the rows drawn stay, so the page can keep its date.
  useEffect(() => {
    if (!paneHere) setWindowSize(WINDOW_CHUNK);
    // The width crossing the pane's is no new list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  // The cut's other half. "Sync to chart" (and the chip's text) brings
  // the list's top event (the cut day's last, or the last before it) into
  // view and flashes its header; the card stays open or closed as the
  // visitor left it. Where the page holds another month (a served,
  // month-navigated page) it reads the cut's month, and a line says so;
  // where a filter leaves the cut list empty the filters stay and the empty
  // list says it (Miles, 1 Oct 2026). A tied timeline has no Date pill
  // (`chartTied`): the cut is how it is navigated by day, and the address bar
  // carries it (`useRewindParam`). Every other keeps the Date pill and
  // `?from=&to=`.
  const focusStore = useFlowFocus()?.store ?? null;
  // Beside a pane the list stays whole and follows by selection: no cut and
  // no "Sync to chart" (event-pane.tsx).
  const filtersSlot = useEventPaneState((s) => s.slots.filters);
  useRewindParam(chartTied && !pane ? focusStore : null);
  useFollowPreference(chartTied && !pane ? focusStore : null);
  useEffect(() => {
    if (pane && focusStore) focusStore.set({ follow: false, rewind: null });
  }, [pane, focusStore]);
  const go = useFlowFocusState((st) => st.go);
  const [rewindNote, setRewindNote] = useState<string | null>(null);
  /** The month this code asked the page to read, and the cut it read for. */
  const askedMonth = useRef<number | null>(null);
  const askedCut = useRef<number | null>(null);
  // A month the Date pill's grid read, or is reading, as a segment goes
  // when the chart ties, since the pill that would clear it goes too; a month
  // the cut asked for stays.
  useEffect(() => {
    if (
      segments &&
      resetMonthOnTie({
        tied: chartTied,
        month: segments.month,
        loading: segments.loading,
        askedByCut: askedMonth.current != null,
      })
    )
      segments.onReset?.();
    // Only the tie's arrival; `segments` is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartTied]);
  // The chip's × releases the cut; while the timeline follows the chart it
  // also stops following, which leaves the list whole where the chart stands.
  const syncRef = useRef<HTMLButtonElement>(null);
  const releaseRewind = useCallback(() => {
    if (!focusStore) return;
    const st = focusStore.get();
    if (st.follow) focusStore.set({ follow: false });
    if (st.rewind) focusStore.set({ rewind: null });
  }, [focusStore]);
  // "Sync to chart" stands beside Display where the page's Lifetime flows
  // chart is drawn, its cursor the one the timeline syncs to. A press cuts the
  // timeline at the cursor; a second press while that cut stands locks it to
  // the cursor ("Follows chart"); a press then unlocks, the cut kept.
  const inSync = useFlowFocusState(
    // Beside a pane there is no such button, and the cursor moves with every
    // row: read here it would redraw the list.
    (st) => !pane && st.cursor != null && (st.cursor.live ? st.rewind == null : st.rewind?.endTs === st.cursor.endTs),
  );
  const [justSynced, setJustSynced] = useState(false);
  useEffect(() => {
    if (!inSync) setJustSynced(false);
  }, [inSync]);
  const synced = justSynced && inSync;
  const followToggle =
    focusStore && chartTied && !pane ? (
      <SyncChartButton
        buttonRef={syncRef}
        state={following ? "follow" : synced ? "synced" : "off"}
        onPress={() => {
          const st = focusStore.get();
          // Unlocking keeps the cut where the cursor stands, however it got
          // there.
          if (st.follow) {
            focusStore.set({ follow: false, rewind: timelineCut(st) });
            setJustSynced(true);
          } else if (synced) focusStore.set({ follow: true });
          else if (st.cursor) {
            focusStore.set({ rewind: st.cursor.live ? null : { endTs: st.cursor.endTs, word: st.cursor.word } });
            setJustSynced(true);
          }
        }}
      />
    ) : null;
  /** The list a cut emptied (ui-jobs 232): what the cut hides and how to
   *  reach it, in place of the label for a history with no events. */
  /** A month read the index did not answer: one line with a Retry, above the
   *  rows the page still holds or in place of the empty label (ui-jobs 275). */
  const segmentNotice: ReactNode =
    segments?.failed != null ? <IndexNotice className="" onRetry={segments.onRetry ?? undefined} /> : null;
  const cutEmptyState = (cutTs: number, word: string): ReactNode => {
    const topDay = segments ? newestLifeDayBefore(segments.lifeDays, cutTs) : null;
    if (segments && topDay == null) return `No events on or before ${word}.`;
    if (segments?.loading != null) return `Loading events to ${word}…`;
    // A page with no month read (Liquity V2's newest rows, Aave V4's newest
    // window): its older rows through `loadOlder` where it has one, else the
    // oldest day it holds (TO-DO-ui-jobs §141, 762).
    if (!segments) {
      const oldest = tl.sortedEvents[0]?.timestamp;
      const w = cutUnloadedWords({
        word,
        oldest: oldest != null ? `${shortDate(oldest)} ${shortDateYear(oldest)}` : null,
        loadOlder: loadOlder?.state ?? null,
        whole: boundary == null,
      });
      if (!w.load || !loadOlder) return w.text;
      return (
        <>
          {w.text}{" "}
          {w.load === "loading" ? (
            <span className="text-rb-500">Loading the older events…</span>
          ) : (
            <button
              type="button"
              data-timeline-empty-load-older=""
              onClick={loadOlder.load}
              className="cursor-pointer text-teal-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-teal-400"
            >
              {w.load === "failed" ? "They did not load. Try again" : "Load the older events"}
            </button>
          )}
        </>
      );
    }
    return (
      <>
        No loaded events on or before {word}.{" "}
        <button
          type="button"
          data-timeline-empty-load=""
          onClick={() => segments.onPick(monthIdxOf(topDay!), cutTs)}
          className="cursor-pointer text-teal-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-teal-400"
        >
          Load events to {word}
        </button>
      </>
    );
  };
  /** The last "go" not yet answered by a card brought into view: a cut whose
   *  month is still loading scrolls once its rows land. */
  const pendingGo = useRef(0);
  /** The cut last seen, and whether its top card flashes once it first comes
   *  into view: "Sync to chart" cuts and leaves the page where it is (Miles, 1 Oct
   *  2026), so the flash waits for the visitor to scroll to the card. */
  const lastRewindKey = useRef<string | null>(null);
  const watchTop = useRef(false);
  /** The top row, looked for in the page: its day's mark, a folder holding it
   *  opened first, a run opened by its header. */
  const [seek, setSeek] = useState<{
    day: number;
    n: number;
    folderId: string | null;
    runId: string | null;
    /** "scroll": into view, flashing (the chip's text); "watch": flash once
     *  it comes into view ("Sync to chart"); "none": open it only. */
    mode: "scroll" | "watch" | "none";
  } | null>(null);
  const [flash, setFlash] = useState<{ id: string; n: number } | null>(null);
  const flashId = flash?.id ?? null;
  /** The folder the rewind's top lies in; it stays open. */
  const [revealFolderId, setRevealFolderId] = useState<string | null>(null);
  const seekTop = useCallback(
    (mode: "scroll" | "watch" | "none", n: number) => {
      const row = rows[0];
      if (!row) return;
      const top =
        row.kind === "event"
          ? row.event.timestamp
          : row.kind === "folder"
            ? Math.min(row.folder.lastAt, cut ?? Infinity)
            : Math.max(...row.events.map((e) => e.timestamp));
      if (row.kind === "folder") setRevealFolderId(row.folder.responseId);
      setSeek({
        day: utcDay(top),
        n,
        folderId: row.kind === "folder" ? row.folder.responseId : null,
        runId: row.kind === "run" && !row.spec.asOneEvent ? row.events[0].id : null,
        mode,
      });
    },
    [rows, cut],
  );
  // The rewind moved: its month read, its top opened.
  const rewindKey = rewind ? `${rewind.endTs}` : null;
  const topKey = rows[0]
    ? rows[0].kind === "event"
      ? rows[0].event.id
      : rows[0].kind === "folder"
        ? rows[0].folder.responseId
        : rows[0].events[0].id
    : null;
  useEffect(() => {
    // A new cut states its own line: one the last cut left would name the
    // wrong day.
    if (rewindKey !== lastRewindKey.current) {
      lastRewindKey.current = rewindKey;
      setRewindNote(null);
      // The flash is for the button's one-shot cut: a cut that follows the
      // cursor moves with each step and rings nothing.
      watchTop.current = rewindKey != null && !following;
    }
    if (rewindKey == null) {
      // Cleared: a month the cut read goes back to the rows the page
      // opened with.
      if (askedMonth.current != null && segments?.month === askedMonth.current) segments.onReset?.();
      askedMonth.current = null;
      askedCut.current = null;
      pendingGo.current = 0;
      return;
    }
    if (segments?.loading != null) return;
    if (cut != null) {
      const words = rewind?.word ?? "";
      const d = new Date(cut * 1000);
      const cutMonth = d.getUTCFullYear() * 12 + d.getUTCMonth();
      const oldestHeld = tl.sortedEvents[0]?.timestamp ?? Infinity;
      // The month to read is the one holding the cut's top: the newest day
      // with an event on or before the cut, which can sit in an earlier month.
      const topDay = segments ? newestLifeDayBefore(segments.lifeDays, cut) : null;
      const topMonth = topDay != null ? monthIdxOf(topDay) : cutMonth;
      // A month the page holds only the newest days of can still miss the
      // cut's top (ui-jobs 232): read up to the cut, once per cut.
      const heldShort = topDay != null && oldestHeld > cut && askedCut.current !== cut;
      // A month whose read failed waits for the notice's Retry: asking again
      // on every settle would repeat a refused read in a loop.
      if (
        segments &&
        segments.failed !== topMonth &&
        ((segments.month != null && segments.month !== topMonth) || heldShort)
      ) {
        askedMonth.current = topMonth;
        askedCut.current = cut;
        segments.onPick(topMonth, cut);
        setRewindNote(
          topMonth === cutMonth
            ? `The timeline now shows the month of ${words}.`
            : `The timeline now shows ${monthLabel(topMonth)}, the last month with events before ${words}.`,
        );
        return;
      }
      // A filter that leaves the cut list empty stands: the list says so in
      // one line and the pills undo it. The top waits, its watch or scroll
      // still armed, for the row a pill's × brings back.
      if (rows.length === 0 && tl.isFiltered) return;
    }
    // Draw from the top, where the cut list starts. A cut that follows the
    // cursor keeps what is drawn, so the page stays where it is.
    if (!following) setWindowSize(WINDOW_CHUNK);
    const mode = pendingGo.current > 0 ? "scroll" : watchTop.current ? "watch" : "none";
    watchTop.current = false;
    seekTop(mode, pendingGo.current);
    // `tl`, `segments` and `seekTop` are read at the moment the rewind or the
    // top row changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rewindKey, topKey, segments?.loading]);
  // The chip's text brings the cut's top into view.
  const wentTo = useRef(go);
  useEffect(() => {
    if (wentTo.current === go) return;
    wentTo.current = go;
    pendingGo.current = go;
    // A cut whose month is still being read scrolls once it lands (the
    // effect above).
    if (segments?.loading != null || (askedMonth.current != null && segments?.month !== askedMonth.current)) return;
    seekTop("scroll", go);
    // `segments` is read at the moment of the press.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, seekTop]);
  // The mark is in the page once its row is drawn, a folder's once its
  // members are read, a run's once it is open: look for it until it is. The
  // moment's card, where the cut has one, is the top.
  const hasMoment = moment != null;
  /** The button's watch for its top card; a new seek or cut replaces it. */
  const watcher = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    watcher.current?.disconnect();
    watcher.current = null;
  }, [rewindKey]);
  useEffect(() => () => watcher.current?.disconnect(), []);
  useEffect(() => {
    if (!seek) return;
    const { day, n, runId, mode } = seek;
    watcher.current?.disconnect();
    watcher.current = null;
    let tries = 0;
    let runOpened = false;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const bring = (el: HTMLElement) =>
      // 16px of air above the card, so its ring shows whole.
      window.setTimeout(
        () =>
          window.scrollTo({
            top: el.getBoundingClientRect().top + window.scrollY - 16,
            behavior: reduced ? "auto" : "smooth",
          }),
        60,
      );
    /** "Sync to chart": the header flashes once the card is half in view. */
    const watch = (el: HTMLElement, id: string) => {
      const seen = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          seen.disconnect();
          setFlash({ id, n });
        },
        { threshold: 0.5 },
      );
      seen.observe(el);
      watcher.current = seen;
    };
    const answer = (el: HTMLElement, id: string) => {
      if (mode === "scroll") {
        pendingGo.current = 0;
        setFlash({ id, n });
        bring(el);
      } else if (mode === "watch") watch(el, id);
    };
    const find = () => {
      tries++;
      const top = hasMoment ? document.querySelector<HTMLElement>("[data-flow-moment]") : null;
      const mark = top ? null : document.querySelector<HTMLElement>(`[data-flow-day-mark="${day}"]`);
      const card = top ?? mark?.closest<HTMLElement>("[data-event-id]");
      const id = top ? MOMENT_FLASH : card?.dataset.eventId;
      if (card && id) {
        window.clearInterval(timer);
        setSeek(null);
        answer(card, id);
        return;
      }
      if (runId && !runOpened) {
        runOpened = true;
        // A closed group opens from its ⋮; the rewind asks the frame directly.
        document
          .querySelector<HTMLElement>(`[data-flow-run="${runId}"] [data-group-frame="closed"]`)
          ?.dispatchEvent(new Event("group-open"));
      }
      if (tries >= 50) {
        // No mark (its last event filtered out): the day's newest drawn
        // event, or its folder, comes into view.
        window.clearInterval(timer);
        setSeek(null);
        const last = events.find((e) => utcDay(e.timestamp) === day);
        if (mode === "scroll") pendingGo.current = 0;
        const el = last
          ? document.getElementById(`event-${last.id}`)
          : seek.folderId
            ? document.querySelector<HTMLElement>(`[data-flow-folder="${seek.folderId}"]`)
            : null;
        if (el && mode === "scroll") bring(el);
      }
    };
    const timer = window.setInterval(find, 100);
    find();
    // A watch outlives its seek, until the card is seen or the cut moves.
    return () => window.clearInterval(timer);
    // `events` and `hasMoment` are read when the mark is looked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek]);
  useEffect(() => {
    if (!flash) return;
    const off = window.setTimeout(() => setFlash(null), 2000);
    return () => window.clearTimeout(off);
  }, [flash]);

  /** A card's number: an added row has none. */
  const shownNumber = (e: BaseActivityEvent) =>
    placed?.extras.has(e.id) ? undefined : tl.eventNumberOf(e) || undefined;
  const numberSpan = (list: readonly BaseActivityEvent[]) => {
    const ns = list.map((e) => tl.eventNumberOf(e));
    return { lo: Math.min(...ns), hi: Math.max(...ns) };
  };
  /** The numbers of a row's events in the whole history. */
  const numbersOf = (row: TimelineRow) =>
    row.kind === "event"
      ? numberSpan([row.event])
      : row.kind === "run"
        ? numberSpan(row.events)
        : { lo: row.folder.ordinalFirst, hi: row.folder.ordinalLast };
  /** A row's numbers as the list's gaps count them: among the matches, where
   *  the rows were read under a filter. */
  const listNumbersOf = (row: TimelineRow) =>
    (row.kind !== "run" &&
      placed?.ranks?.get(row.kind === "event" ? row.event.id : (row.folder.responseId as string))) ||
    numbersOf(row);
  /** The gaps over each row, and under the last (at `rows.length`). */
  const gapsOver = new Map<number, PlaceGap[]>();
  if (placed && tl.reach !== "failed") {
    let i = 0;
    for (const g of placed.gaps) {
      while (i < rows.length && listNumbersOf(rows[i]).lo > g.hi) i++;
      gapsOver.set(i, [...(gapsOver.get(i) ?? []), g]);
    }
  }
  // A filter over the rows held alone leaves few of them, which would bring
  // every gap near at once.
  const gapRows = (list: PlaceGap[] | undefined) =>
    placed && list
      ? list.map((g) => (
          <TimelineGapRow
            key={`gap ${g.lo}`}
            gap={g}
            placed={placed}
            auto={tl.reach !== "loaded" && tl.reach !== "reading" && !still && !placed.tooLong}
          />
        ))
      : null;
  const filterFailed =
    placed?.filterWait && notYet(placed.filterWait) ? (
      <span data-timeline-filter-failed="">
        <WaitLine wait={placed.filterWait} ask={placed.retryFilter}>
          The filtered events are not read yet.
        </WaitLine>
      </span>
    ) : (
      <span role="status" data-timeline-filter-failed="">
        The filtered events did not load.{" "}
        <button
          type="button"
          onClick={placed?.retryFilter}
          className={`${INPLACE_TEXT} rounded font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
        >
          Try again
        </button>
      </span>
    );
  useLayoutEffect(() => {
    if (!placed) return;
    const { beforeRows } = placed;
    beforeRows.current = () => nearHandle.current?.hold();
    return () => {
      beforeRows.current = null;
    };
  }, [placed]);
  // A list with gaps is read again as the filters change, round the date chosen
  // and the rows in the window.
  const { placeFilter } = tl;
  const narrow = placed?.narrow;
  const [filtersOpen, setFiltersOpen] = useState(false);
  useFilterRead(
    placed,
    placeFilter,
    filtersOpen,
    () => {
      if (!narrow) return;
      const today = Math.floor(Date.now() / 1000);
      const chosen = pane?.glide().day != null ? pane.get().at : null;
      const first = nearHandle.current?.first() ?? 0;
      const shown = first > 0 && rows[first] ? rowSpan(rows[first]).top : today;
      if (readRoundLanding(narrow, placeFilter, placedLanding.current, () => setLandingTries((n) => n + 1))) return;
      void narrow(placeFilter, chosen ? [chosen.to, shown] : [shown]);
    },
    landingTries,
  );
  useEffect(() => {
    pane?.set({ total: tl.totalCount, synced: syncTimeline });
  }, [pane, tl.totalCount, syncTimeline]);

  // Beside a pane a row chosen, or with "Sync timeline" on the list's scroll,
  // is the page's date (pane-select.tsx, pane-scroll.tsx).
  const byScroll = syncTimeline || pane?.still === true;
  const near = useHydrated() && pane != null && !byScroll && (placed != null || rows.length >= NEAR_FROM);
  nearHere.current = near;
  const paneRows: Parameters<typeof usePaneSelect<(typeof rows)[number]>>[0] = {
    rows: pane ? rows : NO_ROWS,
    rowAnchor: (row) => {
      const { top, bottom } = rowSpan(row);
      const ids = row.kind === "event" ? [row.event.id] : row.kind === "run" ? row.events.map((e) => e.id) : NO_IDS;
      const placeOf = (e: BaseActivityEvent) => {
        const n = tl.eventNumberOf(e);
        return {
          lo: n,
          hi: n,
          ...(placed?.extras.has(e.id) ? { uncounted: true as const } : {}),
          tx: e.txHash || null,
          ts: e.timestamp,
          block: e.blockNumber,
          href: shareHrefFor(e.id),
          from: e.timestamp,
          to: e.timestamp,
        };
      };
      const several = { tx: null, ts: null, block: null, href: null, from: bottom, to: top };
      const place =
        row.kind === "event"
          ? placeOf(row.event)
          : row.kind === "run"
            ? { ...numberSpan(row.events), ...several }
            : { lo: row.folder.ordinalFirst, hi: row.folder.ordinalFirst + row.folder.count - 1, ...several };
      if (row.kind === "event")
        return { top, bottom, ids, place, find: () => document.getElementById(`event-${row.event.id}`) };
      // One transaction drawn as one card: its row stands as its first event's.
      if (row.kind === "run" && row.spec.asOneEvent) {
        const lead = row.events[0];
        return {
          top,
          bottom,
          ids,
          place: { ...placeOf(lead), ...numberSpan(row.events) },
          find: () => document.getElementById(`event-${lead.id}`),
        };
      }
      const sel =
        row.kind === "run"
          ? `[data-flow-run="${CSS.escape(row.events[0].id)}"]`
          : `[data-flow-folder="${CSS.escape(String(row.folder.responseId))}"]`;
      const got = row.kind === "folder" ? folders.stateOf(row.folder.responseId) : undefined;
      const members: readonly BaseActivityEvent[] =
        row.kind === "run" ? row.events : (row.members?.map((m) => m.event) ?? got?.events ?? []);
      const byId = membersById(members);
      const numbers = got?.pages?.ordinals;
      return {
        top,
        bottom,
        ids,
        place,
        holds: paneHere && row.kind === "folder" ? byId.times : undefined,
        times: byId.times,
        placeOf: (id) => {
          const i = byId.at.get(id);
          if (i == null) return place;
          if (row.kind === "run") return placeOf(members[i]);
          const n = row.members?.[i].ordinal ?? numbers?.[i] ?? row.folder.ordinalFirst + i;
          return { ...placeOf(members[i]), lo: n, hi: n };
        },
        find: () => document.querySelector<HTMLElement>(sel),
      };
    },
    drawn: windowSize,
    draw: setWindowSize,
    near: near ? nearHandle : undefined,
    placed,
    filtered: tl.isFiltered,
    filterKey: tl.filterKey,
    grouping: groupEvents,
    gapPast: (i, dir) => {
      const row = rows[i];
      if (!placed || placed.tooLong || tl.reach === "loaded" || !row) return null;
      // An added row stands on the older one's number, and beside no gap.
      if (row.kind === "event" && placed.extras.has(row.event.id)) return null;
      const { lo, hi } = listNumbersOf(row);
      return placed.gaps.find((g) => (dir === -1 ? g.hi === lo - 1 : g.lo === hi + 1)) ?? null;
    },
  };
  useRowsAhead(near ? 0 : paneRows.rows.length, windowSize, setWindowSize);
  usePaneScroll(byScroll ? { ...paneRows, keepChosen: widened } : { ...paneRows, rows: NO_ROWS });
  usePaneSelect(byScroll ? { ...paneRows, rows: NO_ROWS } : paneRows);
  usePaneEmpty(rows.length === 0);

  // What the selected row holds, for the Chart tab's read (chart-after.tsx).
  const last = (events: readonly BaseActivityEvent[]) => lastOf(events, (e) => tl.eventNumberOf(e) ?? 0);
  const afterTarget = (ids: readonly string[], at: PanePlace): AfterTarget | null => {
    if (at.tx != null) {
      for (const row of rows) {
        const own = row.kind === "event" ? [row.event] : row.kind === "run" ? row.events : membersHeld(row);
        const event = own && last(own.filter((e) => ids.includes(e.id)));
        if (event) return { event };
      }
      return null;
    }
    const row = rows.find((r) => {
      if (r.kind === "event" || rowSpan(r).top !== at.to) return false;
      return r.kind === "folder" ? r.folder.ordinalFirst === at.lo : numberSpan(r.events).lo === at.lo;
    });
    if (!row || row.kind === "event") return null;
    if (row.kind === "run") return { event: last(row.events) };
    const { folder } = row;
    const got = folders.stateOf(folder.responseId);
    if (got?.status === "error")
      return { event: null, why: `its events ${got.wait && notYet(got.wait) ? "are not read yet" : "were not read"}` };
    if (got?.status === "ready" && (got.pages?.newer || got.stale))
      return { event: null, why: "its last event is not loaded" };
    return { event: last(membersHeld(row) ?? []), ask: () => folders.open(folder) };
  };
  const membersHeld = (row: Extract<(typeof rows)[number], { kind: "folder" }>) =>
    row.members?.map((m) => m.event) ?? folders.stateOf(row.folder.responseId)?.events;

  const hasMore = !near && windowSize < rows.length;
  const growWindow = () => setWindowSize((s) => Math.min(s + WINDOW_CHUNK, rows.length));

  // THE TIP — the newest event, and the one node that carries the pulsing
  // dot (<SpineTipContext>). It is the FIRST row and the dot sits above it. A
  // live market-note row standing at that end takes the tip instead. The
  // boundary glyph, the oldest row and a pinned card never carry it.
  //
  // ⚠️ THE TIP IS A CLAIM ABOUT TIME, NOT ABOUT A LIST POSITION. With a date
  // filter on a past day the row at the tip end is months old and the pulsing
  // dot claims live-ness for it (Miles, 2026-09-11: "the top of the spine when
  // a day in the past is selected should have the layer icon and no pulsing
  // dot"). `tl.sortedEvents` is ascending, unfiltered and holds every loaded
  // event, so its LAST element is the newest the page holds; the newest
  // DISPLAYED event is the head of `events` in either order. The condition is
  // those two TIMESTAMPS and never "a filter is on": a protocol or asset
  // filter that leaves the newest event standing at the tip leaves the tip
  // true, and it keeps its pulse.
  //
  // BOTH ENDS READ THE ROWS, NOT `events`. On a served page the newest or
  // oldest moment can sit inside a folder, and an answer made only of folders
  // has no loose event at all (rails-ops TO-DO-ui-jobs §13). A folder counts by
  // its own span, clamped to a date range — the filter keeps a folder that
  // merely overlaps the range, and the part of it in view is what is shown.
  const clampToRange = (t: number) => (tl.dateRange ? Math.min(Math.max(t, tl.dateRange[0]), tl.dateRange[1]) : t);
  /** Beside a pane, the moments of the events a filter leaves of a group, where
   *  they are all held: the group's row is not there to say its span. */
  const leftOf = (row: TimelineRow): { from: number; to: number } | null => {
    if (!paneHere || row.kind !== "folder" || !tl.isFiltered || !splitByFilter(row)) return null;
    const got = folders.stateOf(row.folder.responseId);
    const list =
      row.members && row.members.length === row.matched
        ? row.members.map((m) => m.event)
        : got?.status === "ready" && got.pages?.older == null && got.pages?.newer == null
          ? (got.events ?? []).filter(tl.memberPasses)
          : [];
    const at = list.map((e) => e.timestamp);
    return at.length > 0 ? { from: Math.min(...at), to: Math.max(...at) } : null;
  };
  const rowNewestAt = (row: TimelineRow): number =>
    row.kind === "event"
      ? row.event.timestamp
      : row.kind === "run"
        ? row.events[0].timestamp
        : clampToRange(leftOf(row)?.to ?? row.folder.lastAt);
  const rowOldestAt = (row: TimelineRow): number =>
    row.kind === "event"
      ? row.event.timestamp
      : row.kind === "run"
        ? row.events[row.events.length - 1].timestamp
        : clampToRange(leftOf(row)?.from ?? row.folder.firstAt);
  const newestLooseAt = tl.sortedEvents.length === 0 ? null : tl.sortedEvents[tl.sortedEvents.length - 1].timestamp;
  // A SEGMENT sits inside a longer life: the life's own ends are what the two
  // glyphs answer to, so a January segment shows the tip withheld at its top
  // and the older end cut at its bottom, with the other months in the picker.
  const segmentLife = tl.historyWindow.state === "span" ? tl.historyWindow.span.life : null;
  const newestHeldAt =
    tl.servedSpan && (newestLooseAt == null || tl.servedSpan.lastAt > newestLooseAt)
      ? tl.servedSpan.lastAt
      : newestLooseAt;
  const newestLoadedAt =
    placed?.filterKey != null
      ? placed.lastAt
      : segmentLife && (newestHeldAt == null || segmentLife.lastAt > newestHeldAt)
        ? segmentLife.lastAt
        : newestHeldAt;
  const newestShownAt = rows.length === 0 ? null : rowNewestAt(rows[0]);
  const tipIsStale = newestLoadedAt != null && newestShownAt != null && newestShownAt < newestLoadedAt;
  // Where the dot is withheld the bare boundary row stands in its place — at
  // the top, which is where the dot was going to be.
  const tipBoundaryAtTop = tipIsStale;
  // Beside a pane the row for today stands at the line's top and takes the
  // dot's place (today-row.tsx).
  const hasToday = useEventPaneState((s) => s.today);
  const tipSide: SpineTip | null = tipIsStale || hasToday ? null : "above";
  // ── AND THE SAME THING AT THE OLDER END ────────────────────────────────
  // A page hides older events two ways, and only one of them is the window
  // CUT. On a position with no cut at all — 38 events, every one of them
  // loaded — a day selected in the filter still hides the 36 that came before
  // it, and the spine ended in nothing (Miles, 2026-09-11). So the same
  // timestamp comparison at the other end: the oldest event the page holds is
  // `tl.sortedEvents[0]` (ascending, unfiltered), against the oldest one it is
  // showing.
  //
  // Where a cut AND a filter both hide older events the CUT's own statement —
  // the card, or its bare row under the flag — is the one that stands, and
  // this is withheld (`!boundaryAt…` below). One end, one glyph: two would
  // read as two different omissions.
  const oldestLooseAt = tl.sortedEvents.length === 0 ? null : tl.sortedEvents[0].timestamp;
  const oldestHeldAt =
    tl.servedSpan && (oldestLooseAt == null || tl.servedSpan.firstAt < oldestLooseAt)
      ? tl.servedSpan.firstAt
      : oldestLooseAt;
  const oldestLoadedAt =
    placed?.filterKey != null && !gapsOver.has(rows.length)
      ? placed.firstAt
      : segmentLife && (oldestHeldAt == null || segmentLife.firstAt < oldestHeldAt)
        ? segmentLife.firstAt
        : oldestHeldAt;
  const oldestShownAt = rows.length === 0 ? null : rowOldestAt(rows[rows.length - 1]);
  const tailIsCut = oldestLoadedAt != null && oldestShownAt != null && oldestShownAt > oldestLoadedAt;
  // On a segment the older end is a cut of the page's own making, not a
  // filter's: the glyph says so.
  const tailKind: "cut" | "view" =
    segmentLife && oldestHeldAt != null && oldestShownAt === oldestHeldAt ? "cut" : "view";
  // On a SERVED list the newest row can be a FOLDER, and then no event on the
  // page is the tip — the folder's own node carries the dot instead, the same
  // way a client-grouped run's does when the newest event is among its
  // members. `tipRowIdx` is that row's place in the list; `tipEventId` stays
  // the event's id where the tip row IS an event, which is every case on a
  // flat page.
  const tipRowIdx = rows.length === 0 ? -1 : 0;
  const tipRow = tipRowIdx >= 0 ? rows[tipRowIdx] : undefined;
  const tipEventId = servedRows
    ? tipRow?.kind === "event"
      ? tipRow.event.id
      : null
    : events.length === 0
      ? null
      : events[0].id;
  const liveHoldsTip = liveSlotAtTop || liveWindowAtTop;
  // The omitted events continue PAST the last row, so the cut's glyph waits
  // for the local paging to draw every loaded row (the same gate the footer
  // uses) and then closes the list.
  const boundaryAtBottom = effectiveBoundary != null && !hasMore;
  // The older end is the bottom — and, like everything else down here, it
  // waits for the whole list to be drawn: while a "Show 50 more" button stands
  // below the rows, the older events are not hidden, they are one click away.
  const viewBoundaryAtBottom = tailIsCut && !hasMore && !boundaryAtBottom;
  // The last row draws the spine's terminus only where nothing else stands
  // at the bottom: the cut's glyph or the view's (`bottomTerminusTaken`).
  /** The events either side of the cut's moment, where the page holds them:
   *  the card names them. */
  const momentNeighbours = useMemo((): { prev: MomentNeighbour | null; next: MomentNeighbour | null } => {
    if (!moment) return { prev: null, next: null };
    const all = tl.sortedEvents;
    let prev: MomentNeighbour | null = null;
    let next: MomentNeighbour | null = null;
    for (const e of all) {
      if (e.timestamp <= moment.endTs) {
        if (utcDay(e.timestamp) === moment.lastDay) prev = { label: e.actionLabel, ts: e.timestamp };
      } else if (utcDay(e.timestamp) === moment.nextDay) {
        next = { label: e.actionLabel, ts: e.timestamp };
        break;
      }
    }
    return { prev, next };
  }, [moment, tl.sortedEvents]);
  const bottomTerminusTaken = boundaryAtBottom || viewBoundaryAtBottom || gapsOver.has(rows.length);
  const liveSkeletonAtTop = showMarketNotes && !!liveNotesPending && cut == null;
  const { cardPad } = useTimelineScale();

  // Auto-grow as the bottom sentinel nears the viewport. The observer re-arms on
  // each window change (the sentinel stays mounted while `hasMore`); a 600px
  // rootMargin pre-loads the next chunk before the user reaches the end.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) growWindow();
      },
      { rootMargin: "600px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, events]);

  // Each drawn row stamps its moment as `data-row-at`; the hairline between
  // rows hangs on it (the row divider in `app/globals.css`).

  // The date once per day (ui-jobs 250, open for Miles's ruling): a row's
  // time slot carries the date when the row drawn above it is on another UTC
  // day, or when nothing is drawn above it (the first row of the list, the
  // first member of an opened folder); otherwise the time alone. `dateOnce`
  // is the rule; every event row's prefix goes through it. On a page that
  // ties the timeline to the Lifetime flows panel, the day's hook (FlowDayMark)
  // takes the prefix's place on the row that opens a day.
  const dayMarks = useFlowFocus() != null;
  const dateOnce = (ts: number, aboveTs: number | null): string | null =>
    aboveTs != null && utcDay(aboveTs) === utcDay(ts) ? null : `${shortDate(ts)} ${shortDateYear(ts)}`;
  /** A row's prefix by its place in the flat list: the event above it there. */
  const datePrefixAt = (flatIdx: number) =>
    dateOnce(events[flatIdx].timestamp, flatIdx > 0 ? events[flatIdx - 1].timestamp : null);
  /** A row's newest and oldest moment: the day its mark names, and the day
   *  the next row's mark is measured from. */
  const rowSpan = (row: TimelineRow): { top: number; bottom: number } => {
    if (row.kind === "event") return { top: row.event.timestamp, bottom: row.event.timestamp };
    if (row.kind === "folder")
      return { top: cut != null ? Math.min(row.folder.lastAt, cut) : row.folder.lastAt, bottom: row.folder.firstAt };
    const ts = row.events.map((e) => e.timestamp);
    return { top: Math.max(...ts), bottom: Math.min(...ts) };
  };
  /** Whether a drawn row opens a new day, so its newest event carries the
   *  day's mark. A folder spanning days marks its newest day; a row on the
   *  day a folder above it ends does not open that day again. */
  /** The lowest and highest number a row shows: a group a filter takes part of
   *  shows its matches, where they are held. */
  const shownNumbers = (row: (typeof rows)[number]): { lo: number; hi: number } => {
    if (row.kind !== "folder") return numbersOf(row);
    if (row.members?.length) return { lo: row.members[0].ordinal, hi: row.members[row.members.length - 1].ordinal };
    const got = folders.stateOf(row.folder.responseId);
    if (!paneHere || !splitByFilter(row) || got?.status !== "ready" || !got.events) return numbersOf(row);
    const ns = got.events.flatMap((e, i) =>
      tl.memberPasses(e) ? [got.pages?.ordinals[i] ?? row.folder.ordinalFirst + i] : [],
    );
    if (ns.length === 0) return numbersOf(row);
    // An end not read yet keeps the group's.
    return {
      lo: got.pages?.older != null ? row.folder.ordinalFirst : Math.min(...ns),
      hi: got.pages?.newer != null ? row.folder.ordinalLast : Math.max(...ns),
    };
  };
  /** Whether a filter hides events between a drawn row and the one above
   *  it: the two rows' numbers in the history leave some out. A group drawn as
   *  its matches counts from those, once read. The line breaks there
   *  (`SpineBreakRow`). */
  const hiddenAbove = (rowIdx: number): boolean => {
    if (rowIdx === 0 || (placed?.filterKey == null && !tl.isFiltered)) return false;
    return shownNumbers(rows[rowIdx - 1]).lo > shownNumbers(rows[rowIdx]).hi + 1;
  };
  const opensDay = (rowIdx: number): boolean =>
    dayMarks && (rowIdx === 0 || utcDay(rowSpan(rows[rowIdx - 1]).bottom) !== utcDay(rowSpan(rows[rowIdx]).top));
  const markFor = (ts: number, id: string): ReactNode => <FlowDayMark ts={ts} flash={flashId === id} />;
  /** The newest of a run's members (the first on a tie). */
  const newestOf = (list: BaseActivityEvent[]): number =>
    list.reduce((best, e, i) => (e.timestamp > list[best].timestamp ? i : best), 0);

  /** The head slot's notes: a live note reads "Now" on its own; a historical
   *  one there has no row above it, so it always carries its date. */
  const headDatePrefix = (note: MarketNote): string | null => (note.live ? null : noteDayStamp(note));

  // Every event row's own share href — right on the position page and on the
  // event page itself, since `positionPath` above already strips the latter's
  // `/event/…` suffix. Wrapping here (rather than inside each family's card
  // composer) is what makes the event menu's page rows need no per-family
  // edit at all — see `EventCardMenu` in `event-card-menu.tsx`, which
  // `EventCard` reads this href into; it draws no page rows where there is
  // none.
  const shareHrefFor = (id: string) => eventHref?.(id) ?? eventPageHref(positionPath, id, subjectQuery);

  /** An `asOneEvent` run row is one card for one transaction, so it takes the
   *  wrappers a single card takes: the day prefix from its place in the flat
   *  list, its own share link, and the `?at=` landing target. All three read
   *  the run's FIRST member, which is the row a link to any leg of that
   *  transaction resolves to. Every other run row is returned untouched. */
  /** A one-transaction row's numbers, lowest and highest, where all are known. */
  const runNumbers = (ns: number[]): { n?: number; nLast?: number } => {
    if (ns.length === 0 || ns.some((x) => !x)) return {};
    return { n: Math.min(...ns), nLast: Math.max(...ns) };
  };
  const wrapRunRow = (row: TimelineRow & { kind: "run" }, node: ReactNode, marked = false): ReactNode => {
    // A run holding a day's last event is found by this under day marks, to
    // open it (the rewind's top), and a run beside a pane, to be its place.
    if (!row.spec.asOneEvent) {
      // The group's newest moment stamps it as a row, so the divider between
      // rows stands above it too (app/globals.css).
      return (
        <div
          data-row-at={row.events[newestOf(row.events)].timestamp}
          {...(dayMarks || pane ? { "data-flow-run": row.events[0].id } : {})}
        >
          {row.sealed ? (
            <WholeRunContext.Provider
              value={{
                words: `${row.events.length.toLocaleString("en-US")} ${row.spec.plural ?? "events"}`,
              }}
            >
              {node}
            </WholeRunContext.Provider>
          ) : (
            node
          )}
        </div>
      );
    }
    const lead = row.events[0];
    // The phone spine view's caption, as a single card's (its `caption` prop
    // can name the kind instead).
    return (
      <EventCaptionContext.Provider
        value={{
          kind: lead.actionLabel,
          ts: lead.timestamp,
          ...runNumbers(row.events.map((e) => tl.eventNumberOf(e))),
        }}
      >
        <EventDateContext.Provider value={datePrefixAt(row.flatIdx)}>
          <EventDayMarkContext.Provider
            value={marked ? markFor(row.events[newestOf(row.events)].timestamp, lead.id) : null}
          >
            <EventShareProvider href={shareHrefFor(lead.id)}>
              <div
                id={`event-${lead.id}`}
                data-event-id={lead.id}
                data-row-at={lead.timestamp}
                className={`rounded-xl transition-shadow duration-[2000ms] ${
                  highlightId === lead.id ? "ring-2 ring-teal-500/70" : "ring-0 ring-teal-500/0"
                }`}
              >
                {node}
              </div>
            </EventShareProvider>
          </EventDayMarkContext.Provider>
        </EventDateContext.Provider>
      </EventCaptionContext.Provider>
    );
  };

  const renderEventRow = (
    event: BaseActivityEvent,
    flatIdx: number,
    opts: {
      inRun?: boolean;
      /** A member fetched out of a served folder is not in `displayedEvents`,
       *  so the hook has no number for it — the folder's own `ordinalFirst +
       *  i` is the answer, which is the same literal numbering one level
       *  down. */
      eventNumber?: number;
      /** A folder member's own date prefix, since `datePrefixAt` indexes the
       *  flat displayed list and a member is not in it. */
      datePrefix?: string | null;
      /** The line ends at this card (`endsLine`). */
      isLast: boolean;
      /** The last event of its day: the card carries the day's mark. */
      mark?: boolean;
    },
  ) => (
    <EventDateContext.Provider
      key={event.id}
      value={opts.datePrefix !== undefined ? opts.datePrefix : datePrefixAt(flatIdx)}
    >
      <EventDayMarkContext.Provider value={opts.mark ? markFor(event.timestamp, event.id) : null}>
        <EventShareProvider href={shareHrefFor(event.id)}>
          <EventCaptionContext.Provider
            value={{
              kind: event.actionLabel,
              ts: event.timestamp,
              n: opts.eventNumber ?? shownNumber(event),
            }}
          >
            {/* The scroll/highlight target for a `?at=` landing (and, in pinned
            mode below, for the lone card) — `id` for `getElementById`,
            `data-event-id` as the brief's documented alternative for anything
            that prefers a data-attribute query. The ring fades over the
            `duration-[2000ms]` already on the wrapper; `highlightId` is only
            ever set when `prefers-reduced-motion` did NOT ask for none. */}
            {/* The tip reaches the card's own <SpineColumn> through context: a
            member of an expanded run re-provides null, so the run's folder
            node above it keeps the one dot. */}
            <SpineTipContext.Provider
              value={!closed && !opts.inRun && !liveHoldsTip && event.id === tipEventId ? tipSide : null}
            >
              <div
                id={`event-${event.id}`}
                data-event-id={event.id}
                data-row-at={event.timestamp}
                className={`rounded-xl transition-shadow duration-[2000ms] ${
                  highlightId === event.id ? "ring-2 ring-teal-500/70" : "ring-0 ring-teal-500/0"
                }`}
              >
                <UnreadTokensProvider tokens={event.decimalsUnread}>
                  <RowFault
                    on={[event, renderCard]}
                    // The key its card has, so the row stays chosen where its card fails.
                    id={persistKeyPrefix ? `${persistKeyPrefix}:${event.id}` : event.id}
                    word={event.actionLabel}
                    from={event.timestamp}
                    tx={event.txHash}
                    number={opts.eventNumber ?? shownNumber(event)}
                    draw={() =>
                      renderCard(event, {
                        eventNumber: opts.eventNumber ?? shownNumber(event) ?? 0,
                        // Line ends only — the dot is the tip's (see `tipEventId`).
                        isLast: opts.isLast,
                      })
                    }
                  />
                </UnreadTokensProvider>
              </div>
            </SpineTipContext.Provider>
          </EventCaptionContext.Provider>
        </EventShareProvider>
      </EventDayMarkContext.Provider>
    </EventDateContext.Provider>
  );

  const eventsIn = (list: TimelineRow[]) =>
    list.reduce(
      (n, r) => n + (r.kind === "event" ? 1 : r.kind === "run" ? r.events.length : (r.matched ?? r.folder.count)),
      0,
    );
  /** Whether the line ends at row `rowIdx`: the last of `rows`, with nothing
   *  drawn under it. The place in `events` does not say: it holds no group. */
  const endsLine = (rowIdx: number) => folderTerminus(rowIdx, rows.length).isLast && !bottomTerminusTaken;
  /** Beside a pane, a group's events stand as rows of the list: grouping off, a
   *  link's event among them, or a filter that takes only part of it. Else it
   *  is one row (rails-ops decision 0039, rule 8). */
  const isLoose = (row: TimelineRow) =>
    paneHere &&
    row.kind === "folder" &&
    ((!groupEvents && !awaitsPress(row)) || splitByFilter(row) || row.folder.responseId === landedFolderId);
  /** Grouping off, a large group that comes whole stays one row, with a button
   *  that loads its events. */
  const awaitsPress = (row: TimelineRow) =>
    paneHere &&
    !groupEvents &&
    row.kind === "folder" &&
    !row.members &&
    !splitByFilter(row) &&
    readOnPress(row.folder, tl.protocolKey) &&
    folders.stateOf(row.folder.responseId) == null;
  /** A row for `NearRows`: what stands round it, its words, and how it draws.
   *  It answers for every row of the list, drawn or not. */
  const nearRow = (rowIdx: number): NearRow => {
    const row = rows[rowIdx];
    // Below is older, so a note FOLLOWS the event it is known to have happened
    // before.
    const rowNotes = notesFor(row);
    const lead = row.kind === "event" ? [row.event] : row.kind === "run" ? row.events : NO_ROWS;
    const symbols = new Set(lead.flatMap((e) => e.flows.map((f) => f.tokenSymbol)));
    const day = row.kind === "folder" ? row.folder.lastAt : lead[0].timestamp;
    return {
      key:
        row.kind === "event"
          ? `evt_${row.event.id}`
          : row.kind === "folder"
            ? `${isLoose(row) ? "loose" : "folderrow"}_${row.folder.responseId}`
            : `runrow_${row.events[0].id}`,
      at: rowSpan(row).top,
      holds: isLoose(row) && row.kind === "folder" ? (row.matched ?? row.folder.count) : undefined,
      kind: row.kind === "event" ? "event" : `${row.kind} ${symbols.size}`,
      words: [
        ...(row.kind === "folder" ? [folderRegister?.(row.folder).shapeLabel ?? ""] : []),
        ...(rowWords ? lead.map(rowWords) : [...new Set(lead.map((e) => e.actionLabel)), ...symbols]),
        `${shortDate(day)} ${shortDateYear(day)}`,
      ].join(" "),
      over: gapRows(gapsOver.get(rowIdx)) ?? (hiddenAbove(rowIdx) ? <SpineBreakRow /> : null),
      under:
        rowNotes.length > 0 || (rowIdx === rows.length - 1 && gapsOver.has(rows.length)) ? (
          <>
            {rowNotes.length > 0 && (
              <PartFault part="market notes" fallback={listFault} on={[row, showMarketNotes]}>
                <NoteGap notes={rowNotes} datePrefixFor={noteDayStamp} seat={rowIdx} />
              </PartFault>
            )}
            {rowIdx === rows.length - 1 && gapRows(gapsOver.get(rows.length))}
          </>
        ) : null,
      draw: () => {
        const marked = opensDay(rowIdx);
        return row.kind === "event" ? (
          renderEventRow(row.event, row.flatIdx, {
            isLast: endsLine(rowIdx),
            mark: marked,
            // Measured against the row drawn above. A folder or a
            // run above spans a range of days, so the row under
            // it carries the date.
            datePrefix: dateOnce(
              row.event.timestamp,
              rowIdx > 0 && rows[rowIdx - 1].kind === "event" ? rowSpan(rows[rowIdx - 1]).bottom : null,
            ),
          })
        ) : row.kind === "folder" ? (
          <SpineTipContext.Provider
            key={`folder_${row.folder.responseId}`}
            // The folder's own node is the tip when the folder IS the
            // newest row; its members re-provide null, so one dot.
            value={!liveHoldsTip && rowIdx === tipRowIdx ? tipSide : null}
          >
            {/* The folder's newest moment (see `data-row-at`). */}
            <div
              data-row-at={row.folder.lastAt}
              data-flow-folder={dayMarks || pane ? row.folder.responseId : undefined}
            >
              <RowFault
                on={[row.folder, row.members, folderRegister, tl.filterKey]}
                id={`fault-folder-${row.folder.responseId}`}
                word={`${row.folder.count.toLocaleString("en-US")} events`}
                from={rowSpan(row).bottom}
                to={rowSpan(row).top}
                draw={() => (
                  <ServedFolderRow
                    folder={row.folder}
                    register={folderRegister as ServedFolderRegister}
                    aave={tl.protocolKey === "aave-v3" || tl.protocolKey === "spark"}
                    sealed={paneHere && !isLoose(row)}
                    loose={isLoose(row)}
                    loads={awaitsPress(row)}
                    forceOpen={
                      splitByFilter(row) ||
                      row.folder.responseId === landedFolderId ||
                      row.folder.responseId === revealFolderId ||
                      (cut != null && row.folder.lastAt > cut)
                    }
                    memberPasses={
                      cut != null
                        ? (e) => e.timestamp <= cut && (!tl.isFiltered || tl.memberPasses(e))
                        : tl.isFiltered
                          ? tl.memberPasses
                          : null
                    }
                    onlyDates={
                      tl.dateRange !== null &&
                      tl.visibleActionKeys.size === tl.eventOptions.length &&
                      tl.visibleAssetKeys.size === tl.assetOptions.length &&
                      tl.visibleCounterpartyKeys.size === tl.counterpartyOptions.length &&
                      tl.visibleVersionKeys.size === tl.versionOptions.length &&
                      tl.visiblePlaceKeys.size === tl.placeOptions.length
                    }
                    matched={placed?.filterKey != null && splitByFilter(row) ? (row.matched ?? undefined) : undefined}
                    given={row.members}
                    isLast={endsLine(rowIdx)}
                    renderMember={(event, eventNumber, isLastMember, isNewest, above) =>
                      renderEventRow(event, row.flatIdx, {
                        inRun: true,
                        eventNumber,
                        // Against the member above: `datePrefixAt` indexes
                        // the flat displayed list, and a folder's members
                        // are not in it. The first member carries the date.
                        datePrefix: dateOnce(event.timestamp, above ? above.timestamp : null),
                        mark: marked && isNewest && utcDay(event.timestamp) === utcDay(rowSpan(row).top),
                        isLast: isLastMember && endsLine(rowIdx),
                      })
                    }
                  />
                )}
              />
            </div>
          </SpineTipContext.Provider>
        ) : (
          <SpineTipContext.Provider
            key={`run_${row.events[0].id}`}
            // The run's own folder node is the tip when the newest
            // event is among its members; the members re-provide null.
            value={!liveHoldsTip && row.events.some((e) => e.id === tipEventId) ? tipSide : null}
          >
            <UnreadTokensProvider tokens={unreadTokensIn(row.events)}>
              {wrapRunRow(
                row,
                <RowFault
                  on={[row]}
                  id={row.spec.asOneEvent ? row.events[0].id : `fault-run-${row.events[0].id}`}
                  word={
                    row.spec.asOneEvent
                      ? row.events[0].actionLabel
                      : `${row.events.length.toLocaleString("en-US")} ${row.spec.plural ?? "events"}`
                  }
                  from={rowSpan(row).bottom}
                  to={rowSpan(row).top}
                  tx={row.spec.asOneEvent ? row.events[0].txHash : null}
                  draw={() =>
                    row.spec.render(row.events, {
                      isLast: endsLine(rowIdx),
                      children: row.events.map((e, k) => (
                        <MemberRow
                          key={e.id}
                          at={e.timestamp}
                          n={tl.eventNumberOf(e)}
                          words={memberWords(e)}
                          draw={() =>
                            renderEventRow(e, row.flatIdx + k, {
                              inRun: true,
                              // Open, the last member ends the line.
                              isLast: k === row.events.length - 1 && endsLine(rowIdx),
                              mark: marked && !row.spec.asOneEvent && e === row.events[newestOf(row.events)],
                            })
                          }
                        />
                      )),
                      eventNumbers: row.events.map((e) => tl.eventNumberOf(e)),
                      landingId: landingRunMember ?? undefined,
                    })
                  }
                />,
                marked,
              )}
            </UnreadTokensProvider>
          </SpineTipContext.Provider>
        );
      },
      find: () => paneRows.rowAnchor(row).find(),
    };
  };

  // ── Pinned mode: `/…/event/<id>` renders ONE event, standalone ─────────
  // Drawn after every hook above has run (so hook order stays identical
  // regardless of the route), but before the ordinary multi-event body below
  // — a pinned page has nothing in common with it: no toolbar (nothing to
  // filter), no runs (the spec is bypassed), no window.
  if (pinnedId) {
    const pinnedWaits = pinWait && stillOut(pinWait) && (
      <ListWait wait={pinWait} ask={() => placed?.pressEvent(pinnedId)}>
        This event is not read yet.
      </ListWait>
    );
    // Force the card open on its very first mount by writing card-open-store
    // during RENDER, before it — not in an effect: effects fire bottom-up
    // after the whole tree commits, so an effect here would always lose the
    // race against `EventCard`'s own mount effect, which has by then already
    // read (and missed) the old value. Safe here: the writer no-ops on the
    // server and is idempotent on the client, so React's dev-mode double
    // render just writes the same value twice.
    if (pinnedEvent && persistKeyPrefix) setCardOpen(`${persistKeyPrefix}:${pinnedEvent.id}`, true);
    const viewInTimelineHref = `${positionPath}?at=${encodeURIComponent(pinnedId)}${subjectQuery ? `&${subjectQuery}` : ""}`;
    if (eventPage) {
      if (!pinnedEvent)
        return pinnedPending ? (
          <>
            {pinnedWaits}
            <SkeletonBlock height={PINNED_SKELETON_HEIGHT} />
          </>
        ) : pinFailed || pinnedRead === "failed" ? (
          <EventReadFailedNotice again={pinFailed ? () => setPinTries((n) => n + 1) : undefined} wait={pinWait} />
        ) : (
          <EventNotFoundNotice id={pinnedId} chainId={chainId} words={pinnedNotFound ?? notLoaded} />
        );
      // The event page: the card in page mode beside the shared column, its
      // neighbours the served rows numbered either side of it.
      const chrono = [...tl.sortedEvents].sort((a, b) => tl.eventNumberOf(a) - tl.eventNumberOf(b));
      const at = chrono.findIndex((e) => e.id === pinnedEvent.id);
      const previous = at > 0 ? chrono[at - 1] : undefined;
      const next = at >= 0 && at + 1 < chrono.length ? chrono[at + 1] : undefined;
      const contract: EventPageContract = {
        ...eventPage({
          event: pinnedEvent,
          n: pinnedNumber || at + 1,
          total: tl.totalCount,
          previousHref: previous ? shareHrefFor(previous.id) : null,
          nextHref: next ? shareHrefFor(next.id) : null,
          timelineHref: viewInTimelineHref,
        }),
        ...(placed?.extras.has(pinnedEvent.id) ? { unnumbered: true } : {}),
      };
      const shell = {
        contract,
        timestamp: pinnedEvent.timestamp,
        title: (
          <EventPageTitle
            title={contract.title === "head" ? { kind: contract.heading, amounts: [] } : contract.title}
          />
        ),
      };
      return (
        <EventDateContext.Provider
          value={`${shortDate(pinnedEvent.timestamp)} ${shortDateYear(pinnedEvent.timestamp)}`}
        >
          <EventShareProvider href={shareHrefFor(pinnedEvent.id)}>
            <EventPageContext.Provider value={shell}>
              <div id={`event-${pinnedEvent.id}`} data-event-id={pinnedEvent.id} className="rounded-xl">
                <UnreadTokensProvider tokens={pinnedEvent.decimalsUnread}>
                  {renderCard(pinnedEvent, { eventNumber: pinnedNumber, isLast: true })}
                </UnreadTokensProvider>
              </div>
            </EventPageContext.Provider>
          </EventShareProvider>
        </EventDateContext.Provider>
      );
    }
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap text-sm text-rb-500">
          <span>One event from this position&rsquo;s history</span>
          <a href={viewInTimelineHref} className={`shrink-0 ${FOOT_LINK}`}>
            View in timeline
          </a>
        </div>
        {pinnedEvent ? (
          <EventDateContext.Provider
            value={`${shortDate(pinnedEvent.timestamp)} ${shortDateYear(pinnedEvent.timestamp)}`}
          >
            <EventShareProvider href={shareHrefFor(pinnedEvent.id)}>
              <div id={`event-${pinnedEvent.id}`} data-event-id={pinnedEvent.id} className="rounded-xl">
                <UnreadTokensProvider tokens={pinnedEvent.decimalsUnread}>
                  {renderCard(pinnedEvent, { eventNumber: pinnedNumber, isLast: true })}
                </UnreadTokensProvider>
              </div>
            </EventShareProvider>
          </EventDateContext.Provider>
        ) : pinnedPending ? (
          <>
            {pinnedWaits}
            <SkeletonBlock height={PINNED_SKELETON_HEIGHT} />
          </>
        ) : pinFailed || pinnedRead === "failed" ? (
          <EventReadFailedNotice again={pinFailed ? () => setPinTries((n) => n + 1) : undefined} wait={pinWait} />
        ) : (
          <EventNotFoundNotice id={pinnedId} chainId={chainId} words={pinnedNotFound ?? notLoaded} />
        )}
      </div>
    );
  }

  // The market-note items follow under a rule on a page with notes (item 118;
  // they were a toolbar pill, "Market notes · N", until then).
  const items = marketNoteCount > 0 ? [...displayItems, ...MARKET_NOTE_ITEMS] : displayItems;

  /** The notes that sit beside one row: an event row's own, or the union over
   *  a collapsed run's members — a note whose anchor is inside a folder
   *  renders against the RUN ROW, never inside the folder, where a reader who
   *  never expands it would not see it at all. Gated on `showMarketNotes`
   *  here (not on `anchored` itself — see its own comment) so the toggle
   *  hides rows without moving the toolbar pill's count. */
  const notesFor = (row: TimelineRow): GapItem[] => {
    const notes = marketNotesFor(row);
    const changes =
      changesAnchored.size === 0 || row.kind === "folder"
        ? NO_CHANGES
        : row.kind === "event"
          ? (changesAnchored.get(row.event.id) ?? NO_CHANGES)
          : row.events.flatMap((e) => changesAnchored.get(e.id) ?? NO_CHANGES);
    const all = changes.length === 0 ? notes : byBlockDesc<MarketNote | ProtocolChangeNote>([...notes, ...changes]);
    // What happened inside a gap waits for the rows it stands between.
    if (!placed || all.length === 0) return all;
    return all.filter((n) => {
      const at = "timestamp" in n.to ? n.to.timestamp : null;
      return at == null || !placed.gaps.some((g) => g.from != null && g.to != null && at > g.from && at < g.to);
    });
  };
  const marketNotesFor = (row: TimelineRow): MarketNote[] => {
    if (!showMarketNotes || anchored.size === 0) return NO_NOTES;
    if (row.kind === "event") return anchored.get(row.event.id) ?? NO_NOTES;
    // A served folder's members are not on the page, so no note can have
    // anchored to one: `anchorMarketNotes` runs over `displayedEvents`, which
    // holds the ungrouped events only. Nothing is lost — a note sits between
    // two of the account's own events, and those are exactly the rows that
    // stay ungrouped.
    if (row.kind === "folder") return NO_NOTES;
    // A run's members' PSM gaps stand as one row (ui-jobs 404).
    return mergePsmGaps(row.events.flatMap((e) => anchored.get(e.id) ?? NO_NOTES));
  };

  const toolbar = (
    <div data-skel-section="detail-timeline-header" data-timeline-dates={still ? undefined : datesBy}>
      <TimelineToolbar
        tl={toolbarTl}
        displayItems={items}
        leading={pane ? undefined : toolbarLeading}
        oneRow={pane != null}
        beforeDisplay={followToggle}
        datesHeld={datesBy === "waiting"}
        cutPill={
          rewind || following ? (
            // The chart's cut in the Date pill's slot, as a set filter
            // pill (ui-jobs 764): "Timeline to {day}" once "Sync to
            // chart" or the followed cursor cuts the list, "Following
            // the chart" while following with the cursor at today.
            <FilterPillChip
              icon={
                <Link2
                  size={14}
                  aria-hidden
                  className="shrink-0 text-teal-700 dark:text-teal-300"
                  {...(following ? { "data-flow-rewind-chain": "" } : {})}
                />
              }
              label={rewind ? "Timeline to" : undefined}
              value={rewind ? rewind.word : "Following the chart"}
              title={
                rewind ? `Bring the last event of ${rewind.word} into view` : "The timeline follows the chart's cursor"
              }
              removeLabel={following ? "Stop following the chart" : `Clear the cut at ${rewind?.word ?? ""}`}
              onPress={() => rewind && focusStore?.set({ go: focusStore.get().go + 1 })}
              onRemove={() => {
                releaseRewind();
                // The pill goes with the cut: focus lands on the
                // button that makes the next one.
                syncRef.current?.focus();
              }}
              data={{ "data-flow-rewind-chip": "", "data-anatomy": "N1.10 L2.1" }}
              pressData={{ "data-flow-rewind-go": "" }}
              removeData={{ "data-flow-rewind-release": "" }}
            />
          ) : undefined
        }
        loadOlder={loadOlder}
        countDraft={countDraft}
        onFiltersOpen={setFiltersOpen}
        countTooltip={countTooltip}
        countDetail={countDetail}
        countNote={
          countNote ??
          (scrubbed && found === "unread" && tl.reach !== "failed"
            ? allDaysWords({
                reading:
                  tl.reach === "reading" ||
                  loadOlder?.state === "loading" ||
                  (tl.displayedRows ?? []).some(
                    (r) => r.kind === "folder" && folders.stateOf(r.folder.responseId)?.status === "pending",
                  ),
                scrolls: tl.reach === "life" && !tl.pageNarrows && !!placed?.gaps.length && !refused,
                // A control the page shows: a gap's, or the searched line's.
                press: refused
                  ? null
                  : tl.reach === "loaded" && placed?.gaps.length
                    ? "more"
                    : searched && loadOlder
                      ? loadOlder.state === "failed"
                        ? "failed"
                        : "older"
                      : null,
                groups: tl.matchesWhole,
              })
            : undefined)
        }
        still={still}
        // The Date pill's panel hangs from the toolbar; the second path a
        // month click can take travels to it here. A tied timeline draws
        // no pill (`chartTied`), and the cut reads its month instead.
        monthReach={
          segments
            ? {
                lifeDays: segments.lifeDays,
                month: segments.month,
                onReach: segments.onPick,
                onReset: segments.onReset,
              }
            : undefined
        }
      />
    </div>
  );

  return (
    // How much of the loaded list is DRAWN, for anything reading this page
    // rather than scrolling it. The local paging draws `TIMELINE_PAGE_ROWS` at
    // a time and grows on the sentinel, so a read taken on first paint sees a
    // prefix of the rows — and everything that hangs off a row, market notes
    // included, is drawn with it. A count taken there is a count of the
    // window, not of the position (§38, 2026-09-20: a trove drawing 50 of its
    // 70 rows showed 7 of its 9 market notes, and the two absent ones were
    // read as a defect in the rule for a day). The toolbar pill states the
    // whole count throughout; these two say when the list agrees with it.
    <SpineViewProvider>
      {/* The timeline's frame (P3.1, TO-DO-position-card 427), with no bar.
        A run of rows whose cards declare the contract their transactions
        entered (`useTimelineEntry`) takes that contract's product disc on
        the spine where the registry names one (P3.1.1, ui-jobs 439); the
        rule is in the sidebar. */}
      <SectionSidebar section="timeline">
        <div
          className="space-y-3"
          data-anatomy="P3"
          ref={rootRef}
          data-timeline-rows-near={near ? "" : undefined}
          data-timeline-rows-drawn={near ? undefined : Math.min(windowSize, rows.length)}
          data-timeline-rows-loaded={rows.length}
          data-market-notes={marketNoteCount || undefined}
          data-protocol-changes={placedChanges.count || undefined}
          data-protocol-change-blocks={placedChanges.blocks || undefined}
          data-protocol-change-stated={placedChanges.stated || undefined}
        >
          {/* data-skel-section feeds the skeleton memory layer (skeleton-size-recorder). */}
          {/* Beside a pane the filters stand over the strip, which they narrow
              too, and dock with it; the strip's axis states the life the heading
              would. */}
          {pane ? <>{filtersSlot && createPortal(toolbar, filtersSlot)}</> : toolbar}
          {pane && <ChartAfterEvent find={afterTarget} />}
          {/* What the toolbar's filters narrow: an open filter panel sets this
              back, dimmed and inert (FilterSheet, `data-filters-results`). */}
          <div className="space-y-3 empty:hidden" data-filters-results="">
            <ListPlaceLine last={newestShownAt} hides={!tipIsStale ? null : tl.isFiltered ? "filter" : "part"} />
            {searched ? (
              <TimelineSearchedNotice notice={searched} tooLong={refused} loadOlder={loadOlder} />
            ) : (
              refused && <TimelineTooLong />
            )}
            {/* THE NARROWING ROW (L2): the cut's note, where the cut read
            another month or left the list empty. The cut itself is a pill in
            the toolbar's filter row (L2.1, `cutPill`). */}
            {rewind && rewindNote && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5" data-anatomy="L2" data-narrowing-row="">
                <p className="text-xs text-rb-500" data-flow-reveal-note="">
                  {rewindNote}
                </p>
              </div>
            )}
            {notice}
            {/* A `?at=` landing whose id never turned up in `tl.sortedEvents` — the
          list otherwise renders exactly as it would have without `at`. */}
            {landingNotFoundId && !retryHistory && (
              <EventNotFoundNotice id={landingNotFoundId} chainId={chainId} words={notFoundWords} />
            )}
            {/* With no row at all, the index notice below says it. */}
            {unreadLanding && !(retryHistory && tl.totalCount === 0) && (
              <EventReadFailedNotice
                wait={landingWait}
                again={() => {
                  if (retryHistory) return retryHistory();
                  placedLanding.current = null;
                  setLandingFailedId(null);
                  setLandingWantedId(unreadLanding);
                }}
              />
            )}
            {landingWantedId && landingWait && stillOut(landingWait) ? (
              <ListWait wait={landingWait} ask={() => placed?.pressEvent(landingWantedId)}>
                The event this page opens on is not read yet.
              </ListWait>
            ) : tl.reach === "reading" && placed?.filterWait ? (
              <ListWait wait={placed.filterWait} ask={placed.retryFilter}>
                The filtered events are not read yet.
              </ListWait>
            ) : null}
            {/* The month being loaded: a skeleton sized from its days, under its
          label, in place of the rows (0019, amendment 2026-09-24, rule 3). */}
            {segments?.loading != null ? (
              <SegmentSkeleton monthIdx={segments.loading} lifeDays={segments.lifeDays} />
            ) : rows.length > 0 ? (
              <>
                {segmentNotice && <div className="pb-2">{segmentNotice}</div>}
                <div className={`relative flex flex-col ${TIMELINE_ROW_GAP_CLASS}`} data-spine-list="">
                  <SpineLine />
                  {/* The top is the NEWEST end, so the only omission that can stand
                here is the TIP's — drawn when the newest events the page holds
                are filtered out, so the row below is not the newest and the
                pulsing dot has been withheld from it. The cut's glyph and the
                view's both belong to the older end, which is the bottom.

                Above everything in the head slot as well as the rows — the
                glyph is the end of the drawn spine, and the spine is the
                account's events. */}
                  {hasToday && <TodayRow />}
                  {tipBoundaryAtTop && <TimelineBoundaryRow kind="tip" isLast={false} />}
                  {/* The live window is the head row: it ends at now, so it stands
                above the live notes and takes the lead-in dot. The notes
                toggle does not reach it — it is not a note (see `liveWindow`). */}
                  {liveWindowAtTop && liveWindow && (
                    <PartFault part="live window" fallback={listFault} on={[liveWindow]}>
                      <SpineTipContext.Provider value={tipSide}>
                        <Drawn draw={liveWindow} />
                      </SpineTipContext.Provider>
                    </PartFault>
                  )}
                  {/* From 640px the head slot reserves one note row's height for
                the live notes while they load; a phone reserves nothing. */}
                  {liveSkeletonAtTop && !liveSlotAtTop && (
                    <div aria-hidden className="hidden sm:block" style={{ height: noteRowHeight(cardPad) }} />
                  )}
                  {liveSlotAtTop && (
                    <PartFault part="market notes" fallback={listFault} on={[topNotes]}>
                      <NoteGap
                        notes={topNotes}
                        datePrefixFor={headDatePrefix}
                        head={{ tip: liveWindowAtTop ? null : tipSide }}
                        seat={-1}
                      />
                    </PartFault>
                  )}
                  {/* The cut's moment, where it falls on a day with no events:
                above the rows, under the withheld tip's glyph. */}
                  {moment && focusModel && (
                    <FlowMomentCard
                      moment={moment}
                      model={focusModel}
                      prev={momentNeighbours.prev}
                      next={momentNeighbours.next}
                      today={utcDay(Date.now() / 1000)}
                      flash={flashId === MOMENT_FLASH}
                    />
                  )}
                  {/* A landing inside a group draws the group's members down to
                its event (`GroupFrame`'s member window). */}
                  <MemberRevealContext.Provider value={pendingLandingId}>
                    <PartFault part="timeline rows" fallback={listFault} on={[rows]}>
                      <NearRows
                        count={rows.length}
                        row={nearRow}
                        on={near}
                        upTo={Math.min(windowSize, rows.length)}
                        handle={nearHandle}
                        onCount={markDrawn}
                      />
                    </PartFault>
                    {near && rows.length > PRINTED && (
                      <p className="relative hidden bg-background text-xs print:block" data-print-note="">
                        The newest {eventsIn(rows.slice(0, PRINTED)).toLocaleString("en-US")} of{" "}
                        {(tl.isFiltered ? eventsIn(rows) : tl.totalCount).toLocaleString("en-US")} events
                        {tl.isFiltered ? " that match the filters" : ""} are printed.
                      </p>
                    )}
                  </MemberRevealContext.Provider>
                  {/* The bottom is the OLDER end, so the omission here is the
                CUT's or — where there is no cut — the VIEW's. The two are
                exclusive by the guard, not by convention: where a cut and a
                filter both hide older events the cut's statement is the one
                that stands, and two glyphs would read as two omissions.

                ⚠️ THE CARD IS GONE FROM HERE (Miles, 2026-09-11): "just the
                layer icon in the spine and no event at all in the protocol".
                It was withheld under `?nav=1` from that day; the flag came off
                the same evening and the withholding came with it, on every
                family. <TimelineBoundaryRow> carries the list of what the card
                was the only statement of, so nobody rediscovers the loss by
                accident. */}
                  {(boundaryAtBottom || viewBoundaryAtBottom) && (
                    <TimelineBoundaryRow kind={boundaryAtBottom ? "cut" : tailKind} isLast />
                  )}
                </div>
                {marksKey}
                {/* Beside a pane the strip covers the whole life, so the list
                says where it starts. */}
                {pane && boundaryAtBottom && segments?.month == null && oldestLoadedAt != null && (
                  <p className="px-10 pt-3 text-center text-sm text-rb-500" data-anatomy="L8.1" data-list-starts="">
                    {cutFootWords({
                      from: formatDate(oldestLoadedAt),
                      earlier: effectiveBoundary?.omitted ?? null,
                      atLeast: effectiveBoundary?.lowerBound === true,
                      filtered: tl.isFiltered,
                      loads: loadOlder != null || segments != null,
                    })}
                  </p>
                )}
                {/* The button alone: how many rows the page holds is not a figure
              for the reader (0019, amendment 2026-09-24); the two data
              attributes on the root carry it for a machine. */}
                {hasMore && (
                  <div ref={sentinelRef} className="flex flex-col items-center gap-1.5 pt-1" data-anatomy="L9">
                    <button
                      type="button"
                      onClick={growWindow}
                      className="rounded-md border border-teal-600/40 px-3 py-1.5 text-xs font-medium text-teal-600 hover:bg-teal-600/10 dark:border-teal-400/40 dark:text-teal-400 dark:hover:bg-teal-400/10"
                    >
                      Show {Math.min(WINDOW_CHUNK, rows.length - windowSize)} more
                    </button>
                  </div>
                )}
                {footer && !hasMore && footer}
                {hasMore && footerWhileMore}
              </>
            ) : (
              <>
                {/* A list with no rows but a boundary is not an empty history: every
              event sits before the cut (a wallet dormant since before a seed's
              cut, its whole life travelling as state). The card stands alone
              on the spine and says so; the empty label would say the
              opposite.

              ⚠️ THIS IS THE ONE PLACE THE CARD SURVIVES, and it is not an
              oversight. Everywhere else the card gave way to the bare spine
              node on 2026-09-11, because there the node TERMINATES A DRAWN
              LIST and the rows above it are the statement. Here there are no
              rows: a lone glyph on an otherwise blank panel would state
              nothing at all, and "no events" would state something false. */}
                {/* A cut older than the rows a page without a month read holds
                says so; the boundary card would state the window's opening,
                a day after the cut. */}
                {effectiveBoundary && !tl.isFiltered && !(cut != null && !segments) ? (
                  <div className={`relative flex flex-col ${TIMELINE_ROW_GAP_CLASS}`}>
                    <SpineLine />
                    <TimelineBoundaryCard
                      boundary={effectiveBoundary}
                      protocolKey={tl.protocolKey}
                      csvExport={csvExport}
                      isLast
                    />
                  </div>
                ) : (
                  <>
                    {hasToday && tl.isFiltered && (
                      <div className={`relative flex flex-col ${TIMELINE_ROW_GAP_CLASS}`} data-spine-list="">
                        <SpineLine />
                        <TodayRow alone />
                      </div>
                    )}
                    {/* The notes stay when a filter hides every event (item 118):
                    they describe the market, not the account. */}
                    {tl.isFiltered && topNotes.length > 0 && (
                      <div className={`relative flex flex-col ${TIMELINE_ROW_GAP_CLASS}`}>
                        <SpineLine />
                        <PartFault part="market notes" fallback={listFault} on={[topNotes]}>
                          <NoteGap notes={topNotes} datePrefixFor={headDatePrefix} head={{ tip: null }} />
                        </PartFault>
                      </div>
                    )}
                    {tl.isFiltered && topNotes.length > 0 && marksKey}
                    <div className="py-8 text-center text-sm text-rb-500" data-timeline-empty="">
                      {segmentNotice
                        ? segmentNotice
                        : tl.isFiltered && cut != null && tl.sortedEvents.some((e) => e.timestamp <= cut)
                          ? `Nothing to ${rewind!.word} matches these filters.`
                          : tl.reach === "failed" && placed
                            ? filterFailed
                            : tl.reach === "reading"
                              ? "Loading the events that match these filters…"
                              : tl.reach === "life"
                                ? `None of this position’s ${tl.totalCount.toLocaleString("en-US")} events match.`
                                : searched
                                  ? "None of the searched events match these filters."
                                  : tl.isFiltered
                                    ? "All events filtered out: adjust the filters above to show some."
                                    : cut != null
                                      ? cutEmptyState(cut, rewind!.word)
                                      : emptyWords}
                    </div>
                    {rows.length === 0 && gapRows(gapsOver.get(0))}
                  </>
                )}
                {footer && !tl.isFiltered && footer}
              </>
            )}
          </div>
        </div>
      </SectionSidebar>
    </SpineViewProvider>
  );
}

/** "Sync to chart" beside Display (ui-jobs 305): a press cuts the timeline
 *  at the Lifetime flows cursor; a second press locks it to the cursor as it
 *  moves ("Follows chart", the chain with a padlock, kept with Display's
 *  preferences as `followChart`); a press then unlocks it. Teal while locked,
 *  the engaged fill while synced; icon-only under 640px. */
function SyncChartButton({
  state,
  onPress,
  buttonRef,
}: {
  state: "off" | "synced" | "follow";
  onPress: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
}) {
  const on = state === "follow";
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-pressed={on}
      aria-label={on ? "Follows chart" : "Sync to chart"}
      title={
        on
          ? "The timeline follows the chart's cursor; press to stop"
          : state === "synced"
            ? "The timeline is cut at the chart's cursor; press again to follow it as it moves"
            : "Cut the timeline at the chart's cursor"
      }
      onClick={onPress}
      // The listings' pill buttons (ui-jobs 735): neutral at rest, its teal
      // ground while it follows (a set filter's tone), teal words once synced.
      className={`inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:h-10 ${
        on
          ? `${PILL_SET_TONE} text-foreground hover:bg-teal-500/10 dark:hover:bg-teal-400/15`
          : state === "synced"
            ? `${PILL_NEUTRAL} text-teal-700 dark:text-teal-300`
            : PILL_NEUTRAL
      }`}
      data-flow-follow={on ? "on" : "off"}
      data-flow-sync={state}
      data-anatomy="L1.10"
    >
      <span className="relative inline-flex">
        <Link2 size={16} aria-hidden />
        {on && (
          <Lock
            size={8}
            strokeWidth={3}
            aria-hidden
            className="absolute -bottom-0.5 -right-1 rounded-sm bg-background"
            data-flow-sync-lock=""
          />
        )}
      </span>
      <span className="hidden sm:inline">{on ? "Follows chart" : "Sync to chart"}</span>
    </button>
  );
}
