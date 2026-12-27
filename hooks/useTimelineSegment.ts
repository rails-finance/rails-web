"use client";

// useTimelineSegment — the month read a served timeline page shares
// (decision 0019, amendments 2026-09-24 and 2026-09-25). The preload (the
// newest rows, their folders and the opening balance) stays the page's
// whole-history record: the tower, the export and the life the Date panel's
// grid draws all read it. The TIMELINE alone swaps to a segment when a month
// the loaded rows do not hold is picked; a segment brings no opening balance,
// so its lifetime figures are absent and the count line states its month in
// time. What the preload could carry is learned from the answer (`boundBy`)
// and never assumed.
//
// A page hands over its family's two span reads (grouped, and flat for an api
// that predates the grouped span) and its folder route; the hook owns the
// segment state, calls `useTimelineEvents` over whichever rows are on the
// page, and returns the `segments` prop `ChainTruthTimeline` draws the grid
// from. Lifted out of the Aave V3 mainnet page, whose behaviour it keeps.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { OpeningBucket, TimelineOpeningBalance, TimelineWindow } from "@/lib/shared/timeline-opening-balance";
import {
  interleaveRowPlan,
  type GroupedTimelineFields,
  type ServedFolder,
  type ServedTimelineRow,
} from "@/lib/shared/timeline-folder";
import { lifeDayCounts, lifeExtent, planSegmentAsk, segmentSpan, trimToNewest } from "@/lib/shared/timeline-segments";
import { FolderRefusal, fetchTimelineFolderMembers } from "@/lib/api/fetch-timeline-folder";
import { filterParams } from "@/lib/api/fetch-timeline-place";
import type { FolderAsk } from "@/lib/shared/folder-members";
import type { usePlacedTimeline } from "@/hooks/usePlacedTimeline";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { usePageFixture } from "@/components/shared/page-fixture";
import { withEmodeRows, withEmodeServedRows } from "@/lib/aave-v3/account-switches";
import type { TimelineSegments } from "@/components/shared/chain-truth-timeline";
import type { Feature } from "@/lib/shared/feature-off";
import type { TimelineSizeDim } from "@/lib/shared/timeline-size";

/** A grouped answer as the hook reads it: the family's fetch result, which
 *  echoes the `span` it was asked for on an api that groups a segment. */
export type SegmentGroupedAnswer = GroupedTimelineFields & {
  events: BaseActivityEvent[];
  cutoffBlock?: number | null;
  span?: { from: number; to: number } | null;
};

export interface TimelineSegmentOptions {
  /** The preload's events, narrowed to the family (`isEvent`). */
  events: BaseActivityEvent[];
  /** The preload's grouped answer, null on a flat page. */
  groupedTail: GroupedTimelineFields | null;
  /** The preload as rows, and its folders whole and unfiltered. */
  servedRows: ServedTimelineRow<BaseActivityEvent>[] | undefined;
  servedFolders: readonly ServedFolder[] | null;
  opening: TimelineOpeningBalance | null;
  /** A page with no opening balance (the Base replays): the served history
   *  below the preload per UTC day, which the replay's route counts
   *  (`belowByDay`), so the grid draws those months and a click reads them. */
  lifeBelow?: readonly OpeningBucket[] | null;
  /** Events of the life that no day count covers — a Base seed's rows, which
   *  travel as state — numbered before every counted day. */
  eventsBelowLife?: number;
  /** At rest, the events below the preload on a page with no opening
   *  balance (`coverage.omitted.count`), so numbering runs over the whole
   *  history. */
  olderCount?: number;
  historyWindow: TimelineWindow;
  /** The rows one month read carries, where the preload's own row count is
   *  not it: a page whose timelines share one preload (Compound V3 Base's
   *  markets) trims each below the cap its month read answers with. Absent,
   *  the preload's `boundBy` teaches it. */
  spanCap?: number | null;
  /** The family's event guard; a segment's events pass through it as the
   *  preload's did. */
  isEvent: (e: BaseActivityEvent) => boolean;
  /** The list, where it is read by place (hooks/usePlacedTimeline.ts): the
   *  preload stays what the page states of the whole history. */
  list?: ReturnType<typeof usePlacedTimeline>;
  /** `/timeline?group=1&from=&to=` for this position. */
  readGrouped: (span: [number, number], signal: AbortSignal) => Promise<SegmentGroupedAnswer>;
  /** `/timeline?from=&to=` for this position, flat. */
  readFlat: (span: [number, number]) => Promise<{ events: BaseActivityEvent[] }>;
  /** The family's folder proxy route and the params that name the position. */
  folderPath: string;
  folderParams: Record<string, string>;
  storageKey: string;
  protocolKey: string;
  /** The Size ranges the history offers (`useTimelineEvents`' `size`, S95);
   *  `{ off }` where it offers none yet, `{ none }` where the surface has
   *  none by design (row 3.80), each with why. */
  size: Feature<readonly TimelineSizeDim[]>;
  /** Rows the page adds that no served read carries (an account's e-mode
   *  changes), the whole life of them: a month read draws those inside its
   *  span among its own rows. */
  extraRows?: readonly BaseActivityEvent[];
  /** Events hidden by id after numbering, and their clear (a rail map
   *  line's `?box=` filter, ui-jobs 998): `useTimelineEvents`' own. */
  hideIds?: ReadonlySet<string> | null;
  onClearHideIds?: () => void;
}

