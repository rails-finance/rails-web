"use client";

// The Lifetime flows timeline for a LlamaLend position page: the position's
// whole history replayed by lib/llamalend/flows.ts. A page that holds the
// whole history as events hands them over; a windowed page reads the flat
// history once (the read its CSV export makes), and a read short of the whole
// history is a failed read, since a replay of part of a history would state
// the wrong lifetime. Each row carries what the server stored at its block
// (rails-server mig 373: the AMM's oracle price and the position's state,
// once its filler has reached the block). For a row it has not stored, the
// price is the event-state read's `after.priceOracleRaw` at the block
// (/api/chain/llamalend/event-state, the read its card's detail makes; the
// newest LLAMALEND_BLOCK_READS blocks, several a request), and a row with no
// after-image (an underwater repay, a partial liquidation) has the position
// read at its block from the same read.
// LlamaLend is not in the shared daily price store, so nothing is read
// between events: the collateral keeps its latest event's price. The same
// event-state read at the last event of each of the latest HEALTH_READS_MAX
// days with events gives the chart its Health view and the collateral's
// soft-liquidation band (lib/llamalend/flows-health.ts). It also gives the
// page the value that ties the panel to the timeline
// (components/shared/flow-focus-context.tsx).

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { HEALTH_READS_MAX, healthReadPicks } from "@/lib/shared/flows-health";
import {
  llamalendBandHelp,
  llamalendBandRead,
  llamalendPriceView,
  type LlamalendBandLive,
  type LlamalendBandRead,
} from "@/lib/llamalend/flows-health";
import {
  llamalendFlowEvents,
  llamalendFlowFacts,
  llamalendFlowMarks,
  llamalendFlowReplay,
  llamalendFlowTimeline,
  llamalendFocusEvents,
  llamalendReadBlocks,
  LLAMALEND_COLL_KEY,
  type LlamalendFlowFacts,
  type LlamalendLive,
  type LlamalendStateRead,
} from "@/lib/llamalend/flows";
import {
  llamalendConfigChanges,
  llamalendLifeHasDiscountChange,
  type LlamalendConfigLog,
} from "@/lib/llamalend/config-log";
import { llamalendEventStateGroups } from "@/lib/llamalend/use-event-state";
import type { LlamalendStateAt } from "@/lib/sources/chain/llamalend-event-state";
import { healthReadsWanted } from "@/lib/shared/health-read-gate";
import { fetchChangeLog } from "@/lib/shared/change-log-read";
import { scale1e18 } from "@/lib/llamalend/band-math";
import { cutGroups, daysOf, LevelReads, readGroups } from "@/lib/shared/level-reads";
import { useLeaveSignal } from "@/hooks/useLeaveSignal";
import { useLevelGroups } from "@/hooks/useLevelGroups";
import type { HealthPick } from "@/hooks/useFlowsHealth";
import { withChanges } from "@/lib/shared/flows-changes";

const DAY_S = 86_400;

/** The position at the end of one block: its balances (base units), null
 *  where the read failed, and the price. */
interface StateAt {
  state: LlamalendStateRead | null;
  /** AMM.price_oracle at the block's end, borrowed per collateral. */
  price: number | null;
}

/** What an answer states of the end of its block. */
function stateAtOf(a: LlamalendStateAt | null | undefined): StateAt | null {
  if (!a) return null;
  const state = !a.hasLoan
    ? { coll: BigInt(0), debt: BigInt(0) }
    : a.collateralRaw == null || a.debtRaw == null
      ? null
      : { coll: BigInt(a.collateralRaw), debt: BigInt(a.debtRaw) };
  const raw = typeof a.priceOracleRaw === "string" && /^\d+$/.test(a.priceOracleRaw) ? BigInt(a.priceOracleRaw) : null;
  return { state, price: raw != null && raw > BigInt(0) ? scale1e18(raw) : null };
}

/** The position at the end of each block, from the reads the event cards share
 *  (lib/llamalend/use-event-state.ts), GROUP_BLOCKS a request, or a page
 *  fixture's. A block that was not read is absent. */
