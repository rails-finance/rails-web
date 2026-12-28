"use client";

// The Lifetime flows timeline for an Aave V3 Pool account on Base (Aave V3 on
// Base, Seamless): the account's whole history replayed by
// lib/aave-v3-base/flows.ts. A page that holds the whole history as events
// hands them over; a folder-served page reads the flat history once (the read
// its CSV export makes). Where the page's history is elided (a heavy wallet's
// seed and tail, or more rows than the page draws), or the flat read comes
// back short, the server's replay of every row answers instead
// (/api/{aave-v3-base,seamless}/flows, lib/api/fetch-aave-base-flows.ts); a
// read that neither gives is a failed read (a replay the server is still building
// is asked again every 45 s, up to 40 times), since a replay of part of a
// history would state the wrong lifetime. Between events each reserve takes
// its day's price from the shared daily price store (/api/prices/daily);
// where that read fails the last event's price is carried. It also gives the
// page the value that ties the panel to the timeline
// (components/shared/flow-focus-context.tsx). The route's summary carries the
// legs of the newest TIMELINE_WINDOW_ROWS events; where the timeline holds or
// opens an older event (`needFrom`), older pages of legs are read
// (/api/{lane}/flows/events) until that event's day is covered.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FolderMembersReader } from "@/lib/shared/folder-members";
import { heldNow, type HeldNow } from "@/lib/shared/flow-sums";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import type { FlowsBuilding } from "@/components/shared/lifetime-flows-skeleton";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import { dailyBlocksFromAnswer, dailyPricesFromAnswer, fetchDailyAnswer } from "@/lib/api/fetch-daily-prices";
import {
  aaveBaseFlowTimeline,
  aaveBaseFocusEvents,
  aaveBaseReplay,
  aaveBaseTimelineFromSummary,
  aaveBaseWrittenOff,
  isAaveBaseInterest,
  type AaveBaseFlowOptions,
  type AaveBaseLiveReserve,
} from "@/lib/aave-v3-base/flows";
import {
  fetchAaveBaseFlowEvents,
  fetchAaveBaseFlows,
  isAaveBaseSummaryAnswer,
  type AaveBaseFlowAnswer,
} from "@/lib/api/fetch-aave-base-flows";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";
import { decimalsWere, unreadTokensIn } from "@/lib/shared/decimals-unread";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { AaveHealthSource } from "@/lib/aave-v3/flows-health";
import { useAaveFamilyHealth } from "@/hooks/useAaveFamilyHealth";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { AaveFamilyEmodeSwitch } from "@/lib/aave-v3/account-switches";

type RouteSummary = Extract<AaveBaseFlowAnswer, { days: unknown }>;

const DAY_S = 86_400;
const BASE_CHAIN_ID = 8453;
/** How long to wait before asking a building replay again, and how many times
 *  (about 30 minutes in all). */
const BUILD_POLL_MS = 45_000;
const BUILD_POLL_MAX = 40;
const NO_EVENTS: readonly BaseActivityEvent[] = [];
const NO_HEALTH: AaveHealthSource = { oracle: "", pool: "", chain: BASE_CHAIN_ID };