export function useTimelineSegment(o: TimelineSegmentOptions) {
  const { events, groupedTail, servedRows, servedFolders, opening, historyWindow, isEvent } = o;
  // The reads change identity on every render; the latest is what a click
  // uses, and the callbacks below keep theirs.
  const reads = useRef({ readGrouped: o.readGrouped, readFlat: o.readFlat });
  useEffect(() => {
    reads.current = { readGrouped: o.readGrouped, readFlat: o.readFlat };
  });

  const { lifeBelow } = o;
  const lifeDays = useMemo(() => {
    const days = lifeDayCounts(events, servedFolders, opening);
    for (const b of lifeBelow ?? []) {
      const ts = Number(b.key);
      if (Number.isFinite(ts)) days.set(ts, (days.get(ts) ?? 0) + b.count);
    }
    return days;
  }, [events, servedFolders, opening, lifeBelow]);
  const preloadCap = o.spanCap ?? (groupedTail?.boundBy === "rows" ? groupedTail.rowPlan.length : null);
  const [segment, setSegment] = useState<{
    monthIdx: number;
    asked: { from: number; to: number };
    events: BaseActivityEvent[];
    grouped: SegmentGroupedAnswer | null;
    /** Where the served rows open when the ask was cut to the preload, by
     *  the index (`boundBy: "rows"`) or by the page trimming a flat answer. */
    cutAt: number | null;
  } | null>(null);
  const [segmentLoading, setSegmentLoading] = useState<number | null>(null);
  // The month read the index did not answer (a 429, a 5xx, the network): the
  // timeline says so with a Retry that asks for the same month again
  // (ui-jobs 275). The rows the page holds stay.
  const [segmentFailed, setSegmentFailed] = useState<{ monthIdx: number; until?: number } | null>(null);
  const segmentRead = useRef<AbortController | null>(null);
  // Whether the api groups a segment. Learned from the first answer: one that
  // predates the grouped span answers the newest window with no `span` on it,
  // and from then on the page reads segments flat.
  const apiGroupsSpans = useRef<boolean | null>(null);
  // A fixture page reads nothing live (components/shared/page-fixture.tsx):
  // the rows it holds stay.
  const fixture = usePageFixture() != null;
  const loadSegment = useCallback(
    async (monthIdx: number, until?: number) => {
      if (fixture) return;
      const ask = planSegmentAsk(monthIdx, lifeDays, preloadCap, until ?? null);
      segmentRead.current?.abort();
      const ac = new AbortController();
      segmentRead.current = ac;
      setSegmentLoading(monthIdx);
      setSegmentFailed(null);
      try {
        const span: [number, number] = [ask.from, ask.to];
        if (apiGroupsSpans.current !== false) {
          const grouped = await reads.current.readGrouped(span, ac.signal);
          if (grouped.span && grouped.span.from === ask.from && grouped.span.to === ask.to) {
            apiGroupsSpans.current = true;
            let cutAt: number | null = null;
            if (grouped.cutoffBlock != null) {
              cutAt = Infinity;
              for (const e of grouped.events) if (e.timestamp < cutAt) cutAt = e.timestamp;
              for (const r of grouped.rowPlan)
                if (r.kind === "folder" && r.folder.firstAt < cutAt) cutAt = r.folder.firstAt;
              if (!Number.isFinite(cutAt)) cutAt = null;
            }
            // A read reset or replaced while it ran (the chart's tie, another
            // month) lands nowhere.
            if (segmentRead.current === ac && !ac.signal.aborted)
              setSegment({ monthIdx, asked: ask, events: grouped.events, grouped, cutAt });
            return;
          }
          apiGroupsSpans.current = false;
        }
        const flat = await reads.current.readFlat(span);
        const kept = trimToNewest(flat.events, preloadCap);
        const cutAt = kept.length < flat.events.length && kept.length > 0 ? kept[0].timestamp : null;
        if (segmentRead.current === ac && !ac.signal.aborted)
          setSegment({ monthIdx, asked: ask, events: kept, grouped: null, cutAt });
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        // The rows the page holds stay; the month stays where it was.
        if (segmentRead.current === ac) setSegmentFailed({ monthIdx, until });
      } finally {
        if (segmentRead.current === ac) {
          segmentRead.current = null;
          setSegmentLoading(null);
        }
      }
    },
    [lifeDays, preloadCap, fixture],
  );
  const { extraRows } = o;
  const segmentExtra = useMemo(() => {
    if (!segment || !extraRows?.length) return [];
    const from = segment.cutAt ?? segment.asked.from;
    return extraRows.filter((e) => isEvent(e) && e.timestamp >= from && e.timestamp <= segment.asked.to);
  }, [segment, extraRows, isEvent]);
  const segmentServed = useMemo(() => (segment ? segment.events.filter(isEvent) : null), [segment, isEvent]);
  const segmentEvents = useMemo(
    () => (segmentServed ? withEmodeRows(segmentServed, segmentExtra) : null),
    [segmentServed, segmentExtra],
  );
  const segmentRows = useMemo(
    () =>
      segment?.grouped && segmentServed
        ? withEmodeServedRows(interleaveRowPlan(segment.grouped.rowPlan, segmentServed), segmentExtra)
        : undefined,
    [segment, segmentServed, segmentExtra],
  );
  const segmentWindow = useMemo<TimelineWindow | null>(() => {
    if (!segment) return null;
    const span = segmentSpan(segment.monthIdx, segment.asked, segment.cutAt, lifeDays);
    return span ? { state: "span", cutoffBlock: null, opening: null, span } : null;
  }, [segment, lifeDays]);
  const timelineWindow = segmentWindow ?? historyWindow;
  const spanFrom = segment?.grouped ? String(segment.asked.from) : undefined;
  const spanTo = segment?.grouped ? String(segment.asked.to) : undefined;

  const { folderPath } = o;
  const folderParamsKey = JSON.stringify(o.folderParams);
  const placeFilter = segment ? null : (o.list?.placed.filter ?? null);
  const readFolderMembers = useCallback(
    async ({ whole, ...ask }: FolderAsk) => {
      if (fixture && ask.event) throw new FolderRefusal("NOT_IN_A_FOLDER", "The fixture holds no such group.");
      return fetchTimelineFolderMembers({
        path: folderPath,
        params: {
          ...(JSON.parse(folderParamsKey) as Record<string, string>),
          ...(whole ? {} : filterParams(placeFilter)),
          ...(spanFrom != null && spanTo != null ? { from: spanFrom, to: spanTo } : {}),
        },
        ...ask,
      });
    },
    // The two strings are the whole of the span's identity.
    [folderPath, folderParamsKey, spanFrom, spanTo, placeFilter, fixture],
  );

  const list = segment ? null : (o.list ?? null);
  const record = useMemo(() => ({ events, rows: servedRows ?? [] }), [events, servedRows]);
  const tl = useTimelineEvents(segmentEvents ?? list?.events ?? events, {
    placed: list ? { ...list.placed, record } : undefined,
    storageKey: o.storageKey,
    protocolKey: o.protocolKey,
    size: o.size,
    window: timelineWindow,
    servedRows: segment ? segmentRows : (list?.rows ?? servedRows),
    eventsServed: segment ? (segment.grouped?.eventsServed ?? segment.events.length) : groupedTail?.eventsServed,
    olderCount:
      segmentWindow?.state === "span"
        ? segmentWindow.span.eventsBefore + (o.eventsBelowLife ?? 0)
        : segment
          ? 0
          : (o.olderCount ?? 0),
    hideIds: o.hideIds,
    onClearHideIds: o.onClearHideIds,
  });
  const { setDateRange } = tl;
  const pickMonth = useCallback(
    (monthIdx: number, until?: number) => {
      // Picking a month replaces the segment; a date typed within the old
      // one does not carry over.
      setDateRange(null);
      void loadSegment(monthIdx, until);
    },
    [setDateRange, loadSegment],
  );
  const resetSegment = useCallback(() => {
    segmentRead.current?.abort();
    segmentRead.current = null;
    setSegmentLoading(null);
    setSegmentFailed(null);
    setDateRange(null);
    setSegment(null);
  }, [setDateRange]);
  const retrySegment = useCallback(() => {
    if (segmentFailed) void loadSegment(segmentFailed.monthIdx, segmentFailed.until);
  }, [segmentFailed, loadSegment]);
  const hasLife = useMemo(() => lifeExtent(lifeDays) != null, [lifeDays]);
  const segments = useMemo<TimelineSegments | undefined>(
    () =>
      groupedTail && hasLife
        ? {
            lifeDays,
            month: segment?.monthIdx ?? null,
            loading: segmentLoading,
            failed: segmentFailed?.monthIdx ?? null,
            onRetry: segmentFailed ? retrySegment : null,
            onPick: pickMonth,
            onReset: segment || segmentLoading != null ? resetSegment : null,
          }
        : undefined,
    [groupedTail, hasLife, lifeDays, segment, segmentLoading, segmentFailed, retrySegment, pickMonth, resetSegment],
  );

  // The rows `tl` was built over, folders included and unfiltered — the month's
  // when one is read, else the preload's — for a reduction that has to know
  // which of the position's events sit inside a folder (MakerDAO's fee notes).
  const rows = segment ? segmentRows : (list?.rows ?? servedRows);
  return { tl, segments, readFolderMembers, rows };
}
