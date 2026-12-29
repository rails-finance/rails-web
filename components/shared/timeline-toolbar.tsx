"use client";

// TimelineToolbar — the shared strip above a position timeline, in the
// listings' filter-bar style (ui-jobs 735): the heading line (the tenure, with
// Sync to chart, the 30-day projection's switch and Display at its right), then
// the pill row (ui-jobs 801): the Filters button, one N1.10 pill per axis that
// is set (Type, Asset, Version, Address, Place; timeline-filter-bar.tsx), the Date
// where the page has a date axis, a round calendar button at rest and a pill
// once set (`tl.datesAxis`; a timeline the Lifetime flows chart ties to has
// none, `timelineDates` in lib/shared/timeline-dates.ts, and draws the
// chart's cut as a set pill in its slot), Clear all, and the count at the
// row's right end. Below sm the row scrolls sideways and the count takes the
// line under it. The Date opens the navigator panel (the month grid) under
// the strip. Beside a pane (`oneRow`, ui-jobs 1187) the row is the timeline's
// heading, as wide as its list: "Timeline", what is filtered, and one button for
// the filters and Display, which act at once. Driven by a
// useTimelineEvents() state object, so a page wires it in one line. The
// position card's ⋮ "Link to this …" row copies the current VIEW
// (`lib/shared/position-link.ts`).

