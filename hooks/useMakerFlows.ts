"use client";

// The Lifetime flows timeline for a MakerDAO / Sky vault page: the vault's
// whole history replayed by lib/makerdao/flows.ts. A page that holds the whole
// history as events hands them over; a windowed or folder-served page reads
// the flat history once (the read its CSV export makes), and a read short of
// the whole history is a failed read, since a replay of part of a history
// would state the wrong lifetime. The collateral's price comes from the
// shared daily price store (/api/prices/daily, series `maker:<ILK>`), read
// once per page, and once more where that fails; then the rows it would have
// priced say so, with a button that reads it again. Nothing is read per row. It also gives the page the value that ties the panel to
// the timeline (components/shared/flow-focus-context.tsx).

import { useOnEventPage } from "@/hooks/useOnEventPage";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { MakerFlowPrices } from "@/lib/makerdao/flow-prices";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { dailyPricesFromAnswer, fetchDailyAnswer, type DailyAnswer } from "@/lib/api/fetch-daily-prices";
import { useMakerFixtureReads } from "@/lib/makerdao/fixture-reads";
import { useMakerIlkAt, useMakerMatChanges } from "@/lib/makerdao/use-chain-history";
import { makerCollKey, makerHealthSource, makerMatReads } from "@/lib/makerdao/flows-health";
import { makerFeedChanges, makerLifeHasFeedChange, type MakerFeedLog } from "@/lib/makerdao/feed-log";
import { useFlowsHealth } from "@/hooks/useFlowsHealth";
import type { MakerRateLogResponse } from "@/lib/api/fetch-makerdao-rate-log";
import { changeLogRead, fetchChangeLog } from "@/lib/shared/change-log-read";
import { withChanges } from "@/lib/shared/flows-changes";
import { makerFlowChanges } from "@/lib/makerdao/flows-changes";
import {
  MK,
  makerBorrower,
  makerFeeRates,
  makerFlowEvents,
  makerFlowMarks,
  makerFlowTimeline,
  makerFocusEvents,
  makerPricing,
  replayMaker,
  type MakerReplayed,
  type MakerFlowOptions,
  type MakerLive,
  type MakerPriceFrom,
} from "@/lib/makerdao/flows";

const DAY_S = 86_400;
/** How long one read of the daily prices may take. */
const DAILY_WAIT_MS = 15_000;
const NO_EVENTS: never[] = [];

/** One series of the store's answer: its `[day, usd]` prices and the block
 *  each day's price was read at (the route's `obs[i][2]`). */
function makerDailyRead(
  body: DailyAnswer | null,
  key: string,
): { prices: [number, number][] | null; blocks: Map<number, number> | null } {
  if (!body) return { prices: null, blocks: null };
  const prices = dailyPricesFromAnswer(body)[key] ?? null;
  const blocks = new Map<number, number>();
  for (const [day, , block] of body.series?.[key]?.obs ?? []) {
    const b = Number(block);
    if (Number.isFinite(b) && b > 0) blocks.set(day, b);
  }
  return { prices, blocks: blocks.size > 0 ? blocks : null };
}

/** The store's series key for an ilk (rails-ops reference/daily-prices.md). */
export const makerSeriesKey = (ilk: string) => `maker:${ilk}`;

export interface MakerFlowsInput {
  ilk: string | null;
  /** The page's history read is still on its way: wait for it. */
  pending?: boolean;
  /** The page's events, when they are the whole history; null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history; null where the page has no such read. */
  fetchAll: (() => Promise<{ events: BaseActivityEvent[]; missing: number }>) | null;
  collSymbol: string | null;
  debtSymbol: string | null;
  /** The page's live read of the vault, null until it lands or where it
   *  failed; `liveSettled` says whether it is still out. */
  live: MakerLive | null;
  liveSettled: boolean;
  /** The frobs that deposited an auction's leftover. */
  returnedIds: ReadonlySet<string>;
  /** The card's risk figures from the live read, for the health view's
   *  today; null where the read has not landed. */
  risk: MakerRisk | null;
  /** The ilk's stability fee history, where the page read it: the fee sets
   *  the events row marks (ruling 10). */
  rateLog?: MakerRateLogResponse | null;
  /** The ilk's feed is capped (LockStake). */
  capped?: boolean;
  /** The event whose page this is. */
  viewed?: string;
}