export interface AaveV3BaseFlowsInput {
  /** The daily store's family, and the flows route's lane. */
  family: "aave-v3-base" | "seamless" | "aave-v3-arbitrum";
  /** The chain the daily store is asked about; Base where unset. */
  chainId?: number;
  /** No server replay serves this lane (Aave V3 Arbitrum): a history the page
   *  cannot hold whole is a failed read. */
  routeless?: boolean;
  /** The daily price store holds no series for this lane (Aave V3 Arbitrum):
   *  skip the read, and each reserve carries its last event's price. */
  noDailyStore?: boolean;
  wallet: string;
  /** The page's history is elided (`coverage.omitted`): the server's replay
   *  answers without a flat read first. */
  elided: boolean;
  /** The Pool's brand: "Aave" or "Seamless". */
  brand: string;
  /** The block of the Pool's first DeficitCreated (Aave V3 on Base); null
   *  where the Pool writes nothing off unseen. */
  writeOffFrom: number | null;
  notCounted?: readonly string[];
  /** The page's history read is still on its way: wait for it. */
  pending?: boolean;
  /** The page's events, when they are the whole history; null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history; null where the page cannot (the panel
   *  then states a failed read). */
  fetchAll: (() => Promise<{ events: BaseActivityEvent[]; missing: number }>) | null;
  /** The Pool read, where it landed. */
  chain: AaveV3PositionChainResponse | null;
  /** The live read failed: today's balances rest on the last events'. */
  chainFailed?: boolean;
  /** The oracle's price now by lowercase reserve (the page's read). */
  prices: Record<string, number>;
  /** The price chart's health view (ui-jobs 328, ruling 15): the
   *  position-state route's market and what the view names. Unset, the chart
   *  draws the prices alone (Aave V3 Arbitrum, whose prices are its rows'). */
  health?: { market: string; source: AaveHealthSource };
  /** The page's events, whose days' last events the health view reads. */
  pageEvents?: readonly BaseActivityEvent[];
  /** The card's health factor on an open position. */
  liveHf?: number | null;
  /** The account's e-mode switches, once read: the health view's governance
   *  changes wait for them. */
  emode?: readonly AaveFamilyEmodeSwitch[] | null;
  /** The oldest event the timeline holds or has opened (a month read, a
   *  folder's members), unix seconds. Where the route's events do not reach
   *  its day, older pages of their legs are read. */
  needFrom?: number | null;
}

export interface AaveV3BaseFlowsFacts {
  borrower: boolean;
  /** Legs valued at their block's price, at the store's for their day, at the
   *  nearest priced row's, and at today's. */
  priced: { block: number; day: number; nearest: number; today: number };
  liquidations: number;
  /** Liquidations whose liquidator took aTokens, and treasury fees. */
  aTokenSeizures: number;
  treasuryFees: number;
  transfersIn: number;
  transfersOut: number;
  interestRows: number;
  /** The live read failed: today's balances are the last events', as they were. */
  liveFailed: boolean;
  /** What each side is worth now, by the bars. */
  held: HeldNow | null;
  /** "store": days between events at the daily store's price; "carried":
   *  the store did not answer, so each reserve keeps its last event's price; "unkept": this market has none. */
  between: "store" | "carried" | "unkept";
  /** Debt the Pool wrote off that no row states. */
  writtenOff: { symbol: string; amount: number }[];
  /** "route": the server replayed every row the Base box holds, `events` of
   *  them; "page": the page's rows. */
  source: "page" | "route";
  events: number;
}