async function loadStatesAt(
  controller: string,
  user: string,
  blocks: readonly number[],
  fixture: LlamalendFixtureReads | undefined,
  live: () => boolean,
  stop?: AbortSignal,
): Promise<Map<number, StateAt>> {
  const out = new Map<number, StateAt>();
  const take = (block: number, a: LlamalendStateAt | null | undefined) => {
    const at = stateAtOf(a);
    if (at) out.set(block, at);
  };
  if (fixture) for (const b of blocks) take(b, fixture.states[b]);
  else {
    const picks = blocks.map((blockNumber) => ({ blockNumber }));
    const reads = await readGroups(
      cutGroups(picks),
      llamalendEventStateGroups<{ blockNumber: number }>(controller, user),
      live,
      () => {},
      undefined,
      stop,
    );
    for (const [p, r] of reads) take(p.blockNumber, r.after);
  }
  return out;
}

export interface LlamalendFlowsInput {
  controller: string;
  /** The position's owner, for the reads of its state at a block. */
  user: string;
  /** The page's events, when they are the whole history; null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history; null where the page has no such read. */
  fetchAll: (() => Promise<{ events: BaseActivityEvent[]; missing: number }>) | null;
  collSymbol: string | null;
  debtSymbol: string | null;
  open: boolean;
  /** The page's live read of the position, null until it lands or where it
   *  failed; `liveSettled` says whether it is still out. */
  live: LlamalendLive | null;
  liveSettled: boolean;
  /** The market's A and the live read's band and health, for the chart's
   *  Health view and band; null where the live read has none. */
  band: { A: number | null; live: LlamalendBandLive | null } | null;
  /** The Lifetime flows panel's charts are open: the health view's reads wait
   *  for them (hooks/useFlowsHealth.ts). Undefined reads at once. */
  chartsShown?: boolean;
  /** A page fixture's reads: its rows carry what the server stores at their
   *  blocks, and what they do not is a read that gave nothing. */
  fixture?: LlamalendFixtureReads;
}

/** The reads a page fixture answers in place of the routes. */
export interface LlamalendFixtureReads {
  /** The position at the end of a block, by the block. */
  states: Record<string, LlamalendStateAt>;
  /** The market's setter logs; null where the file has none. */
  configLog: LlamalendConfigLog | null;
}

