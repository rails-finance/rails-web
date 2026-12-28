"use client";

// The Lifetime flows timeline for a Moonwell account page, Ethereum or Base:
// the account's whole history replayed by lib/shared/ctoken-flows.ts through
// lib/moonwell/flows.ts. A page that holds the whole history as events hands
// them over; a windowed or folder-served page reads the flat history once
// (the read its CSV export makes), and a read short of the whole history is a
// failed read, since a replay of part of a history would state the wrong
// lifetime. Every row carries its oracle price at its block, so nothing is
// read per row; between events each market takes its day's price from the
// shared daily price store (/api/prices/daily), and where that read fails the
// last event's price is carried. It also gives the page the value that ties
// the panel to the timeline (components/shared/flow-focus-context.tsx) and
// each event's account for its card's ledgers.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { ctokenSums, heldNow, type FlowSums, type HeldNow } from "@/lib/shared/flow-sums";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { MoonwellChainResponse } from "@/lib/api/fetch-moonwell-position";
import { dailyBlocksFromAnswer, dailyPricesFromAnswer, fetchDailyAnswer } from "@/lib/api/fetch-daily-prices";
import {
  ctokenEventStates,
  ctokenFlowMarks,
  ctokenFlowReplay,
  ctokenFlowTimeline,
  ctokenFocusEvents,
  ctokenPricing,
  CT,
  type CTokenEventStates,
  type CTokenFlowReplay,
  type CTokenFlowOptions,
  type CTokenLiveMarket,
} from "@/lib/shared/ctoken-flows";
import { moonwellFlowRows, moonwellSeriesKey } from "@/lib/moonwell/flows";
import { MOONWELL_MARKET_BY_KEY } from "@/lib/moonwell/asset-catalog";
import { ctokenCardLines, ctokenHealthReader, ctokenHealthSource, ctokenTodayRead } from "@/lib/shared/ctoken-health";
import { useCTokenFactorChanges } from "@/hooks/useFactorChanges";
import { factorChangePicks } from "@/lib/shared/collateral-factor-changes";
import { withChanges } from "@/lib/shared/flows-changes";
import { cardLevels } from "@/lib/shared/flows-health";
import { useFlowsHealth } from "@/hooks/useFlowsHealth";

const DAY_S = 86_400;

export interface MoonwellFlowsInput {
  /** 1 or 8453: the daily store's chain. */
  chainId: number;
  /** The page's own history read is still on its way: wait for it. */
  pending?: boolean;
  /** The page's events, when they are the whole history; null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history; null where the page cannot (the panel
   *  then states a failed read). */
  fetchAll: (() => Promise<{ events: BaseActivityEvent[]; missing: number }>) | null;
  /** The page's live read, where it landed. */
  chain: MoonwellChainResponse | null;
  /** The live read failed: today's balances rest on the last events'. */
  chainFailed?: boolean;
  /** A market key's mToken address, lowercased. */
  mtokenOf: (market: string) => string;
  /** The account, for the health view's factor reads. */
  wallet: string;
  /** The Lifetime flows panel's charts are open: the health view's reads wait
   *  for them (hooks/useFlowsHealth.ts). Undefined reads at once. */
  chartsShown?: boolean;
  /** A page fixture's prices, in place of every read this hook makes. */
  fixturePrices?: MoonwellFixturePrices;
}

/** A page fixture's oracle prices in USD: each market's by UTC day. A row
 *  carries the price at its own block. */
export interface MoonwellFixturePrices {
  daily: Record<string, [day: number, usd: number][]>;
}

/** No market to ask the factor log about: under a page fixture. */
const NO_MARKETS: ReadonlyMap<string, { asset: string; symbol: string }> = new Map();

export interface MoonwellFlowsFacts {
  borrower: boolean;
  /** Rows with a flow valued at their own block's price, and at the nearest
   *  priced row's. */
  priced: number;
  nearest: number;
  /** Rows with a flow and no dollar figure: no price within 7 days of them. */
  noFigure: number;
  liquidations: number;
  transfersIn: number;
  transfersOut: number;
  sums: FlowSums;
  /** What each side is worth now, by the bars. */
  held: HeldNow | null;
  /** A balance today is the last event's, grown at the market's rate. */
  estimated: boolean;
  /** "store": days between events at the daily store's price; "carried":
   *  the store did not answer, so each market keeps its last event's price. */
  between: "store" | "carried";
}

