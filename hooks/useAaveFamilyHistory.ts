"use client";

// An Aave V3 or SparkLend account's history on its position page: the rows it
// opened on, the list that grows from them, the e-mode changes among them, the
// grouped history read when a figure asks for it, and which events each figure
// may be stated from.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useAskedRead } from "@/hooks/useAskedRead";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import { groupedOf, usePlacedTimeline } from "@/hooks/usePlacedTimeline";
import { usePositionTail } from "@/hooks/usePositionTail";
import {
  emodeSwitchEvents,
  fetchAccountSwitches,
  isEmodeEventId,
  switchesInWindow,
  withEmodeRows,
  withEmodeServedRows,
  type AaveFamilyAccountSwitches,
} from "@/lib/aave-v3/account-switches";
import type { AaveFamilyGrouped, AaveFamilySeed } from "@/lib/aave-v3/family-place";
import { aaveV3Neighbours, placedNeighbours } from "@/lib/aave-v3/event-neighbours";
import { blocksSharedByTransactions } from "@/lib/aave-v3/position-state";
import { placeAnswerOf } from "@/lib/api/fetch-timeline-place";
import type { ChainId } from "@/lib/shared/chains";
import { inChainOrder } from "@/lib/shared/event-order";
import type { FolderMembersReader } from "@/lib/shared/folder-members";
import { interleaveRowPlan } from "@/lib/shared/timeline-folder";
import { heldEvents, wholeDayEvents } from "@/lib/shared/timeline-place";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

