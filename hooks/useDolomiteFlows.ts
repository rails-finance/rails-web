"use client";

// The Lifetime flows timeline for a Dolomite account page: the account's
// whole history replayed by lib/dolomite/flows.ts. A page that holds the whole
// history as events hands them over; a windowed page reads the flat history
// once (the read its CSV export makes), and a read short of the whole history
// is a failed read, since a replay of part of a history would state the wrong
// lifetime. Each row is valued at the oracle price the route serves at its
// block, else its market's price that day from the shared daily price store
// (/api/prices/daily), which also prices the days between; where that read
// fails each market keeps its last event's price. It also gives the page the
// value that ties the panel to the timeline
// (components/shared/flow-focus-context.tsx) and each event's account for its
// card's ledgers. A borrowing account's chart opens on its margin ratio
// against its line (lib/dolomite/flows-health.ts): the margin ratio, the
// override and each market's premium read at the block of each picked event
// (/api/chain/dolomite/risk-at-block), each risk setter log that moved one a
// marker (/api/chain/dolomite/risk-log).

import { useCallback, useEffect, useMemo, useState } from "react";
import { heldNow, type HeldNow } from "@/lib/shared/flow-sums";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { decimalsWere, unreadTokensIn } from "@/lib/shared/decimals-unread";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { dailyBlocksFromAnswer, dailyPricesFromAnswer, fetchDailyAnswer } from "@/lib/api/fetch-daily-prices";
import {
  DL,
  dolomiteEventStates,
  dolomiteFlowMarks,
  dolomiteFlowReplay,
  dolomiteFlowRows,
  dolomiteFlowTimeline,
  dolomiteFocusEvents,
  dolomitePricing,
  dolomiteSeriesKey,
  type DolomiteEventState,
  type DolomiteFlowOptions,
  type DolomiteFlowReplay,
  type DolomiteLiveMarket,
  type DolomitePriceBasis,
} from "@/lib/dolomite/flows";
import {
  DOLOMITE_HEALTH_SOURCE,
  dolomiteRiskChanges,
  dolomiteHealthReader,
  type DolomiteRisk,
  type DolomiteRiskLog,
} from "@/lib/dolomite/flows-health";
import { useFlowsHealth, type HealthPick, type HealthReader } from "@/hooks/useFlowsHealth";
import { fetchChangeLog, type ChangeLogRead } from "@/lib/shared/change-log-read";
import { withChanges } from "@/lib/shared/flows-changes";
import { dolomiteHasRisk } from "@/components/protocol/dolomite/dolomite-risk-slot";

const DAY_S = 86_400;
const NO_EVENTS: never[] = [];

export interface DolomiteFlowsInput {
  owner: string;
  /** The account number (a uint256 as a string). */
  accountNumber: string;
  /** The page's history read is still on its way: wait for it. */
  pending?: boolean;
  /** The page's events, when they are the whole history; null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history; null where the page cannot (the panel
   *  then states a failed read). */
  fetchAll: (() => Promise<{ events: BaseActivityEvent[]; missing: number }>) | null;
  /** The page's live read, where it landed. */
  chain: DolomiteChainResponse | null;
  /** The live read failed: today's balances rest on the last events'. */
  chainFailed?: boolean;
  /** The Lifetime flows panel's charts are open: the health view's reads wait
   *  for them (hooks/useFlowsHealth.ts). Undefined reads at once. */
  chartsShown?: boolean;
  /** A page fixture's prices, in place of every read this hook makes. */
  fixturePrices?: DolomiteFixturePrices;
}

/** A page fixture's oracle prices in USD, each market's by UTC day. */
export interface DolomiteFixturePrices {
  daily: Record<string, [day: number, usd: number][]>;
}

export interface DolomiteFlowsFacts {
  borrower: boolean;
  /** Rows with a flow by how their price was found. */
  pricing: Record<DolomitePriceBasis, number>;
  liquidations: number;
  /** Rows on which the account was the liquidator. */
  asLiquidator: number;
  /** Transfer rows in and out, and how many of them were between the
   *  owner's other accounts. */
  transfers: number;
  ownTransfers: number;
  trades: number;
  /** Every line a row filled (`DL` keys). */
  used: string[];
  /** The live read failed: today's balances are the last events', grown. */
  liveFailed: boolean;
  /** What each side is worth now, by the bars. */
  held: HeldNow | null;
  /** "store": days between events at the daily store's price; "carried":
   *  the store did not answer, so each market keeps its last event's price. */
  between: "store" | "carried";
}