/** The card's risk figures now. */
export interface MakerRisk {
  /** The block the live read is at. */
  block: number;
  /** The Spotter's minimum ratio (mat), a multiplier. */
  mat: number | null;
  collateralUsd: number | null;
  debt: number | null;
  /** "Liquidates at": debt × mat ÷ ink. */
  liquidationPriceUsd: number | null;
}

export interface MakerFlowsFacts {
  borrower: boolean;
  /** Rows that moved the collateral, by where their price came from. */
  pricing: Record<MakerPriceFrom, number>;
  liquidations: number;
  forks: number;
  returned: number;
  /** Rows with a stability fee since the row before. */
  feeRows: number;
  /** Whether the live read set today's figures. */
  live: boolean;
  /** "store": days between events at the store's price; "carried": it holds
   *  none for the ilk; "unread": its read failed. */
  between: "store" | "carried" | "unread";
}

export function useMakerFlows(p: MakerFlowsInput): {
  timeline: FlowTimeline | null;
  read: FlowsRead;
  focus: FlowFocusValue;
  facts: MakerFlowsFacts | null;
  /** Each row's collateral price and its read, by event id. */
  prices: MakerFlowPrices | null;
  /** The replayed rows once the whole history is read, null until then:
   *  the overview's lifetime figures read them. */
  lifeRows: MakerReplayed[] | null;
  /** The same history over some of its events, by id. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null;
  /** Reads the daily prices again, where that read failed. */
  again?: () => void;
} {
  // A fixture page's reads are its file's.
  const fixture = useMakerFixtureReads();
  const [fetched, setFetched] = useState<{ events: BaseActivityEvent[] | null; read: FlowsRead }>({
    events: null,
    read: "reading",
  });
  const needRead = p.wholeEvents == null && !p.pending;
  const { fetchAll } = p;
  useEffect(() => {
    if (!needRead) return;
    if (!fetchAll) {
      setFetched({ events: null, read: "failed" });
      return;
    }
    let cancelled = false;
    setFetched({ events: null, read: "reading" });
    fetchAll()
      .then(({ events, missing }) => {
        if (!cancelled) setFetched(missing > 0 ? { events: null, read: "failed" } : { events, read: "done" });
      })
      .catch((err) => {
        console.warn("Lifetime flows history not read:", err);
        if (!cancelled) setFetched({ events: null, read: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [needRead, fetchAll]);

  const source = p.pending ? null : (p.wholeEvents ?? fetched.events);
  const { returnedIds } = p;
  const rows = useMemo(() => (source ? makerFlowEvents(source, returnedIds) : null), [source, returnedIds]);

  // The daily store, one read per page from the first row's day. A failed or
  // empty read leaves `prices` null, and a failed one says so.
  const want = useMemo(
    () => (p.ilk && rows && rows.length > 0 ? { ilk: p.ilk, from: Math.floor(rows[0].ts / DAY_S) } : null),
    [p.ilk, rows],
  );
  const wantKey = want ? `${want.ilk}:${want.from}` : null;
  const [daily, setDaily] = useState<{
    key: string;
    prices: [number, number][] | null;
    blocks: Map<number, number> | null;
    unread: boolean;
  } | null>(null);
  const [ask, setAsk] = useState(0);
  const [asking, setAsking] = useState(false);
  const askAgain = useCallback(() => {
    setAsking(true);
    setAsk((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!want || !wantKey) return;
    const key = makerSeriesKey(want.ilk);
    const land = (body: DailyAnswer | null) => {
      setDaily({ key: wantKey, ...makerDailyRead(body, key), unread: body == null });
      setAsking(false);
    };
    if (fixture) {
      land(fixture.daily ?? null);
      return;
    }
    const ac = new AbortController();
    const read = () =>
      fetchDailyAnswer(1, [key], {
        from: want.from,
        signal: AbortSignal.any([ac.signal, AbortSignal.timeout(DAILY_WAIT_MS)]),
      }).catch(() => null);
    void (async () => {
      const body = (await read()) ?? (ac.signal.aborted ? null : await read());
      if (!ac.signal.aborted) land(body);
    })();
    return () => ac.abort();
    // `wantKey` stands for `want`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantKey, fixture, ask]);
  const dailySettled = want != null && daily?.key === wantKey;

  // The ilk's price feed log (/api/chain/makerdao/feed-log), one read per
  // page. A failed read leaves `feedLog` null: no feed marker draws. An event
  // page draws no marker, and reads none.
  const onEventPage = useOnEventPage();
  const feedIlk = !onEventPage && rows && rows.length > 0 ? p.ilk : null;
  const [feedLogs, setFeedLogs] = useState<{ key: string; log: MakerFeedLog | null; unavailable: boolean } | null>(
    null,
  );
  useEffect(() => {
    if (!feedIlk) return;
    if (fixture) {
      setFeedLogs({ key: feedIlk, ...changeLogRead(true, fixture.feedLog) });
      return;
    }
    const ac = new AbortController();
    fetchChangeLog<MakerFeedLog>(`/api/chain/makerdao/feed-log?ilk=${encodeURIComponent(feedIlk)}`, ac.signal)
      .then((read) => setFeedLogs({ key: feedIlk, ...read }))
      .catch(() => {});
    return () => ac.abort();
  }, [feedIlk, fixture]);
  const feedLogSettled = feedIlk == null || feedLogs?.key === feedIlk;
  const feedLog = feedIlk != null && feedLogs?.key === feedIlk ? feedLogs.log : null;
  const feedLogUnavailable = feedIlk != null && feedLogs?.key === feedIlk && feedLogs.unavailable;
  const feedChanges = useMemo(() => makerFeedChanges(feedLog), [feedLog]);

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const dailyPrices = dailySettled ? (daily?.prices ?? null) : null;
  const dailyBlocks = dailySettled ? (daily?.blocks ?? null) : null;
  const dailyUnread = dailySettled && daily?.unread === true;
  const opts = useMemo<MakerFlowOptions | null>(
    () =>
      now != null && p.collSymbol && p.debtSymbol && p.liveSettled
        ? {
            collSymbol: p.collSymbol,
            debtSymbol: p.debtSymbol,
            now,
            live: p.live,
            daily: dailyPrices,
            dailyBlocks,
            dailyUnread,
            capped: p.capped,
          }
        : null,
    [now, p.collSymbol, p.debtSymbol, p.live, p.liveSettled, dailyPrices, dailyBlocks, dailyUnread, p.capped],
  );
  const ready = opts != null && rows != null && dailySettled;
  const replayed = useMemo(() => (ready && rows && opts ? replayMaker(rows, opts) : null), [ready, rows, opts]);
  const replayedTimeline = useMemo(
    () => (ready && rows && opts ? makerFlowTimeline(rows, opts) : null),
    [ready, rows, opts],
  );

  // The health view in the card's terms (ui-jobs 328 step 5;
  // lib/makerdao/flows-health.ts): the minimum ratio at the first row, and
  // each change to it from there to the live read's block (or the last row).
  const first = rows && rows.length > 0 ? rows[0] : null;
  const toBlock = first ? Math.max(p.risk?.block ?? 0, rows![rows!.length - 1].block) : 0;
  const matFirst = useMakerIlkAt(
    p.ilk,
    useMemo(() => (first ? [first.block] : []), [first]),
  );
  const matSpans = useMemo(
    () => (first && toBlock > first.block ? [{ from: first.block, to: toBlock }] : []),
    [first, toBlock],
  );
  const matChanges = useMakerMatChanges(p.ilk, matSpans);
  const matReads = useMemo(() => {
    if (!first || !p.collSymbol) return null;
    const ilkAt = matFirst?.reads.get(first.block) ?? null;
    const span = matSpans[0];
    const changes = span ? matChanges.get(`${span.from}-${span.to}`) : { changes: [] };
    if (!ilkAt || !changes) return null;
    return makerMatReads(p.collSymbol, { ts: first.ts, ilkAt }, changes.changes);
  }, [first, p.collSymbol, matFirst, matSpans, matChanges]);
  const risk = p.risk;
  const liveHf =
    risk && risk.mat && risk.collateralUsd != null && risk.debt != null && risk.debt > 0
      ? risk.collateralUsd / risk.debt / risk.mat
      : null;
  const liveLevels = useMemo(
    () =>
      p.collSymbol && risk?.liquidationPriceUsd != null && risk.liquidationPriceUsd > 0
        ? { [makerCollKey(p.collSymbol)]: risk.liquidationPriceUsd }
        : null,
    [p.collSymbol, risk],
  );
  // Whether a feed change falls in the life, for the how-to-read.
  const feedChanged = useMemo(() => {
    if (!rows?.length || !replayedTimeline) return false;
    const firstDay = Math.floor(rows[0].ts / DAY_S);
    const lastDay = replayedTimeline.today ?? Math.floor(rows[rows.length - 1].ts / DAY_S);
    return makerLifeHasFeedChange(feedChanges, firstDay, lastDay);
  }, [rows, replayedTimeline, feedChanges]);
  const healthSource = useMemo(() => makerHealthSource(feedChanged), [feedChanged]);
  const healthTimeline = useFlowsHealth(replayedTimeline, {
    reader: null,
    given: matReads,
    source: healthSource,
    events: NO_EVENTS,
    liveHf,
    liveLevels,
    liveLine: risk?.mat ?? null,
  });
  // The fee sets and the minimum ratio's changes, marked on the events row.
  const changes = useMemo(() => {
    if (!p.ilk) return [];
    const ilkAt = first ? (matFirst?.reads.get(first.block) ?? null) : null;
    const span = matSpans[0];
    const read = span ? matChanges.get(`${span.from}-${span.to}`) : null;
    return [
      ...makerFlowChanges(p.ilk, p.rateLog ?? null, read ? { first: ilkAt?.mat ?? null, changes: read.changes } : null),
      ...feedChanges,
    ];
  }, [p.ilk, p.rateLog, first, matFirst, matSpans, matChanges, feedChanges]);
  const timeline = useMemo(
    () => withChanges(healthTimeline, changes, feedLogUnavailable),
    [healthTimeline, changes, feedLogUnavailable],
  );
  const focusEvents = useMemo(
    () =>
      replayed && opts && timeline
        ? makerFocusEvents(replayed, makerFeeRates(replayed, opts), opts.collSymbol, opts.debtSymbol, opts.now)
        : [],
    [replayed, opts, timeline],
  );
  const facts = useMemo<MakerFlowsFacts | null>(() => {
    if (!replayed || !rows) return null;
    const has = (k: string) => replayed.filter((r) => r.legs.some((l) => l.bucket === k)).length;
    return {
      borrower: makerBorrower(rows),
      pricing: makerPricing(replayed),
      liquidations: replayed.filter((r) => r.ev.kind === "grab").length,
      forks: replayed.filter((r) => r.ev.kind === "fork").length,
      returned: has(MK.returned),
      feeRows: has(MK.fee),
      live: p.live != null,
      between: dailyPrices ? "store" : dailyUnread ? "unread" : "carried",
    };
  }, [replayed, rows, p.live, dailyPrices, dailyUnread]);
  const read: FlowsRead = p.pending
    ? "reading"
    : p.wholeEvents == null && fetched.read !== "done"
      ? fetched.read
      : rows == null && source != null
        ? // A row that moved the debt states no debt: nothing to replay from.
          "failed"
        : now == null ||
            !p.liveSettled ||
            !p.collSymbol ||
            !p.debtSymbol ||
            (rows != null && rows.length > 0 && (!dailySettled || !feedLogSettled))
          ? "reading"
          : rows != null && rows.length > 0 && timeline == null
            ? "failed"
            : "done";
  const tied = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, read);
  // The viewed event's day was not read; its block's price is the card's.
  const viewedUnread =
    read === "done" && !asking && replayed?.find((r) => r.ev.id === p.viewed)?.priceAt.unread === true;
  const focus = useMemo<FlowFocusValue>(
    () =>
      viewedUnread
        ? { ...tied, unread: { why: "The daily prices did not load.", again: askAgain, event: p.viewed } }
        : tied,
    [tied, viewedUnread, askAgain, p.viewed],
  );
  const prices = useMemo<MakerFlowPrices | null>(
    () => (replayed ? new Map(replayed.map((r) => [r.ev.id, { price: r.price, at: r.priceAt }])) : null),
    [replayed],
  );
  const { collSymbol, debtSymbol } = p;
  const over = useCallback(
    (only: ReadonlySet<string>) =>
      replayed && collSymbol && debtSymbol ? makerFlowMarks(replayed, only, collSymbol, debtSymbol) : null,
    [replayed, collSymbol, debtSymbol],
  );
  return {
    timeline,
    read,
    focus,
    facts,
    prices,
    lifeRows: read === "done" ? replayed : null,
    over,
    ...(dailyUnread && !asking ? { again: askAgain } : {}),
  };
}