export function useAaveFamilyHistory<P, E extends BaseActivityEvent>({
  family,
  chainId,
  wallet,
  lifeKey,
  switchesRoute,
  isEvent,
  seed,
  fixture,
  boxAsked,
  positions,
  onPositions,
  readNewest,
  readHistory,
}: {
  /** The family, as its routes name it. */
  family: "spark" | "aave-v3";
  chainId: ChainId;
  wallet: string;
  /** The query that names this history: its wallet, and its market where the
   *  family has several. */
  lifeKey: Record<string, string>;
  /** The route of the account's e-mode changes. */
  switchesRoute: string;
  isEvent: (e: BaseActivityEvent) => e is E;
  seed: AaveFamilySeed;
  /** A fixture page reads nothing live (components/shared/page-fixture.tsx). */
  fixture: boolean;
  /** The address names a map line's filter, which reads the events. */
  boxAsked: boolean;
  positions: () => Promise<P>;
  onPositions: (answer: P) => void;
  /** The newest events, flat. */
  readNewest: () => Promise<{ events: BaseActivityEvent[]; cutoffBlock?: number | null }>;
  /** The newest 2,500 events as rows. */
  readHistory: () => Promise<AaveFamilyGrouped>;
}) {
  // What the page states of the whole history reads the rows it opened on; the
  // list alone grows.
  const [opened] = useState(() => (seed.place ? groupedOf(seed.place) : null));
  /** The events the opening rows came with, those below the opening balance's
   *  cut among them; the block they begin at; and whether older ones were left
   *  out. */
  const [{ seedEvents, seedStart, openedShort }] = useState(() => {
    const answer = seed.place && placeAnswerOf(seed.place);
    const first = answer?.rows[0];
    return {
      seedEvents: (seed.place?.events ?? []).filter(isEvent),
      seedStart: first ? (first.kind === "event" ? first.event.blockNumber : first.folder.firstBlock) : 0,
      openedShort: !!answer && heldEvents(answer) < answer.totalEvents,
    };
  });
  const seedIds = useMemo(() => new Set(seedEvents.map((e) => e.id)), [seedEvents]);
  // The account's e-mode changes and the reserves it ever turned on as
  // collateral, from the Pool's logs (the index serves neither). Each e-mode
  // change is a timeline row, counted by the list and its copy alone.
  const [switches, setSwitches] = useState<AaveFamilyAccountSwitches | null>(null);
  const [switchesRead, setSwitchesRead] = useState<"reading" | "failed" | "done">("reading");
  const [switchesTry, setSwitchesTry] = useState(0);
  // The wallet whose read failed: it has a line over the list from then on.
  const [switchesMissed, setSwitchesMissed] = useState<string | null>(null);
  const beforeRows = useRef<(() => void) | null>(null);
  const retrySwitches = useCallback(() => {
    setSwitchesRead("reading");
    setSwitchesTry((n) => n + 1);
  }, []);
  useEffect(() => {
    const ac = new AbortController();
    setSwitches(null);
    setSwitchesRead(fixture ? "done" : "reading");
    if (fixture) return;
    fetchAccountSwitches(switchesRoute, wallet, ac.signal)
      .then((got) => {
        if (ac.signal.aborted) return;
        // The rows go in round the one being read, before it can move.
        flushSync(() => {
          if (got.emode.length > 0) beforeRows.current?.();
          setSwitches(got);
          setSwitchesRead("done");
        });
      })
      // The rows and the card read as they did without it; the line over the
      // list says so, and so does a link to an e-mode change.
      .catch(() => {
        if (ac.signal.aborted) return;
        setSwitchesRead("failed");
        setSwitchesMissed(wallet);
      });
    return () => ac.abort();
  }, [wallet, switchesRoute, fixture, switchesTry]);
  // Every change of the life, for a month read or a list read by place to
  // draw among its rows.
  const allEmodeRows = useMemo(
    () => (switches ? emodeSwitchEvents(wallet, switches.emode, family, chainId) : []),
    [switches, wallet, family, chainId],
  );
  const extra = useMemo(
    () => ({
      events: allEmodeRows,
      among: withEmodeServedRows<BaseActivityEvent>,
      word: "e-mode change",
      owns: isEmodeEventId,
      read: switchesRead,
      retry: retrySwitches,
    }),
    [allEmodeRows, switchesRead, retrySwitches],
  );
  const list = usePlacedTimeline({
    seed: seed.place,
    round: seed.round,
    path: `/api/${family}/timeline/place`,
    params: lifeKey,
    extra,
  });
  useEffect(() => {
    beforeRows.current = () => list?.placed.beforeRows.current?.();
  });
  const { events, cutoffBlock, laneInterest, groupedTail, loading, positionsLeg, tailFailed, retryTail } =
    usePositionTail({
      name: family,
      position: wallet || null,
      seeded: {
        events: opened?.events ?? seed.events,
        cutoffBlock: seed.cutoffBlock,
        grouped: opened && seed.place ? { ...seed.place, ...opened, wallet } : seed.grouped,
        laneInterest: seed.laneInterest,
        positionsFailed: seed.positionsFailed,
      },
      positions,
      onPositions,
      flat: readNewest,
      // One map line's filter reads the events, as the server's half does.
      grouped: boxAsked ? null : readHistory,
    });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: seed.opening,
    path: `/api/${family}/timeline/summary`,
    params: lifeKey,
  });

  // Memoized: this feeds effect dependency arrays (the oracle-price merge
  // below) — a fresh array identity every render would cancel the in-flight
  // fetch whenever anything else (e.g. the chain read) re-rendered the page.
  const familyEvents = useMemo(() => events.filter(isEvent), [events, isEvent]);
  // The e-mode rows the timeline draws among the served ones: those inside the
  // loaded window (on a grouped answer, from its oldest row on).
  const emodeRows = useMemo(() => {
    if (!switches) return [];
    let floor = cutoffBlock;
    if (groupedTail && floor != null) {
      const blocks = [
        ...familyEvents.map((e) => e.blockNumber),
        ...groupedTail.rowPlan.flatMap((r) => (r.kind === "folder" ? [r.folder.firstBlock] : [])),
      ];
      if (blocks.length > 0) floor = Math.min(...blocks);
    }
    return emodeSwitchEvents(wallet, switchesInWindow(switches.emode, floor), family, chainId);
  }, [switches, groupedTail, familyEvents, wallet, family, chainId, cutoffBlock]);
  const timelineEvents = useMemo(() => withEmodeRows(familyEvents, emodeRows), [familyEvents, emodeRows]);
  // Each row's same-transaction rows (a liquidation and its fee transfer) and
  // the previous transaction, for the account read at blocks N−1 and N; a
  // block holding two of the owner's transactions gets no read (it would mix
  // them), as on Aave V3 Base.
  const known = list?.known;
  const drawn = useMemo(
    () => (known ? withEmodeRows(known.filter(isEvent), allEmodeRows) : timelineEvents),
    [known, allEmodeRows, timelineEvents, isEvent],
  );
  // Folder members the page has read, by folder, with their numbers where the
  // list is read by place.
  const [memberEvents, setMemberEvents] = useState<
    Record<string, { events: BaseActivityEvent[]; ordinals?: number[] }>
  >({});
  const numbers = list?.placed.numbers;
  const extras = list?.placed.extras;
  const neighbours = useMemo(() => {
    const seen = new Set(drawn.map((e) => e.id));
    const pages = Object.values(memberEvents);
    const members = pages.flatMap((p) => p.events).filter((e) => !seen.has(e.id));
    const all = [...drawn, ...members].filter(isEvent) as E[];
    if (!numbers) return aaveV3Neighbours(all);
    const inGroups = pages.flatMap((p) => (p.ordinals ?? []).map((n, i) => [p.events[i]?.id, n] as const));
    // An added row carries the older row's number.
    const counted = [...numbers].filter(([id]) => !extras?.has(id));
    return placedNeighbours(all, new Map([...inGroups, ...counted]));
  }, [drawn, memberEvents, numbers, extras, isEvent]);
  const readBefore = (number: number) => {
    const missing = list?.unread.some((g) => g.lo <= number - 1 && number - 1 <= g.hi);
    if (!missing) return "group";
    return list!.placed.tooLong ? "tooLong" : () => list!.placed.readBefore(number);
  };
  const sharedBlocks = useMemo(() => blocksSharedByTransactions(drawn), [drawn]);

  // The served list as ROWS. `familyEvents` holds the grouped answer's own
  // events when one is in hand — the read above put them there — so the plan
  // and the events it interleaves always come from the same answer, and two
  // partitions can never meet on one page.
  const servedRows = useMemo(
    () =>
      groupedTail ? withEmodeServedRows(interleaveRowPlan(groupedTail.rowPlan, familyEvents), emodeRows) : undefined,
    [groupedTail, familyEvents, emodeRows],
  );
  /** The folders the index served, whole and UNFILTERED — the third contributor
   *  to the page's partition, and what every whole-history reduction below adds
   *  to `opening + events`. The page's type/asset filters narrow what is DRAWN,
   *  not what the position did, so they have no business here. (The activity
   *  map is the one reduction that follows the filters, and it gets its own
   *  `tl.folderDays` for exactly that reason.) */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  // The figures that need each event read the newest 2,500, as the grouped
  // answer holds them. A page opened on fewer reads that answer when one of
  // them is asked for, and states none of them from its opening rows.
  const partial = opened != null && list != null && !(seed.whole ?? !openedShort);
  const history = useAskedRead(readHistory);
  const { got: later, ask: askHistory } = history;
  const told = useMemo(() => {
    if (!partial) return { events: familyEvents, folders: servedFolders, cutoffBlock };
    if (!later) return null;
    return {
      events: later.events.filter(isEvent),
      folders: later.rowPlan.flatMap((r) => (r.kind === "folder" ? [r.folder] : [])),
      cutoffBlock: later.cutoffBlock,
    };
  }, [partial, later, familyEvents, servedFolders, cutoffBlock, isEvent]);
  // A card's running totals are the day row before its day and that day's own
  // events (lib/shared/flow-focus.ts `eventCum`), so a day the list holds whole
  // states them without the history.
  const counted = useMemo(() => {
    if (!partial || !list) return told?.events ?? familyEvents;
    const days = wholeDayEvents(list.known.filter(isEvent), list.unread);
    const have = new Set(told?.events.map((e) => e.id));
    return inChainOrder([...(told?.events ?? []), ...days.filter((e) => !have.has(e.id))]);
  }, [partial, list, told, familyEvents, isEvent]);
  // From when `counted` misses some of the account's events: the start where
  // older ones are left out, else the first group, whose members it has not.
  const unheldFrom =
    !told || told.cutoffBlock != null
      ? 0
      : told.folders?.length
        ? Math.min(...told.folders.map((f) => f.firstAt))
        : null;
  const countedIds = useMemo(() => new Set(counted.map((e) => e.id)), [counted]);
  // Asked for by the page where the answer did not say what stood before the
  // opening rows: their notes wait for it. More rows alone ask for nothing; an
  // opened card does (position-page.tsx `AfterHistory`).
  const wanted = partial && (!seed.earlier || !seed.sinceZero);
  useEffect(() => {
    if (wanted) askHistory();
  }, [wanted, askHistory]);
  // The page has read every event of the history.
  const wholeHistory =
    told != null &&
    (partial ? told.cutoffBlock == null : historyWindow.state === "whole") &&
    (told.folders?.length ?? 0) === 0;
  const lived = told?.events ?? familyEvents;
  /** A group's reader that keeps the members it reads for their neighbours. */
  const keepMembers = useCallback(
    (read: FolderMembersReader): FolderMembersReader =>
      async (ask) => {
        const res = await read(ask);
        const { folder } = res;
        if (folder)
          setMemberEvents((m) => ({
            ...m,
            [folder.responseId]: { events: res.events, ordinals: res.pages?.ordinals },
          }));
        return res;
      },
    [],
  );

  return {
    /** The events the page opened on: what it states of the whole history adds
     *  the opening balance and the folders to them. */
    events: familyEvents,
    timelineEvents,
    cutoffBlock,
    laneInterest,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    loading,
    positionsLeg,
    tailFailed,
    retryTail,
    /** The account's e-mode changes and collateral reserves. */
    switches,
    switchesRead,
    /** That read has failed for this account, so its line stays. */
    switchesFailed: switchesMissed === wallet,
    retrySwitches,
    allEmodeRows,
    /** The list, where it is read by place, and its rows. */
    list,
    known,
    neighbours,
    sharedBlocks,
    readBefore,
    keepMembers,
    /** The page opened on part of the history. */
    partial,
    /** The history a figure asked for. */
    history,
    later,
    told,
    counted,
    unheldFrom,
    countedIds,
    seedEvents,
    seedStart,
    seedIds,
    wholeHistory,
    lived,
  };
}

export type AaveFamilyHistory<E extends BaseActivityEvent> = ReturnType<typeof useAaveFamilyHistory<unknown, E>>;