/** The live read as the replay reads it, by market id. */
export function dolomiteLive(chain: DolomiteChainResponse | null): Record<string, DolomiteLiveMarket> | null {
  if (!chain || chain.chainStale) return null;
  const out: Record<string, DolomiteLiveMarket> = {};
  for (const b of chain.balances) {
    const par = Number(b.parRaw);
    const wei = Number(b.weiRaw);
    const index = par !== 0 && Number.isFinite(wei / par) ? wei / par : null;
    out[String(b.marketId)] = {
      balance: b.wei,
      supplyIndex: b.wei > 0 ? index : null,
      borrowIndex: b.wei < 0 ? index : null,
      price: b.priceUsd != null && b.priceUsd > 0 ? b.priceUsd : null,
      block: chain.blockNumber,
      supplyApr: b.supplyAprPct != null ? b.supplyAprPct / 100 : null,
      borrowApr: b.borrowAprPct != null ? b.borrowAprPct / 100 : null,
    };
  }
  return out;
}

export function useDolomiteFlows(p: DolomiteFlowsInput): {
  timeline: FlowTimeline | null;
  read: FlowsRead;
  /** What a failed read did not get, where it is not the history. */
  unread?: string;
  focus: FlowFocusValue;
  facts: DolomiteFlowsFacts | null;
  states: Map<string, DolomiteEventState> | null;
  /** The account's whole replay: the overview's last life
   *  (lib/dolomite/life.ts). */
  replay: DolomiteFlowReplay | null;
  /** The flow history over these events alone, for the strip's marks. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null;
  /** The margin ratio view makes no read: a page fixture stands in. */
  noReader: boolean;
} {
  const [fetched, setFetched] = useState<{ events: BaseActivityEvent[] | null; read: FlowsRead }>({
    events: null,
    read: "reading",
  });
  const needRead = p.wholeEvents == null && !p.pending;
  const { fetchAll, fixturePrices } = p;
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

  const history = p.pending ? null : (p.wholeEvents ?? fetched.events);
  // Amounts with no scale draw nothing and add up to nothing.
  const unscaled = useMemo(() => (history ? unreadTokensIn(history) : []), [history]);
  const source = unscaled.length > 0 ? null : history;
  const { owner } = p;
  // Null where a row carries no index: the panel states a failed read.
  const rows = useMemo(() => (source ? dolomiteFlowRows(source, owner) : undefined), [source, owner]);

  // The daily store, one read per page: each market's series from its first
  // row's day. A failed or empty read carries the last event's price.
  const want = useMemo(() => {
    if (!rows || rows.length === 0) return null;
    const markets = [...new Set(rows.map((r) => r.market))];
    return { markets, from: Math.floor(rows[0].ts / DAY_S) - 1, key: markets.join(",") };
  }, [rows]);
  const [daily, setDaily] = useState<{
    key: string;
    prices: Record<string, [number, number][]> | null;
    /** The block each day's price was read at, by market and day (ui-jobs 743). */
    blocks?: Record<string, Record<number, number>>;
  } | null>(null);
  useEffect(() => {
    if (!want) return;
    if (fixturePrices) {
      setDaily({ key: want.key, prices: fixturePrices.daily });
      return;
    }
    const ac = new AbortController();
    fetchDailyAnswer(1, want.markets.map(dolomiteSeriesKey), { from: want.from, signal: ac.signal })
      .then((body) => {
        const byKey = body ? dailyPricesFromAnswer(body) : null;
        const blocksByKey = body ? dailyBlocksFromAnswer(body) : {};
        const prices: Record<string, [number, number][]> = {};
        const blocks: Record<string, Record<number, number>> = {};
        for (const m of want.markets) {
          const obs = byKey?.[dolomiteSeriesKey(m)];
          if (obs) prices[m] = obs;
          const b = blocksByKey[dolomiteSeriesKey(m)];
          if (b) blocks[m] = b;
        }
        setDaily({ key: want.key, prices: Object.keys(prices).length > 0 ? prices : null, blocks });
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setDaily({ key: want.key, prices: null });
      });
    return () => ac.abort();
    // `want.key` stands for the markets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want?.key, want?.from]);
  const dailySettled = want != null && daily?.key === want.key;

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const live = useMemo(() => dolomiteLive(p.chain), [p.chain]);
  const dailyPrices = dailySettled ? (daily?.prices ?? undefined) : undefined;
  const dailyBlocks = dailySettled ? daily?.blocks : undefined;
  const opts = useMemo<DolomiteFlowOptions | null>(
    () =>
      now != null
        ? { now, live, ...(dailyPrices ? { dailyPrices } : {}), ...(dailyBlocks ? { dailyBlocks } : {}) }
        : null,
    [now, live, dailyPrices, dailyBlocks],
  );
  const ready = Array.isArray(rows) && opts != null && (dailySettled || rows.length === 0);
  const replay = useMemo(() => (rows && opts && ready ? dolomiteFlowReplay(rows, opts) : null), [rows, opts, ready]);
  const over = useCallback((only: ReadonlySet<string>) => (replay ? dolomiteFlowMarks(replay, only) : null), [replay]);
  const replayedTimeline = useMemo(
    () => (rows && opts && ready ? dolomiteFlowTimeline(rows, opts) : null),
    [rows, opts, ready],
  );

  // The margin ratio view (ui-jobs 328 steps 5 and 8): the line, premiums
  // and override at each picked event's block, today the card's.
  const chain = p.chain && !p.chain.chainStale ? p.chain : null;
  const risk = useMemo<DolomiteRisk | null>(
    () =>
      chain &&
      chain.requiredCollateralization != null &&
      chain.requiredCollateralization > 0 &&
      chain.override.active != null
        ? {
            block: chain.blockNumber,
            required: chain.requiredCollateralization,
            override: chain.override.active,
            ratio: dolomiteHasRisk(chain) ? chain.collateralization : null,
          }
        : null,
    [chain],
  );
  const borrower = replay?.borrower ?? false;
  // Each picked event's risk figures, at its block.
  const healthEvents = useMemo<HealthPick[]>(
    () => (borrower && rows ? rows.map((r) => ({ blockNumber: r.block, timestamp: r.ts, txHash: r.tx })) : NO_EVENTS),
    [borrower, rows],
  );
  const { accountNumber } = p;
  const reader = useMemo<HealthReader | null>(() => {
    if (!borrower || !want || fixturePrices) return null;
    return dolomiteHealthReader(owner, accountNumber, want.markets);
  }, [borrower, want, owner, accountNumber, fixturePrices]);
  const healthTimeline = useFlowsHealth(replayedTimeline, {
    reader,
    source: DOLOMITE_HEALTH_SOURCE,
    events: healthEvents,
    liveHf: risk?.ratio != null && risk.ratio > 0 ? risk.ratio / risk.required : null,
    liveLine: risk?.required ?? null,
    chartsShown: p.chartsShown,
  });

  // The core's risk setter logs, one read per page, for the chart's markers.
  const [riskRead, setRiskRead] = useState<ChangeLogRead<DolomiteRiskLog>>({ log: null, unavailable: false });
  useEffect(() => {
    if (!borrower || fixturePrices) return;
    const ac = new AbortController();
    fetchChangeLog<DolomiteRiskLog>("/api/chain/dolomite/risk-log", ac.signal)
      .then((read) => setRiskRead(read))
      .catch(() => {});
    return () => ac.abort();
  }, [borrower, fixturePrices]);
  const marketSymbols = useMemo(() => {
    const out = new Map<string, string>();
    for (const r of rows ?? []) if (!out.has(r.market)) out.set(r.market, r.symbol);
    return out;
  }, [rows]);
  const changes = useMemo(() => dolomiteRiskChanges(riskRead.log, marketSymbols), [riskRead, marketSymbols]);
  const timeline = useMemo(
    () => withChanges(healthTimeline, changes, riskRead.unavailable),
    [healthTimeline, changes, riskRead.unavailable],
  );
  const focusEvents = useMemo(() => (replay ? dolomiteFocusEvents(replay) : []), [replay]);
  const states = useMemo(() => (replay && opts ? dolomiteEventStates(replay, opts) : null), [replay, opts]);
  const facts = useMemo<DolomiteFlowsFacts | null>(() => {
    if (!replay) return null;
    const rowsWith = (pred: (k: string) => boolean) =>
      replay.replayed.filter((r) => r.legs.some((l) => pred(l.bucket))).length;
    const transferKeys = new Set<string>([DL.received, DL.sent, DL.borrowedSent, DL.repaidTransfer]);
    const tradeKeys = new Set<string>([DL.bought, DL.sold, DL.borrowedTrade, DL.repaidTrade]);
    return {
      borrower: replay.borrower,
      pricing: dolomitePricing(replay),
      liquidations: replay.replayed.filter(
        (r) => (r.ev.kind === "liquidation" || r.ev.kind === "vaporize") && r.legs.length > 0,
      ).length,
      asLiquidator: rowsWith((k) => k === DL.seizedIn),
      transfers: rowsWith((k) => transferKeys.has(k)),
      ownTransfers: replay.replayed.filter((r) => r.ev.ownTransfer && r.legs.some((l) => transferKeys.has(l.bucket)))
        .length,
      trades: rowsWith((k) => tradeKeys.has(k)),
      used: [...new Set(replay.replayed.flatMap((r) => r.legs.map((l) => l.bucket)))],
      liveFailed: live == null && p.chainFailed === true,
      held: timeline && heldNow(timeline, live != null),
      between: dailyPrices ? "store" : "carried",
    };
  }, [replay, live, p.chainFailed, timeline, dailyPrices]);
  const state: FlowsRead = p.pending
    ? "reading"
    : p.wholeEvents == null && fetched.read !== "done"
      ? fetched.read
      : rows === null || unscaled.length > 0
        ? "failed"
        : now == null || (rows != null && rows.length > 0 && !dailySettled)
          ? "reading"
          : "done";
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, state);
  return {
    timeline,
    read: state,
    ...(unscaled.length > 0 ? { unread: decimalsWere(unscaled) } : {}),
    focus,
    facts,
    states,
    replay,
    over,
    noReader: fixturePrices != null,
  };
}