export function useMoonwellFlows(p: MoonwellFlowsInput): {
  timeline: FlowTimeline | null;
  read: FlowsRead;
  focus: FlowFocusValue;
  facts: MoonwellFlowsFacts | null;
  states: CTokenEventStates | null;
  /** The replay behind the timeline: the overview's last life. */
  replay: CTokenFlowReplay | null;
  /** The flow history over these events alone, for the strip's marks. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null;
  /** The health view makes no read: a page fixture stands in. */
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

  const source = p.pending ? null : (p.wholeEvents ?? fetched.events);
  const { mtokenOf, chainId } = p;
  // Each market's underlying, for the icons: the live read's, else Ethereum's
  // catalog (Base resolves its roster at read time, so a market the read does
  // not list keeps its symbol alone).
  const chainMarkets = p.chain?.markets;
  const underlyingOf = useMemo(() => {
    const read = new Map((chainMarkets ?? []).map((m) => [m.market, m.underlying]));
    return (market: string): string | null =>
      read.get(market) ?? (chainId === 1 ? (MOONWELL_MARKET_BY_KEY[market]?.underlying ?? null) : null);
  }, [chainMarkets, chainId]);
  const rows = useMemo(
    () => (source ? moonwellFlowRows(source, mtokenOf, underlyingOf) : null),
    [source, mtokenOf, underlyingOf],
  );

  // The daily store, one read per page: each market's series from its first
  // row's day. A failed or empty read carries the last event's price.
  const want = useMemo(() => {
    if (!rows || rows.length === 0) return null;
    const markets = [...new Set(rows.map((r) => r.market))];
    return { markets, from: Math.floor(rows[0].ts / DAY_S), key: markets.join(",") };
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
    fetchDailyAnswer(
      chainId,
      want.markets.map((m) => moonwellSeriesKey(mtokenOf(m))),
      { from: want.from, signal: ac.signal },
    )
      .then((body) => {
        const byKey = body ? dailyPricesFromAnswer(body) : null;
        const blocksByKey = body ? dailyBlocksFromAnswer(body) : {};
        const prices: Record<string, [number, number][]> = {};
        const blocks: Record<string, Record<number, number>> = {};
        for (const m of want.markets) {
          const obs = byKey?.[moonwellSeriesKey(mtokenOf(m))];
          if (obs) prices[m] = obs;
          const b = blocksByKey[moonwellSeriesKey(mtokenOf(m))];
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
  }, [want?.key, want?.from, chainId, mtokenOf, fixturePrices]);
  const dailySettled = want != null && daily?.key === want.key;

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const live = useMemo<Record<string, CTokenLiveMarket> | null>(() => {
    if (!p.chain || p.chain.chainStale) return null;
    const out: Record<string, CTokenLiveMarket> = {};
    for (const m of p.chain.markets)
      out[m.market] = {
        supply: m.supplyUnderlying,
        debt: m.borrowUnderlying,
        exchangeRate: m.exchangeRate > 0 ? m.exchangeRate : null,
        price: m.priceUsd != null && m.priceUsd > 0 ? m.priceUsd : null,
        block: p.chain.blockNumber,
        supplyApr: m.supplyApr,
        borrowApr: m.borrowApr,
      };
    return out;
  }, [p.chain]);
  const dailyPrices = dailySettled ? (daily?.prices ?? undefined) : undefined;
  const dailyBlocks = dailySettled ? daily?.blocks : undefined;
  const opts = useMemo<CTokenFlowOptions | null>(
    () =>
      now != null
        ? {
            vocab: { brand: "Moonwell", receipt: "mToken" },
            now,
            live,
            ...(dailyPrices ? { dailyPrices } : {}),
            ...(dailyBlocks ? { dailyBlocks } : {}),
          }
        : null,
    [now, live, dailyPrices, dailyBlocks],
  );
  const replay = useMemo(() => (rows && opts && rows.length > 0 ? ctokenFlowReplay(rows, opts) : null), [rows, opts]);
  const over = useCallback(
    (only: ReadonlySet<string>) => (replay && opts ? ctokenFlowMarks(replay, opts, only) : null),
    [replay, opts],
  );
  const replayed = useMemo(
    () => (rows && opts && (dailySettled || rows.length === 0) ? ctokenFlowTimeline(rows, opts) : null),
    [rows, opts, dailySettled],
  );
  // The health view (ui-jobs 328, ruling 15): the Comptroller's collateral
  // factors and the entered markets at the day's last event, the card's read today.
  const healthEvents = useMemo(() => (rows ?? []).map((r) => ({ blockNumber: r.block, timestamp: r.ts })), [rows]);
  const marketsKey = want?.key ?? "";
  const reader = useMemo(
    () =>
      fixturePrices
        ? null
        : ctokenHealthReader(
            chainId === 1 ? "moonwell" : "moonwell-base",
            p.wallet,
            marketsKey ? marketsKey.split(",") : [],
          ),
    [chainId, p.wallet, marketsKey, fixturePrices],
  );
  // The collateral factor changes in the life on the markets the account
  // used (ui-jobs 328 step 8): markers, and a factor read at each change's
  // block so the line steps there.
  const marketSymbols = useMemo(() => {
    const out = new Map<string, { asset: string; symbol: string }>();
    for (const r of rows ?? []) {
      const mtoken = mtokenOf(r.market).toLowerCase();
      if (mtoken && !out.has(mtoken)) out.set(mtoken, { asset: r.market, symbol: r.symbol });
    }
    return out;
  }, [rows, mtokenOf]);
  const { changes, unavailable: changesUnavailable } = useCTokenFactorChanges(
    chainId === 1 ? "moonwell" : "moonwell-base",
    fixturePrices ? NO_MARKETS : marketSymbols,
    replayed,
  );
  const also = useMemo(() => factorChangePicks(changes, replayed), [changes, replayed]);
  const changed = changes.length > 0;
  const healthSource = useMemo(() => ctokenHealthSource(chainId, changed), [chainId, changed]);
  const chainNow = p.chain && !p.chain.chainStale ? p.chain : null;
  const todayRead = useMemo(() => (chainNow && now != null ? ctokenTodayRead(chainNow, now) : null), [chainNow, now]);
  const liveLevels = useMemo(
    () => (chainNow ? cardLevels(ctokenCardLines(chainNow), replayed?.todayPrices) : null),
    [chainNow, replayed],
  );
  const healthTimeline = useFlowsHealth(replayed, {
    reader,
    source: healthSource,
    events: healthEvents,
    liveHf: chainNow?.healthFactor ?? null,
    liveLevels,
    todayRead,
    also,
    chartsShown: p.chartsShown,
  });
  const timeline = useMemo(
    () => withChanges(healthTimeline, changes, changesUnavailable),
    [healthTimeline, changes, changesUnavailable],
  );
  const focusEvents = useMemo(() => (replay ? ctokenFocusEvents(replay) : []), [replay]);
  const states = useMemo(() => (replay ? ctokenEventStates(replay) : null), [replay]);
  const settled = p.chain != null || p.chainFailed === true;
  const facts = useMemo<MoonwellFlowsFacts | null>(() => {
    if (!replay || !rows) return null;
    const pricing = ctokenPricing(replay);
    const has = (k: string) => replay.replayed.filter((r) => r.legs.some((l) => l.bucket === k)).length;
    return {
      borrower: replay.borrower,
      priced: pricing.own,
      nearest: pricing.nearest,
      noFigure: pricing.none,
      liquidations: replay.replayed.filter((r) => r.ev.kind === "liquidation" && r.legs.length > 0).length,
      transfersIn: has(CT.received),
      transfersOut: has(CT.sent),
      sums: ctokenSums(replay.replayed),
      held: timeline && heldNow(timeline, p.chain != null && p.chainFailed !== true),
      estimated: (settled && timeline?.live.assets?.some((a) => a.estimated)) ?? false,
      between: dailyPrices ? "store" : "carried",
    };
  }, [replay, rows, timeline, settled, p.chain, p.chainFailed, dailyPrices]);
  const state: FlowsRead = p.pending
    ? "reading"
    : p.wholeEvents == null && fetched.read !== "done"
      ? fetched.read
      : now == null || (rows != null && rows.length > 0 && !dailySettled)
        ? "reading"
        : "done";
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, state);
  return { timeline, read: state, focus, facts, states, replay, over, noReader: fixturePrices != null };
}