export function useAaveV3BaseFlows(p: AaveV3BaseFlowsInput): {
  timeline: FlowTimeline | null;
  read: FlowsRead;
  /** What a failed read did not get, where it is not the history. */
  unread?: string;
  /** The server is building the history in the background (rows stored of
   *  rows); the hook asks again until it answers. */
  building: FlowsBuilding | null;
  focus: FlowFocusValue;
  facts: AaveV3BaseFlowsFacts | null;
} {
  const [fetched, setFetched] = useState<{
    events: BaseActivityEvent[] | null;
    route: RouteSummary | null;
    read: FlowsRead;
    building: FlowsBuilding | null;
  }>({ events: null, route: null, read: "reading", building: null });
  const needRead = p.wholeEvents == null && !p.pending;
  const { fetchAll, family, wallet, elided, routeless } = p;
  const chain = p.chainId ?? BASE_CHAIN_ID;
  // A fixture page reads nothing live (components/shared/page-fixture.tsx):
  // with no history in hand the panel draws nothing, and no daily prices.
  const fixture = usePageFixture() != null;
  useEffect(() => {
    if (!needRead) return;
    if (fixture) {
      setFetched({ events: null, route: null, read: "done", building: null });
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const failed = (err?: unknown) => {
      if (err) console.warn("Lifetime flows history not read:", err);
      if (!cancelled) setFetched({ events: null, route: null, read: "failed", building: null });
    };
    // The server's replay of every row.
    const viaRoute = () =>
      routeless || family === "aave-v3-arbitrum" ? failed("no server replay on this lane") : viaFlowsRoute(family);
    const viaFlowsRoute = (lane: "aave-v3-base" | "seamless", attempt = 0): Promise<void> =>
      fetchAaveBaseFlows(lane, wallet).then((a) => {
        if (cancelled) return;
        if (isAaveBaseSummaryAnswer(a)) setFetched({ events: null, route: a, read: "done", building: null });
        else if (a.refused === "building" && attempt < BUILD_POLL_MAX) {
          setFetched({
            events: null,
            route: null,
            read: "reading",
            building: { stored: a.storedRows, rows: a.rows },
          });
          timer = setTimeout(() => void viaFlowsRoute(lane, attempt + 1), BUILD_POLL_MS);
        } else failed(`the flows route refused (${a.refused})`);
      }, failed);
    setFetched({ events: null, route: null, read: "reading", building: null });
    if (elided || !fetchAll) void viaRoute();
    else
      fetchAll()
        .then(({ events, missing }) => {
          if (cancelled) return;
          if (missing > 0) void viaRoute();
          else setFetched({ events, route: null, read: "done", building: null });
        })
        .catch(() => void viaRoute());
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [needRead, fetchAll, family, wallet, elided, routeless, fixture]);

  const history = p.pending ? null : (p.wholeEvents ?? fetched.events);
  // Amounts with no scale draw nothing and add up to nothing.
  const unscaled = useMemo(() => (history ? unreadTokensIn(history) : []), [history]);
  const source = unscaled.length > 0 ? null : history;
  const route = p.pending || p.wholeEvents ? null : fetched.route;

  // The reserves the history names, and its first day, for the store's read.
  const want = useMemo(() => {
    if (route) {
      if (route.days.length === 0) return null;
      const list = route.assets.map((a) => a.asset).sort();
      return { reserves: list, from: route.days[0].day, key: list.join(",") };
    }
    if (!source || source.length === 0) return null;
    const reserves = new Set<string>();
    let first = Infinity;
    for (const e of source) {
      first = Math.min(first, e.timestamp);
      for (const f of e.flows) if (f.token) reserves.add(f.token.toLowerCase());
      const c = (e.context as { data?: { reserve?: string; collateralAsset?: string } }).data;
      if (c?.reserve) reserves.add(c.reserve.toLowerCase());
      if (c?.collateralAsset) reserves.add(c.collateralAsset.toLowerCase());
    }
    const list = [...reserves].sort();
    return { reserves: list, from: Math.floor(first / DAY_S), key: list.join(",") };
  }, [source, route]);
  const [daily, setDaily] = useState<{
    key: string;
    prices: Record<string, [number, number][]> | null;
    blocks?: Record<string, Record<number, number>>;
  } | null>(null);
  useEffect(() => {
    if (!want) return;
    if (p.noDailyStore || fixture) {
      setDaily({ key: want.key, prices: null });
      return;
    }
    const ac = new AbortController();
    fetchDailyAnswer(
      chain,
      want.reserves.map((r) => `${family}:${r}`),
      { from: want.from, signal: ac.signal },
    )
      .then((answer) => {
        // Each day's price and the block it was read at (ui-jobs 743).
        const byKey = answer ? dailyPricesFromAnswer(answer) : null;
        const blocksByKey = answer ? dailyBlocksFromAnswer(answer) : {};
        const prices: Record<string, [number, number][]> = {};
        const blocks: Record<string, Record<number, number>> = {};
        for (const r of want.reserves) {
          const obs = byKey?.[`${family}:${r}`];
          if (obs && obs.length > 0) prices[r] = obs;
          const b = blocksByKey[`${family}:${r}`];
          if (b) blocks[r] = b;
        }
        setDaily({ key: want.key, prices: Object.keys(prices).length > 0 ? prices : null, blocks });
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setDaily({ key: want.key, prices: null });
      });
    return () => ac.abort();
    // `want.key` stands for the reserves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want?.key, want?.from, family, chain, p.noDailyStore, fixture]);
  const dailySettled = want != null && daily?.key === want.key;

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const live = useMemo<Record<string, AaveBaseLiveReserve> | null>(() => {
    if (!p.chain || p.chain.chainStale) return null;
    const out: Record<string, AaveBaseLiveReserve> = {};
    for (const r of p.chain.reserves) {
      const scale = 10 ** r.decimals;
      out[r.address.toLowerCase()] = {
        supply: Number(r.supplyBalanceRaw) / scale,
        debt: Number(r.debtBalanceRaw) / scale,
      };
    }
    return out;
  }, [p.chain]);
  const dailyPrices = dailySettled ? (daily?.prices ?? undefined) : undefined;
  const dailyBlocks = dailySettled ? daily?.blocks : undefined;
  const todayBlock = p.chain && !p.chain.chainStale ? p.chain.blockNumber : null;
  const { brand, writeOffFrom, notCounted, prices } = p;
  const opts = useMemo<AaveBaseFlowOptions | null>(
    () =>
      now != null
        ? {
            now,
            live,
            todayPrices: prices,
            brand,
            writeOffFrom,
            ...(notCounted ? { notCounted } : {}),
            ...(dailyPrices ? { dailyPrices } : {}),
            ...(dailyBlocks ? { dailyBlocks } : {}),
            todayBlock,
          }
        : null,
    [now, live, prices, brand, writeOffFrom, notCounted, dailyPrices, dailyBlocks, todayBlock],
  );
  const replay = useMemo(
    () => (source && opts && (dailySettled || source.length === 0) ? aaveBaseReplay(source, opts) : null),
    [source, opts, dailySettled],
  );
  const routeReady = route != null && opts != null && (dailySettled || route.days.length === 0);
  const replayed = useMemo(
    () =>
      replay && opts
        ? aaveBaseFlowTimeline(replay, opts)
        : routeReady && route && opts
          ? aaveBaseTimelineFromSummary(route, opts)
          : null,
    [replay, opts, route, routeReady],
  );
  const timeline = useAaveFamilyHealth(replayed, {
    wallet,
    market: p.health?.market ?? null,
    source: p.health?.source ?? NO_HEALTH,
    events: p.pageEvents ?? NO_EVENTS,
    liveHf: p.liveHf ?? null,
    emode: p.emode ?? null,
  });
  // The cards' legs past the route's newest events, a page at a time, oldest
  // first; `next` is the cursor of the page after (null at the first event).
  const [older, setOlder] = useState<{
    route: RouteSummary;
    events: FocusEvent[];
    next: string | null;
    failed: boolean;
  } | null>(null);
  /** The page on its way, and the summary it extends. */
  const olderRead = useRef<{ route: RouteSummary; ac: AbortController } | null>(null);
  useEffect(() => () => olderRead.current?.ac.abort(), []);
  const needFrom = p.needFrom ?? null;
  useEffect(() => {
    if (olderRead.current && olderRead.current.route !== route) {
      olderRead.current.ac.abort();
      olderRead.current = null;
    }
    if (replay || !route || needFrom == null || routeless || family === "aave-v3-arbitrum") return;
    if (olderRead.current) return;
    const held = older?.route === route ? older : null;
    if (held?.failed) return;
    const oldest = held?.events[0] ?? route.events[0];
    const next = held
      ? held.next
      : route.events.length > 0 && route.events.length < route.totalEvents
        ? route.events[0].id
        : null;
    // Read until the events open before the day of the oldest event the
    // timeline holds, so that day's cards add up whole.
    if (next == null || !oldest || oldest.ts < Math.floor(needFrom / DAY_S) * DAY_S) return;
    const base = held ?? { route, events: [], next, failed: false };
    const ac = new AbortController();
    olderRead.current = { route, ac };
    const settle = (to: typeof base) => {
      if (olderRead.current?.ac !== ac) return;
      olderRead.current = null;
      setOlder(to);
    };
    fetchAaveBaseFlowEvents(family, wallet, next, TIMELINE_WINDOW_ROWS, ac.signal).then(
      (a) => {
        if ("events" in a) settle({ route, events: [...a.events, ...base.events], next: a.next, failed: false });
        else {
          console.warn("Lifetime flows: older events not read:", a);
          settle({ ...base, failed: true });
        }
      },
      (err) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        console.warn("Lifetime flows: older events not read:", err);
        settle({ ...base, failed: true });
      },
    );
  }, [replay, route, needFrom, older, family, wallet, routeless]);
  const olderEvents = older?.route === route ? older.events : null;
  const focusEvents = useMemo<FocusEvent[]>(
    () =>
      replay
        ? aaveBaseFocusEvents(replay, brand)
        : route
          ? olderEvents && olderEvents.length > 0
            ? [...olderEvents, ...route.events]
            : route.events
          : [],
    [replay, route, olderEvents, brand],
  );
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline);
  const facts = useMemo<AaveV3BaseFlowsFacts | null>(() => {
    if (!replay && routeReady && route && opts)
      return {
        borrower: route.borrower,
        ...route.facts,
        liveFailed: live == null && p.chainFailed === true,
        held: timeline && heldNow(timeline, live != null),
        between: dailyPrices ? "store" : p.noDailyStore ? "unkept" : "carried",
        writtenOff: aaveBaseWrittenOff(route, opts).map((w) => ({ symbol: w.symbol, amount: w.amount })),
        source: "route",
        events: route.totalEvents,
      };
    if (!replay) return null;
    const priced = { block: 0, day: 0, nearest: 0, today: 0 };
    for (const r of replay.replayed)
      for (const l of r.legs) {
        if (isAaveBaseInterest(l.bucket)) continue;
        if (l.basis === "block") priced.block++;
        else if (l.basis === "day") priced.day++;
        else if (l.basis === "nearest") priced.nearest++;
        else priced.today++;
      }
    const rows = (k: string) => replay.replayed.filter((r) => r.legs.some((l) => l.bucket === k)).length;
    return {
      borrower: replay.borrower,
      priced,
      liquidations: replay.replayed.filter((r) => r.ev.context.data.eventType === "liquidation").length,
      aTokenSeizures: new Set(replay.replayed.filter((r) => r.seizureTransfer).map((r) => r.tx)).size,
      treasuryFees: replay.replayed.filter((r) => r.treasuryFee).length,
      transfersIn: rows("received"),
      transfersOut: rows("sent"),
      interestRows: replay.replayed.filter((r) => r.legs.some((l) => isAaveBaseInterest(l.bucket))).length,
      liveFailed: live == null && p.chainFailed === true,
      held: timeline && heldNow(timeline, live != null),
      between: dailyPrices ? "store" : p.noDailyStore ? "unkept" : "carried",
      writtenOff: replay.writtenOff.map((w) => ({ symbol: w.symbol, amount: w.amount })),
      source: "page",
      events: replay.replayed.length,
    };
  }, [replay, live, p.chainFailed, p.noDailyStore, timeline, dailyPrices, route, routeReady, opts]);
  const state: FlowsRead = p.pending
    ? "reading"
    : unscaled.length > 0
      ? "failed"
      : p.wholeEvents == null && fetched.read !== "done"
        ? fetched.read
        : now == null ||
            (source != null && source.length > 0 && !dailySettled) ||
            (route != null && route.days.length > 0 && !dailySettled)
          ? "reading"
          : "done";
  return {
    timeline,
    read: state,
    ...(unscaled.length > 0 ? { unread: decimalsWere(unscaled) } : {}),
    building: state === "reading" ? fetched.building : null,
    focus,
    facts,
  };
}

/** The page's side of `needFrom`: the oldest event the timeline holds (the
 *  preload or a month read, oldest first) or has opened in a folder, and the
 *  folder reader that notes what it opens. */
export function useFlowsNeedFrom(
  held: readonly { timestamp: number }[],
  readFolderMembers: FolderMembersReader,
): { needFrom: number | null; readFolderMembers: FolderMembersReader } {
  const [opened, setOpened] = useState<number | null>(null);
  const noting = useCallback<FolderMembersReader>(
    async (ask) => {
      const r = await readFolderMembers(ask);
      const first = r.events[0]?.timestamp;
      if (first != null) setOpened((was) => (was == null ? first : Math.min(was, first)));
      return r;
    },
    [readFolderMembers],
  );
  const first = held[0]?.timestamp ?? null;
  const needFrom = first == null ? opened : opened == null ? first : Math.min(first, opened);
  return { needFrom, readFolderMembers: noting };
}