import { RevealTip } from "@/components/shared/reveal-tip";
import { StripPart } from "@/components/shared/strip-part";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { FilterDropdown, DisplaySettingsIcon, type FilterOption } from "@/components/shared/filter-dropdown";
import { MobileSheet, MobileSheetFilterHeader } from "@/components/shared/mobile-sheet";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useMountedNow } from "@/hooks/useMountedNow";
import {
  useTimelineDisplay,
  type TimelineDisplayKey,
  type RowStamp,
} from "@/components/shared/timeline-display-context";
import { CARD_INSET_START, ctrlWaking, FIRST_VIEW, INPLACE_TEXT, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import { formatDate, formatDateRange, formatDateShortYear, formatDayMonth, formatDuration } from "@/lib/date";
import { lifetimeFiguresKnown } from "@/lib/shared/timeline-opening-balance";
import { loadedDaysStatement, segmentStatement } from "@/lib/shared/timeline-segments";
import { TimelineNavigatorPanel, type TimelineMonthReach } from "@/components/shared/timeline-navigator";
import { useHydrated } from "@/hooks/useHydrated";
import { CalendarDays } from "lucide-react";
import { SwitchRow } from "@/components/shared/filter-bar/filter-sheet";
import {
  FilterPill,
  FilterPillReserve,
  PANEL_OPEN_DIM,
  PILL_ICON_BUTTON,
  STRIP_BUTTON,
  PILL_MUTED,
} from "@/components/shared/filter-bar/filter-pill";
import {
  clearTimelineFilters,
  draftAxesView,
  TimelineAxisPills,
  type TimelineFilters,
  TimelineFilterSheet,
  timelineFilterModel,
} from "@/components/shared/timeline-filter-bar";
import type { TimelineAxesView, TimelineEventsState } from "@/hooks/useTimelineEvents";
import { FigureSlot } from "@/components/shared/skeleton-card";
import { useEventPaneState } from "@/components/shared/event-pane";

/** The muted text after a middle dot on the heading line, so only the filters
 *  below read as controls (rails-ops ui-jobs 227). */
const HEAD_META = "whitespace-nowrap text-rb-500";

// Which form the heading states, remembered per viewer across every position
// page (rails-ops ui-jobs 231): the start date ("Active since 31 Jan '25") or
// the tenure ("Active for 608 days"). Read through useSyncExternalStore with
// the date form as the server snapshot, so the server render and the
// hydrating render agree and a viewer who chose the tenure sees it straight
// after hydration.
const HEAD_FORM_KEY = "rails-ui-timeline-head-tenure";
const headFormListeners = new Set<() => void>();
function readHeadTenure(): boolean {
  try {
    return localStorage.getItem(HEAD_FORM_KEY) === "1";
  } catch {
    return false;
  }
}
function writeHeadTenure(on: boolean): void {
  try {
    if (on) localStorage.setItem(HEAD_FORM_KEY, "1");
    else localStorage.removeItem(HEAD_FORM_KEY);
  } catch {}
  for (const l of headFormListeners) l();
}
function subscribeHeadForm(onChange: () => void): () => void {
  headFormListeners.add(onChange);
  return () => {
    headFormListeners.delete(onChange);
  };
}
const dateFormOnServer = () => false;

/** The heading's one statement, a button that flips between its two forms,
 *  the whole line under the dotted line a tip label wears. */
function HeadToggle({ tenure, date, dur }: { tenure: boolean; date: React.ReactNode; dur: React.ReactNode }) {
  return (
    <button
      type="button"
      data-head-form={tenure ? "tenure" : "date"}
      aria-pressed={tenure}
      aria-label={tenure ? "Show the start date" : "Show how long"}
      onClick={() => writeHeadTenure(!tenure)}
      className="cursor-pointer rounded-sm focus-ring"
    >
      <span className="tip-underline">{tenure ? dur : date}</span>
    </button>
  );
}

/** Tenure-first activity heading for a position timeline: "Active since 31
 *  Jan '25", and on a click "Active for 608 days" — when the position started
 *  or how long it has run, read off the captured event stream (any order —
 *  first/last are scanned, not assumed). A closed position reads "Opened" and
 *  "Open for", measured to its last activity. How fresh the latest activity
 *  is belongs to the position card's header, which states it.
 *
 *  "Since" is the first CAPTURED event. For a genesis-complete index that IS
 *  the position's start; where an index has a backfill floor (Aave V3), a
 *  position older than the floor reads from the floor — the same
 *  captured-history caveat the economics tower's lifetime layer states. */
export function TimelineActivityHeader({
  events,
  folders,
  closed,
  firstAt,
  tenurePending,
  reopenedAt,
  lives,
  labelTenure,
}: {
  events: { timestamp: number }[];
  /** Each served folder's own first and last member, whole and unfiltered —
   *  the oldest (or newest) thing a position did can sit inside a folder
   *  rather than in `events`, so the tenure misses it unless every served
   *  folder's span is read alongside the events on screen. */
  folders?: readonly { firstAt: number; lastAt: number }[] | null;
  closed?: boolean;
  /** When the position actually STARTED, for a surface whose event list is a
   *  capped slice of a longer history. Without it the tenure is measured from
   *  the oldest event on screen, which on a wallet with thousands of them is
   *  not the oldest event. */
  firstAt?: number | null;
  /** True while the position's opening balance is still in flight, or failed.
   *  The heading then states the start as an OMISSION rather than measuring
   *  it from the oldest event on screen: on a windowed page that event is the
   *  start of the last thousand, not the start of the position, and a date
   *  three years wrong reads as confidently as a right one. */
  tenurePending?: boolean;
  /** Where the position closed and opened again under the same key (a
   *  LlamaLend borrower who repaid in full and borrowed later), when the open
   *  loan began: the heading then reads "Open again since {date} · first
   *  opened {date}". Unset changes nothing. */
  reopenedAt?: number | null;
  /** Where the account emptied and started again, each stretch it held
   *  something (unix seconds; `to` null while open): the heading then names
   *  every stretch and its length ("7 Oct - 31 Oct 2025 · 24 days · again 29
   *  Sep 2026 · 1 minute"). Drawn with two or more. Unset changes nothing. */
  lives?: readonly { from: number; to: number | null }[] | null;
  /** What an open position is doing, in place of "Active" ("in the pool":
   *  "In the pool since 31 Jan '25", "In the pool for 315 days"). */
  labelTenure?: string;
}) {
  // Null until the browser mounts: the server and the first browser render
  // agree on a placeholder, then the tenure is stated (no layout shift: the
  // placeholder is the same words, invisible).
  const clock = useMountedNow();
  const tenure = useSyncExternalStore(subscribeHeadForm, readHeadTenure, dateFormOnServer);
  if (events.length === 0 && !folders?.length) return null;
  let first = events.length ? events[0].timestamp : folders![0].firstAt;
  let last = first;
  for (const e of events) {
    if (e.timestamp < first) first = e.timestamp;
    if (e.timestamp > last) last = e.timestamp;
  }
  for (const f of folders ?? []) {
    if (f.firstAt < first) first = f.firstAt;
    if (f.lastAt > last) last = f.lastAt;
  }
  if (firstAt != null && firstAt > 0 && firstAt < first) first = firstAt;
  const now = clock ?? last;
  // A duration that reads the clock: the placeholder holds the width.
  const dur = (from: number, to: number | null) =>
    to == null && clock == null ? <FigureSlot ch={7} /> : formatDuration(from, to ?? now);
  if (!tenurePending && lives && lives.length > 1) {
    // Past three, the first and the last are named and the rest counted; the
    // tip lists every one.
    const shown = lives.length > 3 ? [lives[0], lives[lives.length - 1]] : lives;
    const between = lives.length - shown.length;
    const all = lives
      .map((l) =>
        l.to == null
          ? `since ${formatDate(l.from)} (${formatDuration(l.from, now)})`
          : `${formatDateRange(l.from, l.to)} (${formatDuration(l.from, l.to)})`,
      )
      .join("; ");
    return (
      <div
        className={`flex flex-wrap items-baseline gap-x-1 gap-y-1 ${SECTION_HEADING} text-rb-500`}
        data-timeline-lives={lives.length}
        title={clock == null ? undefined : `${lives.length} stretches, each starting from an empty account: ${all}`}
      >
        {shown.map((l, i) => {
          const sameDay = l.to != null && formatDate(l.from) === formatDate(l.to);
          const when =
            l.to == null ? `since ${formatDate(l.from)}` : sameDay ? formatDate(l.from) : formatDateRange(l.from, l.to);
          return (
            <span key={l.from} className="inline-flex items-baseline gap-1">
              <span>
                {i > 0 ? "again " : l.to == null ? "Active " : ""}
                {i === 0 && l.to != null ? when.charAt(0).toUpperCase() + when.slice(1) : when}
              </span>
              <span className={HEAD_META} data-prov-exempt="">
                · {dur(l.from, l.to)}
              </span>
              {i === 0 && between > 0 && (
                <span className={HEAD_META}>
                  · {between} more {between === 1 ? "stretch" : "stretches"}
                </span>
              )}
            </span>
          );
        })}
      </div>
    );
  }
  if (!tenurePending && !closed && reopenedAt != null && reopenedAt > first) {
    return (
      <div
        className={`flex flex-wrap items-baseline gap-x-1 gap-y-1 ${SECTION_HEADING} text-rb-500`}
        data-timeline-activity-head=""
      >
        <HeadToggle
          tenure={tenure}
          date={<>Open again since {formatDateShortYear(reopenedAt)}</>}
          dur={<>Open again for {dur(reopenedAt, null)}</>}
        />
        <span className={HEAD_META}>· first opened {formatDateShortYear(first)}</span>
      </div>
    );
  }
  const lead = labelTenure ? labelTenure.charAt(0).toUpperCase() + labelTenure.slice(1) : "Active";
  return (
    // data-prov-exempt: a span between two event timestamps ("40 days"),
    // timeline chrome the coverage tripwire reads as a figure.
    <div
      className={`flex flex-wrap items-baseline gap-x-1 gap-y-1 ${SECTION_HEADING} text-rb-500`}
      data-timeline-activity-head=""
      data-prov-exempt=""
    >
      {tenurePending ? (
        <span>{closed ? "Opened" : `${lead} since`} —</span>
      ) : (
        <HeadToggle
          tenure={tenure}
          date={
            <>
              {closed ? "Opened" : `${lead} since`} {formatDateShortYear(first)}
            </>
          }
          dur={
            <>
              {closed ? "Open" : lead} for {closed ? dur(first, last) : dur(first, null)}
            </>
          }
        />
      )}
    </div>
  );
}

/** Which display flags a surface exposes in its eye-menu. */
export interface TimelineDisplayItem {
  key: TimelineDisplayKey;
  label: string;
  /** Open a group of its own under a rule. */
  separatorBefore?: boolean;
}

/** The run-collapse toggle. Not part of any shared preset — ChainTruthTimeline
 *  appends it only on a page that groups in the browser (defines `runs`, and
 *  was not answered in folders — rails-ops decision 0021). */

/** The market-note item, under a rule after the rest (rails-ops TO-DO-ui-jobs
 *  item 118). ChainTruthTimeline appends it on a page that has notes. Notes
 *  are not events, so they stay out of the Type filter, the count and the
 *  exports; this is their only switch. */
export const MARKET_NOTE_ITEMS: TimelineDisplayItem[] = [
  { key: "showMarketNotes", label: "Market notes", separatorBefore: true },
];

/** The row's stamp (event-card.tsx): one choice of three, at the top of every
 *  family's Display menu. */
const ROW_STAMP_OPTIONS: { key: RowStamp; label: string }[] = [
  { key: "number", label: "Event number" },
  { key: "date", label: "Date and time" },
  { key: "tx", label: "Transaction hash" },
];

/** "Figures first": the default tab of every family's opened card
 *  (event-card.tsx, ui-jobs 370), so every preset carries it, last. */
export const FIGURES_FIRST_ITEM: TimelineDisplayItem = { key: "figuresFirst", label: "Figures first" };

/** Display flags the chain-state timeline exposes: the ones with a render path
 *  on every family's cards (Morpho, MakerDAO, Aave V3 + Spark, the Liquity
 *  forks, Liquity V1, Polaris). USD and the spine's values always show, so
 *  Figures first is the one switch, under the row's stamp. */
export const CHAIN_TRUTH_DISPLAY_ITEMS: TimelineDisplayItem[] = [FIGURES_FIRST_ITEM];

/** "Mark pETH account links" (ui-jobs 872): adds or removes the hairline
 *  border on a Polaris position's amounts that moved pETH or fpETH with the
 *  owner's wallet; the amounts link either way. The CDP, deposit and
 *  reserve-loan pages add it after the preset. */
export const PETH_ACCOUNT_LINKS_ITEM: TimelineDisplayItem = {
  key: "showPethAccountLinks",
  label: "Mark pETH account links",
};

/** Runs of like events as one row, beside a pane. */
const GROUP_EVENTS_ITEM: TimelineDisplayItem = { key: "groupEvents", label: "Group like events" };
/** The list's scroll chooses the event the pane shows. */
const SYNC_ITEM: TimelineDisplayItem = { key: "syncTimeline", label: "Sync timeline" };

/** The Display section of the timeline's sheet beside a pane: a switch each. The
 *  pane states the row's number, date and hash, and its tab is the one shown, so
 *  neither is a choice there. */
function TimelineDisplaySwitches({ items }: { items: TimelineDisplayItem[] }) {
  const display = useTimelineDisplay();
  // "Sync timeline" is a choice only where the event stands beside the list.
  const besidePane = useEventPaneState((s) => s.place === "side");
  return (
    <ul className="divide-y divide-rb-200 dark:divide-rb-800">
      {[...(besidePane ? [SYNC_ITEM] : []), GROUP_EVENTS_ITEM, ...items.filter((it) => it !== FIGURES_FIRST_ITEM)].map(
        (it) => (
          <li key={it.key}>
            <SwitchRow
              label={it.label}
              on={display[it.key]}
              onPress={() => display.toggle(it.key)}
              data-display-switch={it.key}
            />
          </li>
        ),
      )}
    </ul>
  );
}

/** The shared display "eye" menu — one FilterDropdown: the row's stamp, then a
 *  chosen subset of the timeline-display flags. Replaces the per-protocol TimelineDisplayToggle
 *  copies; callers pass only the flags that have a render path on their cards. */
export function TimelineDisplayMenu({ items }: { items: TimelineDisplayItem[] }) {
  const display = useTimelineDisplay();
  const selected = new Set<string>([display.rowStamp, ...items.filter((it) => display[it.key]).map((it) => it.key)]);
  const options: FilterOption[] = [
    ...ROW_STAMP_OPTIONS.map((o) => ({ ...o, choice: "Each row shows" })),
    ...items.map((it, i) => ({
      key: it.key,
      label: it.label,
      separatorBefore: i === 0 || it.separatorBefore,
    })),
  ];
  return (
    <FilterDropdown
      label="Display"
      anatomy="L1.9"
      options={options}
      selected={selected}
      onSelect={() => {}}
      multi
      minimal
      showLabel
      triggerTitle="Choose what each timeline row shows"
      align="right"
      variant="pill"
      triggerIcon={<DisplaySettingsIcon size={16} />}
      onToggle={(key) => {
        const chosen = ROW_STAMP_OPTIONS.find((o) => o.key === key);
        if (chosen) display.setRowStamp(chosen.key);
        else display.toggle(key as TimelineDisplayKey);
      }}
    />
  );
}

export interface TimelineToolbarProps {
  /** The second path a month click can take, on a page that can read a month
   *  from the index as its own segment (decision 0019, amendment 2026-09-25).
   *  Omitted, the grid filters the loaded rows and nothing else. */
  monthReach?: TimelineMonthReach;
  tl: TimelineEventsState;
  /** Display flags to expose in the eye-menu (only ones with a render path). */
  displayItems: TimelineDisplayItem[];
  /** Optional left-side eyebrow (e.g. "replayed from chain"). */
  leading?: React.ReactNode;
  /** The timeline's row in a docked bar (event-pane.tsx), led by "Timeline
   *  settings": its panel and the dates open as a part of the bar, one at a
   *  time (strip-part.tsx). */
  oneRow?: boolean;
  /** A control beside Display, before it (the "Sync to chart" button). */
  beforeDisplay?: React.ReactNode;
  /** The 30-day projection's switch (ui-jobs 733), between beforeDisplay and
   *  Display: a display control, outside Clear all and the URL. */
  projection?: React.ReactNode;
  /** The count an unapplied view would give (ChainTruthTimeline's
   *  `countDraft`); the editors read "Apply" without it. */
  countDraft?: (view: TimelineAxesView) => DraftCount | Promise<DraftCount>;
  /** The filters' panel or sheet opened, or closed. */
  onFiltersOpen?: (open: boolean) => void;
  /** A title on the count line, for a family whose count is a true but
   *  surprising number (see ChainTruthTimelineProps.countTooltip). Unset
   *  renders identically to today. */
  countTooltip?: string;
  /** Words after an unfiltered whole-history count (ChainTruthTimelineProps.countDetail). */
  countDetail?: string;
  /** A line under the count (`CountNote`). A page that sets `countTooltip` too
   *  must shrink the note's button, whose reach goes up over the count. */
  countNote?: ReactNode;
  /** A picture of the strip (the home page's live example): the leading words
   *  and the position's whole count, no controls. */
  still?: boolean;
  /** The Date pill is held back while the page's Lifetime flows panel reads
   *  (`timelineDates`, ui-jobs 764): its place stays empty so the row does not
   *  move when it arrives. */
  datesHeld?: boolean;
  /** The page's read of the events past its cut, offered in the Date panel
   *  where months are not loaded. */
  loadOlder?: { state: "idle" | "loading" | "failed"; load: () => void };
  /** The chart's cut as a set pill (L2.1), in the Date pill's slot on a
   *  timeline the chart ties to (ui-jobs 764). */
  cutPill?: React.ReactNode;
}

/**
 * The count line, and the one place on this strip where two GRAINS meet.
 *
 * `useTimelineEvents` hands over two numbers that are deliberately not the same
 * kind of thing, and says so in its own comments:
 *   - `totalCount` = `openingCount + sortedEvents.length` — the POSITION's own
 *     event count, the rows before the cut included (the opening balance on the
 *     window arm, `olderCount` on the arms that trim server-side).
 *   - `filteredCount` = how many of the LOADED rows survive the filters. A
 *     filter does not re-cut the opening balance (a statement does not
 *     re-filter its brought-forward line), so this can only ever be the page's.
 *
 * ⚠️⚠️ Joining those two with the word "of" states a falsehood, and did until
 * 2026-08-31: the deepest Spark wallet renders 1,000 of its 28,179 events, and
 * hiding USDT — which the menu correctly reports as 14,559 events — read
 * "563 of 28,179", implying 27,616 events had been removed. The same line hid a
 * second one: in `pending`/`failed` the opening balance has not arrived, so
 * `openingCount` is 0 and `totalCount` collapses to the window's own 1,000 —
 * a window's count presented as the position's, the exact thing
 * `timeline-opening-balance.ts` forbids.
 *
 * So: a ratio is only ever printed between two counts of the SAME set. On a
 * cut page the unfiltered line is the one ratio that IS of one set — the
 * listed rows over the position's events — and reads "Showing 1,000 of 3,342
 * events" (rails-ops decision 0019, amended 2026-09-10: one cut of 1,000 on
 * every arm, the boundary card the only mechanism past it). Filtered, the
 * ratio is over the listed rows and the position's total stands BESIDE it.
 * "Listed" is the boundary card's own word for the drawn rows, so the two
 * surfaces agree.
 *
 *   whole history        3,342 events                    120 of 3,342 events
 *   cut, total known     Showing 1,000 of 3,342 events   Showing 120 of 1,000 listed · 3,342 events
 *   cut, total a floor   Showing 1,000 of at least 3,342 events
 *   cut, total pending   Showing 1,000 listed            Showing 120 of 1,000 listed
 *   grouped              Showing 942 rows of 106,518 events
 *
 * THE GROUPED LINE STATES ITS UNIT, because on those pages the two counts are
 * counts of DIFFERENT THINGS and the reader can see it: decision 0019's
 * evening amendment made the cut count ROWS, where a folder is one row
 * standing for up to a hundred events. "Showing 942 of 106,518 events" would
 * be false — 942 rows cover far more than 942 events — so the noun is named
 * on the left. Where grouping produced no folder at all the two counts are
 * the same set again and the line is exactly the one above it; the filtered
 * line is unchanged either way, because a filter narrows EVENTS and the
 * ratio it prints is over events on both sides.
 *
 * The position's total is a lifetime figure: on the window arm it is stated
 * only once the opening balance is in hand and never guessed at from the
 * window; on the trimmed arms it is known synchronously, "at least" where the
 * arm could only bound it (`olderCountIsFloor`).
 */
/** What state the count line is in, as two facts a machine can read.
 *
 *  A page mid-settle and a page settled both draw a list and both state a
 *  count; only the PROSE says which is which, and a reader that sniffs prose
 *  reads "Showing 1,004 listed" as a finding rather than as a page whose
 *  lifetime figures have not landed yet (§38, 2026-09-20: three checks of the
 *  served-folders arm failed that way under load). The count line and the
 *  markers the toolbar stamps beside it come from HERE, so the two cannot
 *  drift: what a verifier waits for and what a reader is told are one fact. */
export type EventCountState = {
  /** `known` — the position's lifetime figures are in hand; `pending` — the
   *  window's opening balance has not arrived, so the line can only state
   *  what is listed; `floor` — the arm could bound the total, not read it,
   *  and the line says "at least". */
  total: "known" | "pending" | "floor";
  /** `rows` where the index grouped something, so the two counts are counts
   *  of different things and the line names its noun; `events` otherwise. */
  unit: "rows" | "events";
  /** `floor` while the filtered numerator is still missing members of a
   *  folder the filter splits — they are being read, and the line says "at
   *  least"; `exact` otherwise, and always when nothing is filtered. */
  shown: "exact" | "floor";
};

/** What an unapplied view would leave; `floor` where that is a lower bound. */
export interface DraftCount {
  count: number;
  floor: boolean;
}

export function eventCountState(tl: TimelineEventsState): EventCountState {
  const windowed = tl.historyWindow.state !== "whole";
  const totalKnown = windowed ? lifetimeFiguresKnown(tl.historyWindow) : true;
  const grouped = tl.servedRowCount != null && tl.servedRowCount !== tl.servedEventCount;
  return {
    total: !totalKnown ? "pending" : !windowed && tl.olderCountIsFloor ? "floor" : "known",
    unit: grouped ? "rows" : "events",
    shown: tl.isFiltered && tl.filteredCountIsFloor ? "floor" : "exact",
  };
}

/** The span the loaded rows cover, from the loose events and the served
 *  folders, in the line's own date register: "14 Nov 2025 to 24 Sep 2026".
 *  Null when nothing is loaded. */
function loadedSpanText(tl: TimelineEventsState): string | null {
  let first = tl.sortedEvents.length ? tl.sortedEvents[0].timestamp : Infinity;
  let last = tl.sortedEvents.length ? tl.sortedEvents[tl.sortedEvents.length - 1].timestamp : -Infinity;
  if (tl.servedSpan) {
    first = Math.min(first, tl.servedSpan.firstAt);
    last = Math.max(last, tl.servedSpan.lastAt);
  }
  if (!Number.isFinite(first)) return null;
  const day = (ts: number) => formatDate(ts);
  const a = day(first);
  const b = day(last);
  return a === b ? a : `${a} to ${b}`;
}

export function eventCountLine(tl: TimelineEventsState): string {
  const n = (v: number) => v.toLocaleString("en-US");
  const windowed = tl.historyWindow.state !== "whole";
  // A SEGMENT states its month and what of it is on the page, in time
  // (decision 0019, amendment 2026-09-24). The month's count is a fact the
  // life holds; what the page could carry is never a number here.
  if (tl.historyWindow.state === "span") {
    const span = tl.historyWindow.span;
    if (!tl.isFiltered) return segmentStatement(span);
    const shownNow = `${tl.filteredCountIsFloor ? "at least " : ""}${n(tl.filteredCount)}`;
    const loaded = loadedDaysStatement(span);
    return `Showing ${shownNow} of ${span.month.label}${loaded ? `, ${loaded} loaded` : ""}`;
  }
  // Both halves of every ratio below count the loaded rows, so it is a true
  // one. `servedEventCount` and not `sortedEvents.length`, because on a
  // grouped page the folder members are drawn too and the list covers them.
  //
  // On a grouped page the FILTERED numerator counts folder members too: each
  // standing folder's share is read off its header where the header can say,
  // and off its members where it cannot (ChainTruthTimeline, via
  // `filteredEventCount` in lib/shared/timeline-folder-filter.ts). Until the
  // last of those members lands the figure is a floor and says "at least".
  // Before 2026-09-21 it counted the loose events alone, so a folder of four
  // supplies and ninety-six transfers stood under a supplies-only filter
  // without its four members joining the count — and every filter read low on
  // the families that serve folders (Moonwell Base 0x719eae70d4a83f35bf82a2740699f5db84be919d,
  // liquidations only: "21 of 2,407 events" beside 24 folders holding 596).
  const listed = tl.servedEventCount;
  // A list read by place has gaps, so no one span says what is held.
  if (tl.gapped) {
    const of = `${n(tl.totalCount)} events`;
    if (!tl.isFiltered || tl.reach === "failed") return of;
    if (tl.reach === "reading") return `Filtering ${of}`;
    if (tl.reach === "life") return `Showing ${n(tl.filteredCount)} of ${of}`;
    return `Showing ${tl.filteredCountIsFloor ? "at least " : ""}${n(tl.filteredCount)} of ${n(listed)} loaded · ${of}`;
  }
  const shown = `${tl.filteredCountIsFloor ? "at least " : ""}${n(tl.filteredCount)}`;
  // A server-trimmed list that carries no opening balance — the Base replays,
  // the vault window, a `limit` fetch. The whole total is known synchronously.
  const older = !windowed && (tl.olderCount > 0 || tl.olderCountIsFloor);
  if (!windowed && !older) {
    const noun = tl.totalCount === 1 ? "event" : "events";
    return tl.isFiltered ? `${shown} of ${n(tl.totalCount)} ${noun}` : `${n(tl.totalCount)} ${noun}`;
  }
  // The three predicates come from `eventCountState`, so the line and the
  // markers stamped beside it state the same thing. Rows and events part
  // company only where the index actually grouped something — see the note
  // above.
  const state = eventCountState(tl);
  const totalKnown = state.total !== "pending";
  const atLeast = state.total === "floor" ? "at least " : "";
  // A WINDOWED page states the time its rows cover, never how many the
  // preload carries: the cut is a server guard on one answer, not a figure
  // for the reader (decision 0019, amendment 2026-09-24). "Showing 1,000 of
  // 3,342 events" and "Showing 942 rows of 106,518 events" both named it and
  // both went with that amendment.
  const loaded = loadedSpanText(tl);
  if (!tl.isFiltered) {
    if (!totalKnown) return loaded ? `Loaded ${loaded}` : `Showing ${n(listed)} listed`;
    const total = `${atLeast}${n(tl.totalCount)} events`;
    return loaded ? `${total} · loaded ${loaded}` : total;
  }
  const head = loaded ? `Showing ${shown} of ${loaded}` : `Showing ${shown} of ${n(listed)} listed`;
  return totalKnown ? `${head} · ${atLeast}${n(tl.totalCount)} events` : head;
}

// Tiny month-index arithmetic, deliberately NOT imported from
// transaction-heatmap.tsx: that module is the LAZY boundary (loaded only
// after a Date press, see timeline-navigator.tsx's own note), and this
// toolbar renders eagerly on every detail page. Importing even one named
// export risks the bundler keeping the whole heatmap component in the
// eager chunk. The three lines below mirror monthStartTs/monthEndTs/
// monthIdxOf there exactly; if those change, change these too.
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthStartOfIdx = (idx: number): number => Math.floor(Date.UTC(Math.floor(idx / 12), idx % 12, 1) / 1000);
const monthEndOfIdx = (idx: number): number => Math.floor(Date.UTC(Math.floor(idx / 12), (idx % 12) + 1, 1) / 1000) - 1;
const monthIdxOfTs = (ts: number): number => {
  const d = new Date(ts * 1000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/** The Date button's words for a range: one calendar month reads as that
 *  month ("Jul 2023"), anything else as its two days ("1 Oct – 31 Oct"). */
export function dateRangeLabel(range: [number, number]): string {
  const idx = monthIdxOfTs(range[0]);
  return range[0] === monthStartOfIdx(idx) && range[1] === monthEndOfIdx(idx)
    ? `${MONTH_SHORT[idx % 12]} ${Math.floor(idx / 12)}`
    : `${formatDayMonth(range[0])} – ${formatDayMonth(range[1])}`;
}

/** What a phone's docked strip shows of the count line where the whole is over
 *  `max` characters, else null: `filtered`, a filtered line's count with its noun,
 *  or the longest start of the line that ends after the count (`base` characters,
 *  a family's words following) or before a "·" or ";", so that no figure or date
 *  is split. Null too where the line has no such start. */
export function stripCount(line: string, base: number, max: number, filtered: string | null): string | null {
  if (line.length <= max) return null;
  if (filtered) return filtered;
  const cuts = [base < line.length ? base : -1, line.lastIndexOf(" · "), line.indexOf("; ")];
  const at = Math.max(...cuts.filter((c) => c <= max));
  return at > 0 ? line.slice(0, at) : null;
}

/** A line under the count, at the foot of the count's row, which keeps its height
 *  and raises the count to make the room: the line comes, goes and changes its
 *  words over nothing below the row and without moving the strip or the list.
 *  `end`: beside a pane it wraps where the list is too narrow, and ends with the
 *  count, on the list's edge or before the date's button, and the settings'
 *  button takes the presses where they meet. The pills' line keeps clear of it. */
export function CountNote({ end, children }: { end?: "edge" | "button"; children: ReactNode }) {
  return (
    <span
      className={`absolute text-xs leading-4 text-rb-500 ${end ? `pointer-events-none top-8 w-max text-right sm:top-7.5 ${end === "button" ? "right-11 max-w-[calc(100%-2rem)]" : "right-0 max-w-full"} z-10 [&_button]:pointer-events-auto` : "bottom-0 left-0 whitespace-nowrap rounded-sm bg-background sm:left-auto sm:right-0"}`}
      data-count-note=""
    >
      {children}
    </span>
  );
}

/** The space between a pill and what stands beside it (gap-2). */
const PILL_GAP = 8;
/** One line of the note under the count (leading-4). */
const NOTE_LINE = 16;

/** The list's width beside its pane (`PaneSplit`'s two columns, event-pane.tsx). */
const LIST_WIDTH = "md:w-[calc(50%-0.75rem)] lg:w-[calc(50%-1.25rem)]";

export function TimelineToolbar({
  tl,
  displayItems,
  leading,
  oneRow = false,
  beforeDisplay,
  projection,
  countDraft,
  onFiltersOpen,
  countTooltip,
  countDetail,
  countNote,
  monthReach,
  still,
  datesHeld,
  loadOlder,
  cutPill,
}: TimelineToolbarProps) {
  const dateActive = tl.dateRange !== null;
  // The second path (decision 0019, amendment 2026-09-25) sets no
  // `dateRange` at all — the page reads the month as its own segment
  // instead — so a picked month read that way leaves `dateActive` false.
  // The button needs the reach's own month too, or the Date button read
  // "Date" while the grid it opens stood on a month underneath it (Miles,
  // 2026-09-25).
  const segmentMonth = monthReach?.month ?? null;
  const filterActive = dateActive || segmentMonth != null;
  const monthLabel = (idx: number) => `${MONTH_SHORT[idx % 12]} ${Math.floor(idx / 12)}`;
  // On a phone the panel is a live sheet rather than a dropdown — the same
  // register as the filter menus beside it.
  const isPhone = useMediaQuery(PHONE_QUERY) && !oneRow;
  // A direct filter that IS one calendar month reads as that month — "Jul
  // 2023" — the same as a segment read does, since the reader picked the same
  // kind of thing either path (`dateRangeLabel`).
  const dateLabel = dateActive
    ? dateRangeLabel(tl.dateRange!)
    : segmentMonth != null
      ? monthLabel(segmentMonth)
      : "Dates";
  // A still strip's rows are the newest few of the history, so it states the
  // whole count the page's strip states.
  const baseCountLine = still
    ? `${tl.totalCount.toLocaleString("en-US")} ${tl.totalCount === 1 ? "event" : "events"}`
    : eventCountLine(tl);
  const countLine =
    countDetail && !tl.isFiltered && tl.historyWindow.state === "whole" && (tl.olderCount === 0 || tl.olderCountIsFloor)
      ? `${baseCountLine}${countDetail}`
      : baseCountLine;
  const countState = eventCountState(tl);
  // Inert until this strip's handlers are attached. A detail page is the widest
  // window on the site — it carries the most JS, so it is the last thing to come
  // alive (measured 1.8s at 4× CPU on slow 4G).
  const hydrated = useHydrated();
  // Where the filters open from sm: under the row, above the events.
  const [sheetSlot, setSheetSlot] = useState<HTMLDivElement | null>(null);
  // While that panel is open the row's other controls stand back (ui-jobs 801).
  const [panelOpen, setPanelOpen] = useState(false);
  const openFilters = useRef<((axis: string) => void) | null>(null);

  // The axes as the listings' pills (ui-jobs 735); see timeline-filter-bar.tsx.
  const model = timelineFilterModel(tl);
  // The editors' "Show 12": the list's count until a draft changes, then the
  // draft's by the applied count's rule (`countDraft`). "Apply" where a folder
  // the view splits is unread, so the figure would be a floor.
  const draftBase =
    countDraft && !tl.filteredCountIsFloor && tl.reach !== "reading" && tl.reach !== "failed"
      ? {
          total: tl.isFiltered ? tl.filteredCount : tl.gapped ? tl.totalCount : tl.servedEventCount,
          noun: "events",
        }
      : undefined;
  const countFor = countDraft
    ? (draft: TimelineFilters) => {
        const r = countDraft(draftAxesView(tl, draft));
        const said = (d: DraftCount) => (d.floor ? Promise.reject(new Error("floor")) : d.count);
        return r instanceof Promise ? r.then(said) : said(r);
      }
    : undefined;
  const clearDate = () => {
    tl.setDateRange(null);
    monthReach?.onReset?.();
  };
  const axesSet = model.dimensions.filter((d) => d.get(model.filters).length > 0).length;
  // A page's hide-by-id filter (the Polaris pETH account's `?box=route:`
  // filter, ui-jobs 938) counts as one set filter, and Clear all clears it.
  const setCount = axesSet + (filterActive ? 1 : 0) + (tl.clearHideIds ? 1 : 0);
  const clearAll = () => {
    clearTimelineFilters(model);
    if (filterActive) clearDate();
    tl.clearHideIds?.();
  };
  // In a phone's docked strip the words take two lines of the row at most, and
  // one with a line under them. Where two lines cannot hold the line at 320px a
  // shorter one is shown and the whole is read out.
  const listed = `${tl.filteredCountIsFloor ? "At least" : "Showing"} ${tl.filteredCount.toLocaleString("en-US")} ${tl.filteredCount === 1 ? "event" : "events"}`;
  const short = oneRow
    ? stripCount(
        countLine,
        baseCountLine.length,
        setCount > 0 ? 24 : 34,
        tl.isFiltered && countLine.includes(" of ") ? listed : null,
      )
    : null;
  // On the narrowest phone a line under the count and the date's button leave the
  // count room for the matches alone.
  const least =
    oneRow && countNote && tl.datesAxis && !filterActive && tl.isFiltered
      ? `${tl.filteredCount.toLocaleString("en-US")}${tl.filteredCountIsFloor ? "+" : ""} ${tl.filteredCount === 1 ? "event" : "events"}`
      : null;
  const countWords =
    short || least ? (
      <>
        {/* Drawn from an attribute, so the line's text is the whole line. */}
        <span
          className={`before:content-[attr(data-short)] sm:hidden ${least ? "@max-xs:hidden" : ""}`}
          data-short={short ?? countLine}
          aria-hidden="true"
        />
        {least && (
          <span
            className="text-xs before:content-[attr(data-short)] @xs:hidden"
            data-short={least}
            aria-hidden="true"
          />
        )}
        <span className="max-sm:sr-only">{countLine}</span>
      </>
    ) : (
      countLine
    );
  const countText = `text-sm tabular-nums ${PILL_MUTED} ${
    oneRow ? `max-sm:text-right max-sm:text-balance ${countNote ? "max-sm:line-clamp-1" : "max-sm:line-clamp-2"}` : ""
  }`;
  // data-prov-exempt: the count line is an index row count ("180 events",
  // "12 of 340 events"), the "event numbers" class, not a chain-state figure.
  // Stamped here so a timeline nested inside a page-level receipts scope (the
  // Vaults position page) is not asked for a receipt for how many rows it
  // has. The data-timeline-* markers are the line's state, for anything
  // reading this page rather than looking at it (`eventCountState`).
  const countNode = (
    <span
      data-prov-exempt=""
      data-timeline-total={countState.total}
      data-timeline-unit={countState.unit}
      data-timeline-shown={countState.shown}
      data-anatomy="L1.2"
      className={`inline-flex items-center gap-2 sm:whitespace-nowrap ${still ? CARD_INSET_START : ""}`}
    >
      {countTooltip ? (
        <RevealTip tip={countTooltip} className={countText}>
          {countWords}
        </RevealTip>
      ) : (
        <span className={countText}>{countWords}</span>
      )}
    </span>
  );

  // ── The date control ─────────────────────────────────────────────────────
  //
  // ONE CONTROL. This strip's Date button opens the NAVIGATOR PANEL — the
  // month matrix plus an editable date spread — as a dropdown the full width
  // of the timeline, floating over the rows.
  //
  // ⚠️ IT WAS `?nav=1` UNTIL 2026-09-11, and the flag is gone rather than
  // defaulted-on: a flag nobody can turn off is a branch that rots. What it
  // replaced was an INLINE heatmap that opened below the strip and pushed the
  // rows down, and that stood open for as long as a range was selected. Both
  // are deleted. One grammar, everywhere — the same thing the filter menus
  // beside it do, opened by a press and closed by one.
  //
  // The panel used to STAND above the rows permanently, mounted as a sibling
  // of them in ChainTruthTimeline. It floats now, and the second path a month
  // click can take travels here as a prop (`monthReach`), because the strip
  // owns the button.
  //
  // Opened only by a press: it covers the rows, and a panel that sprang open
  // at every selection would take the page away from a reader who had just
  // filtered it.
  const datePanelOpen = tl.heatmapOpen;

  // ── The dropdown's two ways out ──────────────────────────────────────────
  // A press anywhere outside this strip, and Escape. `stripRef` wraps the
  // whole strip rather than the button alone, so the button's own press is
  // "inside" and toggles once instead of closing and reopening in the same
  // gesture. Neither is armed on a phone: the panel is a MobileSheet there,
  // whose portal content renders under document.body — outside `stripRef`
  // entirely — so a press inside the sheet would read as a press outside.
  const stripRef = useRef<HTMLDivElement>(null);
  const dropdownOpen = tl.heatmapOpen && !isPhone;
  useEffect(() => {
    if (!dropdownOpen) return;
    const away = (e: PointerEvent) => {
      if (stripRef.current && !stripRef.current.contains(e.target as Node)) tl.toggleHeatmap();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") tl.toggleHeatmap();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
    // `tl.toggleHeatmap` is stable for a given hook instance; listing it keeps
    // the effect honest without re-arming on every render.
  }, [dropdownOpen, tl.toggleHeatmap]);

  // The heading states no count at rest: the pane counts the events. It does
  // where a filter narrows them, the page holds a part of them, or the count has
  // a line under it.
  const countHidden = !countNote && !tl.isFiltered && tl.historyWindow.state === "whole" && countLine.length > 0;
  /** The date's mark at the row's right end, until a date is set and its pill stands. */
  const dateMark = tl.datesAxis && !filterActive;
  const pillsDrawn = setCount > 0 || cutPill != null;
  // A line under the count that would reach the pill beside the button sends the
  // pill to its own line, and one the list is too narrow for wraps, with room made
  // under it. The pill stays there while a filter is set, whatever the line says next.
  const rowRef = useRef<HTMLDivElement>(null);
  const [pillsUnder, setPillsUnder] = useState(false);
  const [noteExtra, setNoteExtra] = useState(0);
  const hasNote = Boolean(countNote);
  useLayoutEffect(() => {
    if (!pillsDrawn) setPillsUnder(false);
    if (!pillsDrawn && !hasNote) setNoteExtra(0);
    const [button, note, pills] = ["filter-sheet-open", "count-note", "pill-row"].map((hook) =>
      rowRef.current?.querySelector<HTMLElement>(`[data-${hook}]`),
    );
    if (!hasNote || !button || !note) return;
    const fit = () => {
      // By whole lines: a line whose words are still to come stands a little taller.
      setNoteExtra(Math.max(0, Math.round(note.offsetHeight / NOTE_LINE) - 1) * NOTE_LINE);
      if (!pills) return;
      const pillsEnd = button.getBoundingClientRect().right + pills.scrollWidth + 2 * PILL_GAP;
      setPillsUnder((under) => under || pillsEnd > note.getBoundingClientRect().left);
    };
    fit();
    const seen = new ResizeObserver(fit);
    for (const el of [rowRef.current!, note, ...(pills ? [pills] : [])]) seen.observe(el);
    return () => seen.disconnect();
  }, [pillsDrawn, hasNote]);
  const beside = setCount <= 1 && !pillsUnder;
  const displayControls = !still && (beforeDisplay != null || projection != null || displayItems.length > 0) && (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      {beforeDisplay}
      {/* The 30-day projection's switch (ui-jobs 733): outside Clear all and
          the URL, so it sits with the display controls. */}
      {projection}
      {displayItems.length > 0 && <TimelineDisplayMenu items={displayItems} />}
    </div>
  );

  if (oneRow && !still)
    return (
      <div ref={stripRef} className="relative" data-anatomy="L1" {...ctrlWaking(hydrated)}>
        {/* The row over the list, as wide as it: the settings' button at its left
            end in the heading's place, the count at its right. One set pill
            stands after the button in a wide list, where the line under the count
            leaves it room; otherwise the pills take the line under it. */}
        <div ref={rowRef} className={`@container relative ${LIST_WIDTH}`} data-filters-keep="">
          <div
            className={`flex flex-wrap items-center gap-x-2 ${dateMark ? "pr-11" : ""}`}
            style={{ paddingBottom: pillsDrawn ? 0 : noteExtra }}
          >
            <h2 className="sr-only" data-anatomy="L1.1">
              Timeline
            </h2>
            {/* Its mark stands on the list's edge. */}
            <div className="-ml-3 shrink-0">
              <TimelineFilterSheet
                model={model}
                slot={sheetSlot}
                live
                label="Timeline settings"
                openRef={openFilters}
                extra={{
                  title: "Display",
                  anatomy: "L1.9",
                  node: <TimelineDisplaySwitches items={displayItems} />,
                }}
                yields={dropdownOpen}
                onOpenChange={onFiltersOpen}
                onPanelOpenChange={(o) => {
                  setPanelOpen(o);
                  if (o && tl.heatmapOpen) tl.toggleHeatmap();
                }}
              />
            </div>
            <span
              className={
                countHidden
                  ? "sr-only"
                  : `ml-auto flex min-h-11 min-w-0 flex-1 items-center justify-end sm:min-h-10 ${beside ? "@lg:order-last" : ""} ${countNote ? "pb-4" : ""}`
              }
            >
              {countNode}
              {countNote && <CountNote end={dateMark ? "button" : "edge"}>{countNote}</CountNote>}
            </span>
            {pillsDrawn && (
              <div
                className={`flex min-w-0 items-center gap-2 pt-1.5 ${dateMark ? "-mr-11 basis-[calc(100%+2.75rem)]" : "basis-full"} ${beside ? "@lg:mr-0 @lg:basis-auto @lg:pt-0" : ""}`}
                style={{ marginTop: beside ? 0 : noteExtra }}
              >
                <div
                  className="flex min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] @lg:flex-wrap [&::-webkit-scrollbar]:hidden"
                  data-pill-row=""
                  data-anatomy="N1.2"
                >
                  <TimelineAxisPills model={model} onEdit={(axis) => openFilters.current?.(axis)} />
                  {tl.datesAxis && filterActive && (
                    <FilterPill
                      name="Date"
                      anatomy="L1.7"
                      openData={{ "data-date-control": "" }}
                      state="set"
                      locked={false}
                      label="Date"
                      value={dateLabel}
                      spoken={`Date ${dateLabel}`}
                      expanded={datePanelOpen}
                      onOpen={tl.toggleHeatmap}
                      onRemove={clearDate}
                    />
                  )}
                  {!tl.datesAxis && cutPill}
                </div>
                {setCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className={`text-sm font-medium ${INPLACE_TEXT} shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${setCount < 2 ? "sm:hidden" : ""}`}
                    data-pill-clear=""
                    data-anatomy="L1.12"
                  >
                    <span className="sm:hidden">Reset</span>
                    <span className="max-sm:hidden">Clear all</span>
                  </button>
                )}
              </div>
            )}
          </div>
          {/* Its mark ends on the list's edge. */}
          {dateMark && (
            <button
              type="button"
              onClick={tl.toggleHeatmap}
              className={`${PILL_ICON_BUTTON} ${STRIP_BUTTON} absolute top-0 -right-3`}
              aria-haspopup="dialog"
              aria-expanded={datePanelOpen}
              aria-label="Add Date filter"
              title="Date"
              data-pill-open=""
              data-date-control=""
              data-anatomy="L1.7"
            >
              <CalendarDays className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          )}
        </div>
        <StripPart open={panelOpen ? "filters" : dropdownOpen ? "dates" : null}>
          <div ref={setSheetSlot} data-filter-sheet-slot="" />
          {tl.datesAxis && dropdownOpen && (
            <div data-nav-dropdown="" data-anatomy="L1.8" className="pt-1 pb-4">
              <TimelineNavigatorPanel tl={tl} reach={monthReach} loadOlder={loadOlder} />
            </div>
          )}
        </StripPart>
      </div>
    );

  return (
    <div ref={stripRef} className="relative space-y-3" data-anatomy="L1" {...ctrlWaking(hydrated)}>
      {/* The heading line (Miles, 18 Nov 2026): the leading words inset
          CARD_INSET_START at the left, the display controls at the right. */}
      {(leading != null || displayControls) && (
        <div className="flex items-center gap-2">
          <div className={`min-w-0 ${CARD_INSET_START}`} data-anatomy="L1.1">
            {leading}
          </div>
          {displayControls}
        </div>
      )}
      {still ? (
        countNode
      ) : (
        // The listings' pill row (N1, ui-jobs 735): [axis pills] [Date]
        // [Clear all] and the count at the right end. Below sm the pills
        // scroll sideways behind the Filters button, and Reset and the count
        // take the line under them, at its left as the listings set it.
        <div
          className="group/toolbar flex flex-wrap items-center gap-x-2 gap-y-1"
          data-filters-open={panelOpen ? "" : undefined}
        >
          <div className="relative max-sm:-mx-4 max-sm:min-w-0 max-sm:basis-[calc(100%+2rem)] sm:contents">
            <div
              className="flex items-center gap-2 overflow-x-auto px-4 max-sm:-my-1 max-sm:py-1 [scrollbar-width:none] sm:contents [&::-webkit-scrollbar]:hidden"
              data-pill-row=""
              data-anatomy="N1.2"
            >
              <TimelineFilterSheet
                model={model}
                count={draftBase}
                countFor={countFor}
                slot={sheetSlot}
                onPanelOpenChange={(o) => {
                  setPanelOpen(o);
                  // One editor at a time: the Date navigator closes.
                  if (o && tl.heatmapOpen) tl.toggleHeatmap();
                }}
              />
              <TimelineAxisPills model={model} count={draftBase} countFor={countFor} inert={panelOpen} />
              {/* At rest the Date is a round icon button (ui-jobs 801), in the
                  pill's wrapper so its hooks stand where a pill's do. */}
              {tl.datesAxis && !filterActive && (
                <div
                  className={`relative shrink-0 ${PANEL_OPEN_DIM}`}
                  inert={panelOpen}
                  data-filter-pill="Date"
                  data-pill-state="unset"
                  data-anatomy="N1.10 L1.7"
                >
                  <button
                    type="button"
                    onClick={tl.toggleHeatmap}
                    className={PILL_ICON_BUTTON}
                    aria-haspopup="dialog"
                    aria-expanded={datePanelOpen}
                    aria-label="Add Date filter"
                    title="Date"
                    data-pill-open=""
                    data-date-control=""
                  >
                    <CalendarDays className="w-[18px] h-[18px]" aria-hidden="true" />
                  </button>
                </div>
              )}
              {tl.datesAxis && filterActive && (
                <FilterPill
                  name="Date"
                  anatomy="L1.7"
                  openData={{ "data-date-control": "" }}
                  state="set"
                  inert={panelOpen}
                  locked={false}
                  label="Date"
                  value={dateLabel}
                  spoken={`Date ${dateLabel}`}
                  expanded={datePanelOpen}
                  onOpen={tl.toggleHeatmap}
                  onRemove={clearDate}
                />
              )}
              {!tl.datesAxis && datesHeld && <FilterPillReserve name="Date" />}
              {!tl.datesAxis && cutPill != null && (
                <div className="contents" inert={panelOpen}>
                  {cutPill}
                </div>
              )}
              <span className="w-6 shrink-0 sm:hidden" aria-hidden="true" />
            </div>
            <div
              className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[var(--pill-fade,var(--background))] to-transparent sm:hidden"
              aria-hidden="true"
            />
          </div>
          <div
            className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 sm:min-h-10 ${countNote ? "relative pb-4" : ""} ${PANEL_OPEN_DIM}`}
            inert={panelOpen}
          >
            {/* As the listings draw it (N1.13): from sm "Clear all" once two
                pills are set, below sm "Reset" once one is. */}
            {setCount > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className={`text-sm font-medium ${INPLACE_TEXT} shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${setCount < 2 ? "sm:hidden" : ""}`}
                data-pill-clear=""
                data-anatomy="L1.12"
              >
                <span className="sm:hidden">Reset</span>
                <span className="max-sm:hidden">Clear all</span>
              </button>
            )}
            <span className="min-w-0 sm:ml-auto">{countNode}</span>
            {countNote && <CountNote>{countNote}</CountNote>}
          </div>
          <div ref={setSheetSlot} className="basis-full empty:hidden" data-filter-sheet-slot="" />
        </div>
      )}

      {/* THE NAVIGATOR PANEL — a dropdown, not a section. Absolutely
          positioned so it takes no height from the rows and `left-0 right-0`
          so it is the width of the TIMELINE rather than of the button it
          hangs from: the month matrix is a twelve-column grid and a
          button-width popover would make each month four pixels wide.
          z-40 clears the spine's z-20. */}
      {tl.datesAxis &&
        tl.heatmapOpen &&
        (isPhone ? (
          <MobileSheet
            label="Date range"
            mode="live"
            onClose={tl.toggleHeatmap}
            header={
              <MobileSheetFilterHeader
                label="Date range"
                status={countLine}
                // The sheet's own Reset, in the pinned header every filter
                // sheet carries, is the only Reset anywhere now (ui-jobs 60
                // took the panel's), so it has to clear a SEGMENT as well as a
                // filter. The tick clears on a phone too; this is the second
                // way back, not the only one.
                onReset={
                  dateActive || monthReach?.onReset
                    ? () => {
                        tl.setDateRange(null);
                        monthReach?.onReset?.();
                      }
                    : undefined
                }
              />
            }
          >
            <div className="px-4 pb-3">
              <TimelineNavigatorPanel tl={tl} reach={monthReach} onPicked={tl.toggleHeatmap} loadOlder={loadOlder} />
            </div>
          </MobileSheet>
        ) : (
          // Local review variant (picker-inline branch, Miles, 2026-09-25),
          // for comparison against the floating dropdown decision 0019
          // describes. In flow rather than `absolute`/`top-full`/`z-40`, so
          // the panel takes real height here and pushes the rows below it
          // down instead of floating over them. Same panel, same
          // `data-nav-dropdown` hook, same open/close state
          // (`tl.heatmapOpen`); only the positioning classes differ from the
          // dropdown it replaces for this review. Not a decision.
          //
          // No `onPicked` here (Miles, 2026-09-25): on this inline variant a
          // pick filters or reads the segment and the grid stays open, so
          // clicking through several months in a row costs one press each
          // rather than a reopen between them. It closes only on a second
          // press of the Date button (`tl.toggleHeatmap`, wired below) or
          // when Reset already closed it, which it did not before this
          // change either. The phone sheet keeps closing on pick.
          //
          // `bg-raised`, NOT `overlay-panel` (ui-jobs 60). `overlay-panel` is
          // the app's FLOATING surface and `app/globals.css` says so in the
          // rule's own comment: in dark it takes rb-900, near-black, chosen so
          // a popover lifts clearly off the rb-800 canvas. This picker does not
          // float — it opens in flow and pushes the rows below it down — so it
          // sits on the same raised surface the rest of the inline panels use
          // (the position card, the flows tower). That also retires the
          // `shadow-none!` this branch needed to cancel `overlay-panel`'s own
          // `shadow-xl`, and the border that went with the floating surface:
          // `bg-raised` carries neither.
          <div data-nav-dropdown="" data-anatomy="L1.8" className="mt-2 rounded-xl bg-raised p-3">
            <TimelineNavigatorPanel tl={tl} reach={monthReach} loadOlder={loadOlder} />
          </div>
        ))}
    </div>
  );
}