export function useLlamalendFlows(p: LlamalendFlowsInput): {
  timeline: FlowTimeline | null;
  read: FlowsRead;
  focus: FlowFocusValue;
  facts: LlamalendFlowFacts | null;
  /** The flow history over these events alone, for the strip's marks. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null;
  /** The band and health reads are in, or there are none to make. */
  levelsRead: boolean;
} {
  const { fixture } = p;
  const [fetched, setFetched] = useState<{ events: BaseActivityEvent[] | null; read: FlowsRead }>({
    events: null,
    read: "reading",
  });
  const needRead = p.wholeEvents == null;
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

  const source = p.wholeEvents ?? fetched.events;
  const bare = useMemo(() => (source ? llamalendFlowEvents(source) : null), [source]);
  const blocks = useMemo(() => (bare ? llamalendReadBlocks(bare) : null), [bare]);
  // The blocks whose band and health the chart reads: the last event of each
  // of the latest HEALTH_READS_MAX days with events, and before an event that
  // leaves no debt the one before it, whose band and health its day ends on.
  const bandBlocks = useMemo(() => {
    if (!bare) return null;
    const picks = healthReadPicks(
      bare.map((e) => ({ blockNumber: e.block, timestamp: e.ts })),
      HEALTH_READS_MAX,
    );
    const from = picks[0]?.blockNumber ?? Infinity;
    const at = new Map(picks.map((e) => [e.blockNumber, e]));
    bare.forEach((e, i) => {
      const was = bare[i - 1];
      if (was && e.debtAfter === BigInt(0) && was.block >= from && was.block !== e.block && !at.has(was.block))
        at.set(was.block, { blockNumber: was.block, timestamp: was.ts });
    });
    return [...at.values()].sort((a, b) => a.blockNumber - b.blockNumber);
  }, [bare]);
  const blocksKey = blocks ? `${p.controller}:${p.user}:${blocks.join(",")}` : null;
  const [reads, setReads] = useState<{
    key: string;
    prices: Map<number, number>;
    states: Map<number, LlamalendStateRead>;
  } | null>(null);
  const stop = useLeaveSignal(`${p.controller}:${p.user}`);
  useEffect(() => {
    if (!blocks || !blocksKey) return;
    let live = true;
    loadStatesAt(p.controller, p.user, blocks, fixture, () => live, stop.current).then((at) => {
      if (!live) return;
      const prices = new Map<number, number>();
      const states = new Map<number, LlamalendStateRead>();
      for (const [b, v] of at) {
        if (v.price != null) prices.set(b, v.price);
        if (v.state) states.set(b, v.state);
      }
      setReads({ key: blocksKey, prices, states });
    });
    return () => {
      live = false;
    };
    // `blocksKey` stands for the controller, the owner and the blocks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocksKey]);
  const got = reads != null && reads.key === blocksKey ? reads : null;
  const rows = useMemo(
    () => (source && got ? llamalendFlowEvents(source, got.prices, got.states, new Set(blocks)) : null),
    [source, got, blocks],
  );

  // The market's discount and policy setter logs
  // (/api/chain/llamalend/config-log), one read per page. A failed read
  // leaves `configLog` null: no marker draws.
  const logController = source ? p.controller.toLowerCase() : null;
  const [configLogs, setConfigLogs] = useState<{
    key: string;
    log: LlamalendConfigLog | null;
    unavailable: boolean;
  } | null>(null);
  useEffect(() => {
    if (!logController) return;
    if (fixture) {
      setConfigLogs({ key: logController, log: fixture.configLog, unavailable: false });
      return;
    }
    const ac = new AbortController();
    fetchChangeLog<LlamalendConfigLog>(`/api/chain/llamalend/config-log?controller=${logController}`, ac.signal)
      .then((read) => setConfigLogs({ key: logController, ...read }))
      .catch(() => {});
    return () => ac.abort();
  }, [logController, fixture]);
  const configLogSettled = logController == null || configLogs?.key === logController;
  const configLog = logController != null && configLogs?.key === logController ? configLogs.log : null;
  const configLogUnavailable = logController != null && configLogs?.key === logController && configLogs.unavailable;

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const opts = useMemo(
    () =>
      now != null && p.collSymbol && p.debtSymbol && p.liveSettled
        ? { collSymbol: p.collSymbol, debtSymbol: p.debtSymbol, now, open: p.open, live: p.live }
        : null,
    [now, p.collSymbol, p.debtSymbol, p.open, p.live, p.liveSettled],
  );
  const replay = useMemo(
    () => (rows && opts && rows.length > 0 ? llamalendFlowReplay(rows, opts) : null),
    [rows, opts],
  );
  const over = useCallback(
    (only: ReadonlySet<string>) => (replay && opts ? llamalendFlowMarks(replay, opts, only) : null),
    [replay, opts],
  );
  const plain = useMemo(() => (rows && opts ? llamalendFlowTimeline(rows, opts) : null), [rows, opts]);
  // The band and health reads, after the timeline's own and once the
  // reader asks (lib/shared/health-read-gate.ts): the panel draws first
  // and the view joins when every read has settled. Once started they are kept.
  const wantedKey =
    got && bandBlocks ? `${p.controller}:${p.user}:${bandBlocks.map((e) => e.blockNumber).join(",")}` : null;
  const wanted = healthReadsWanted({
    chartsShown: p.chartsShown,
    eventTimes: bare?.map((e) => e.ts) ?? [],
    timeline: plain,
  });
  const [startedFor, setStartedFor] = useState<string | null>(null);
  if (wantedKey && wanted && startedFor !== wantedKey) setStartedFor(wantedKey);
  const bandKey = wantedKey && (wanted || startedFor === wantedKey) ? wantedKey : null;
  const eventDays = useMemo(() => daysOf((bare ?? []).map((e) => ({ timestamp: e.ts }))), [bare]);
  const groups = useMemo(
    () => (bandKey && !fixture ? llamalendEventStateGroups<HealthPick>(p.controller, p.user) : null),
    [bandKey, fixture, p.controller, p.user],
  );
  const [levelReads] = useState(() => new LevelReads());
  const grouped = useLevelGroups(
    groups,
    () => cutGroups(bandBlocks ?? [], Math.max(0, eventDays - HEALTH_READS_MAX)),
    bandKey ?? "",
    levelReads,
  );
  const bands = useMemo(() => {
    const at: (readonly [number, LlamalendStateAt])[] | null =
      fixture && bandKey
        ? (bandBlocks ?? []).flatMap(({ blockNumber: b }) =>
            fixture.states[b] ? [[b, fixture.states[b]] as const] : [],
          )
        : (grouped?.reads.map((r) => [r.pick.blockNumber, r.read.after] as const) ?? null);
    if (!at) return null;
    const out = new Map<number, LlamalendBandRead>();
    for (const [b, after] of at) {
      const band = llamalendBandRead(after);
      if (band) out.set(b, band);
    }
    return out;
  }, [grouped, fixture, bandKey, bandBlocks]);
  const missed = useMemo(() => new Set(grouped?.missed.map((m) => m.blockNumber)), [grouped]);
  useEffect(() => {
    levelReads.set({
      missed: grouped?.missed.length
        ? {
            days: daysOf(grouped.missed),
            of: daysOf(bandBlocks ?? []),
            final: grouped.final.size === grouped.missed.length,
          }
        : null,
    });
  }, [levelReads, grouped, bandBlocks]);
  // Each change to the market's discounts or policy, marked on the events
  // row (lib/llamalend/config-log.ts).
  const changes = useMemo(
    () =>
      rows && p.collSymbol && p.debtSymbol
        ? llamalendConfigChanges(configLog, rows, `${p.collSymbol}/${p.debtSymbol}`)
        : [],
    [configLog, rows, p.collSymbol, p.debtSymbol],
  );
  const discountChanged = useMemo(() => {
    if (!rows?.length || !opts) return false;
    const first = Math.floor(rows[0].ts / DAY_S);
    const last = opts.open ? Math.floor(opts.now / DAY_S) : Math.floor(rows[rows.length - 1].ts / DAY_S);
    return llamalendLifeHasDiscountChange(changes, first, last);
  }, [rows, opts, changes]);
  // The Health view and the collateral's band (lib/llamalend/flows-health.ts).
  const band = p.band;
  const timeline = useMemo(() => {
    if (!plain || !rows || !opts || !bands || !band || !p.collSymbol || !p.debtSymbol) return plain;
    const v = llamalendPriceView(rows, bands, {
      now: opts.now,
      open: opts.open,
      A: band.A,
      live: band.live,
      collSymbol: p.collSymbol,
      debtSymbol: p.debtSymbol,
      cap: HEALTH_READS_MAX,
      missed,
      discountChanged,
    });
    if (!v.health && !v.band) return plain;
    return {
      ...plain,
      ...(v.health ? { health: v.health } : {}),
      priceMarks: {
        ...plain.priceMarks,
        [LLAMALEND_COLL_KEY]: {
          ...plain.priceMarks?.[LLAMALEND_COLL_KEY],
          ...(v.band ? { band: v.band } : {}),
          help: llamalendBandHelp(p.collSymbol, p.debtSymbol, HEALTH_READS_MAX),
        },
      },
    };
  }, [plain, rows, opts, bands, missed, band, p.collSymbol, p.debtSymbol, discountChanged]);
  const changed = useMemo(
    () => withChanges(timeline && { ...timeline, levelReads }, changes, configLogUnavailable),
    [timeline, levelReads, changes, configLogUnavailable],
  );
  const focusEvents = useMemo(
    () =>
      replay && changed && p.collSymbol && p.debtSymbol ? llamalendFocusEvents(replay, p.collSymbol, p.debtSymbol) : [],
    [replay, changed, p.collSymbol, p.debtSymbol],
  );
  const facts = useMemo(() => (replay ? llamalendFlowFacts(replay, changed) : null), [replay, changed]);
  const read: FlowsRead =
    p.wholeEvents == null && fetched.read !== "done"
      ? fetched.read
      : now == null || !p.liveSettled || !p.collSymbol || !p.debtSymbol || rows == null || !configLogSettled
        ? "reading"
        : rows.length > 0 && changed == null
          ? "failed"
          : "done";
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), changed, read);
  return { timeline: changed, read, focus, facts, over, levelsRead: bands != null || bandBlocks?.length === 0 };
}
