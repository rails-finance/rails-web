"use client";

// The Lifetime flows timeline for a Compound V2 account page: the account's
// whole history replayed by lib/shared/ctoken-flows.ts through
// lib/compound-v2/flows.ts. A page that holds the whole history as events
// hands them over; a windowed or folder-served page reads the flat history
// once (the read its CSV export makes), and a read short of the whole history
// is a failed read, since a replay of part of a history would state the wrong
// lifetime. The oracle price at each row's block comes from the row (a
// liquidation's legs), else from the prices the server stores for every event
// row (/api/compound-v2/prices-at), else from the archive
// (/api/chain/compound-v2/prices-at) for the pairs not stored yet: at most 400
// pairs a page. Between events each market is valued at the daily price
// store's price for the day (`cv2:<cToken>`), one read per page. It also
// gives the page the value that ties the panel to the timeline
// (components/shared/flow-focus-context.tsx) and each event's account for its
// card's ledgers.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";
import { fetchCompoundV2EventPrices } from "@/lib/api/fetch-compound-v2-event-prices";
import type { PriceDays } from "@/lib/compound-v2/flow-stretch";
import { dailyBlocksFromAnswer, fetchDailyAnswer } from "@/lib/api/fetch-daily-prices";
import { compoundV2DailyPrices, compoundV2SeriesKey } from "@/lib/compound-v2/at-block-prices";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import {
  ctokenEventStates,
  ctokenFlowMarks,
  ctokenFlowReplay,
  ctokenFlowTimeline,
  ctokenFocusEvents,
  ctokenPricing,
  CT,
  type CTokenEventStates,
  type CTokenFlowOptions,
  type CTokenFlowReplay,
  ctokenFlowWords,
  type CTokenLiveMarket,
} from "@/lib/shared/ctoken-flows";
import {
  compoundV2EthEraRows,
  compoundV2FlowRows,
  compoundV2PricePairs,
  compoundV2RowPrices,
  priceKey,
} from "@/lib/compound-v2/flows";
import type { CTokenVocab } from "@/lib/shared/ctoken-flows";
import { compoundV2PricedRows } from "@/lib/compound-v2/flow-stretch";
import { compoundV2DaysTimeline, compoundV2LifeOf, type CompoundV2Days } from "@/lib/compound-v2/flow-days";
import { fetchCompoundV2Totals, fetchCompoundV2Values } from "@/lib/api/fetch-compound-v2-daily";
import { compoundV2ValuesTimeline } from "@/lib/compound-v2/flow-values";
import {
  collateralNow,
  compoundV2TotalsData,
  compoundV2TotalsFacts,
  compoundV2TotalsLife,
  compoundV2LastPeaks,
  heldOf,
  compoundV2TotalsPeaks,
  type CompoundV2Totals,
} from "@/lib/compound-v2/flow-totals";
import { ctokenEndedInLiquidation, ctokenLife, type CTokenLife } from "@/lib/shared/ctoken-life";
import { ctokenSums, heldNow, type FlowSums, type HeldNow } from "@/lib/shared/flow-sums";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import type { SidePeakResult } from "@/lib/shared/flows-peak";
import type { FlowsTotalsData } from "@/components/shared/lifetime-flows-busy";
import { ctokenCardLines, ctokenHealthReader, ctokenHealthSource, ctokenTodayRead } from "@/lib/shared/ctoken-health";
import { useCTokenFactorChanges } from "@/hooks/useFactorChanges";
import { factorChangePicks } from "@/lib/shared/collateral-factor-changes";
import { withChanges } from "@/lib/shared/flows-changes";
import { cardLevels } from "@/lib/shared/flows-health";
import { notYet, type ReadWait } from "@/lib/shared/read-wait";
import { owes, stillOut, waitedRead, type ReadTerms, type WaitedRead } from "@/lib/shared/waited-read";
import { useFlowsHealth } from "@/hooks/useFlowsHealth";

const V2_HEALTH_SOURCE = ctokenHealthSource(1);
const V2_HEALTH_SOURCE_CHANGED = ctokenHealthSource(1, true);

export interface CompoundV2FlowsInput {
  /** The page's events, when they are the whole history; null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history. */
  fetchAll: () => Promise<{ events: BaseActivityEvent[]; missing: number }>;
  /** The account's days as the server counts them, and whether it is open
   *  (null while its position is not read): with them the scrubber is drawn at
   *  once and the history waits to be asked for, and the life is added up by
   *  the server (`told`). */
  days: CompoundV2Days | null;
  open: boolean | null;
  /** The overview states what the life added up to: a closed account's, or one
   *  that was liquidated. It is read once the page is up; else when asked. */
  tells: boolean;
  /** The page's live read, where it landed. */
  chain: CompoundV2ChainResponse | null;
  /** That read ended with no answer, or with one too old to state today. */
  chainFailed?: boolean;
  /** Today's oracle price by market, from the listing row. */
  todayPrices: Record<string, number> | undefined;
  /** Markets whose oracle price is a stored constant with no feed. */
  fixedPrices: Record<string, boolean> | undefined;
  /** The account, for the health view's factor reads. */
  wallet: string;
  /** The event an event page is about. */
  viewed?: string;
  /** The Lifetime flows panel's charts are open: the health view's reads wait
   *  for them (hooks/useFlowsHealth.ts). Undefined reads at once. */
  chartsShown?: boolean;
  /** A page fixture's prices, in place of every read this hook makes. */
  fixturePrices?: CompoundV2FixturePrices;
}

/** A page fixture's oracle prices in USD: at each row's block, keyed
 *  "block:market" as the price read keys them, and each market's by UTC day. */
export interface CompoundV2FixturePrices {
  atBlock: Record<string, number>;
  daily: Record<string, [day: number, usd: number][]>;
}

/** No market to ask the factor log about: under a page fixture. */
const NO_MARKETS: ReadonlyMap<string, { asset: string; symbol: string }> = new Map();

export interface CompoundV2FlowsFacts {
  borrower: boolean;
  /** Rows with a flow valued at their own block's price, and at the nearest
   *  priced row's. */
  priced: number;
  nearest: number;
  /** Why those took it: the page asks for no more than 400 prices, or the
   *  server stores none at their blocks. */
  nearestWhy: "stored" | "unread";
  /** Rows at another price or none whose block's price the page did not ask
   *  for: past COMPOUND_V2_PRICE_PAIRS. */
  notAsked?: number;
  /** Rows with a flow and no dollar figure: their price was not read, nor one
   *  near it. */
  noFigure?: number;
  /** Rows before the oracle's USD switch. */
  ethEra: number;
  liquidations: number;
  transfersIn: number;
  transfersOut: number;
  seizedAsLiquidator: number;
  sums: FlowSums;
  /** What each side is worth now, by the bars. */
  held: HeldNow | null;
  /** A balance today is the last event's, grown at the market's rate. */
  estimated: boolean;
  /** Whether the live read ended without some of the balances held, or without any. */
  unread: "some" | "all" | null;
  /** Symbols of markets on a fixed oracle price. */
  fixed: string[];
  /** "store": days between events at the daily store's price; "carried":
   *  each market keeps its latest priced row's. */
  between: "store" | "carried";
}

const DAY_S = 86_400;
const VOCAB: CTokenVocab = {
  brand: "Compound",
  receipt: "cToken",
  marketName: (m) => COMPOUND_V2_MARKET_BY_KEY[m]?.cSymbol ?? m,
};

/** What the overview and the Explanation read of the life: worked out from the
 *  history in hand, or added up by the server where the page opened on its
 *  days. */
export interface CompoundV2Told {
  read: FlowsRead;
  life: CTokenLife | null;
  endedInLiquidation: boolean;
  facts: CompoundV2FlowsFacts | null;
  /** Null where the scrubber adds them up. */
  totals: FlowsTotalsData | null;
  /** A closed account's best day per side; undefined: from the timeline. */
  peaks?: Record<FlowSide, SidePeakResult> | null;
  /** They and the card's are since the account was last opened. */
  lastPeaks?: boolean;
  /** The server's answer. */
  served: CompoundV2Totals | null;
  asked: boolean;
  ask: () => void;
  /** Why it is "failed", where its answer is still to come. */
  wait?: ReadWait;
  /** The page is not shown until it is read: the server's sum, or a history the
   *  page reads unasked. False where the history is read in the sum's place. */
  waited: boolean;
}

/** One of the server's sums over the life, read when asked and again only after
 *  a failure, or a `wait` it says (lib/shared/waited-read.ts); "none" from a backend that has no such read, where `instead` runs. */
export function useServerRead<T>(
  wallet: string,
  load: (wallet: string, terms: ReadTerms) => Promise<T | null>,
  instead: () => void,
) {
  const [read, setRead] = useState<{
    state: "idle" | "reading" | "failed" | "done" | "none";
    got: T | null;
    wait?: ReadWait;
  }>({
    state: "idle",
    got: null,
  });
  const [asks, setAsks] = useState(0);
  const at = useRef(read);
  at.current = read;
  const out = useRef<WaitedRead<unknown> | null>(null);
  const ask = useCallback(() => {
    const { state, wait } = at.current;
    if (stillOut(wait)) return out.current?.press();
    if (!owes(wait)) setAsks((n) => (n === 0 || state === "failed" ? n + 1 : n));
  }, []);
  useEffect(() => {
    if (asks === 0) return;
    const stop = new AbortController();
    setRead({ state: "reading", got: null });
    const one = waitedRead(
      (terms) => load(wallet, terms),
      (wait) =>
        setRead(
          wait ? { state: "failed", got: null, ...(notYet(wait) ? { wait } : {}) } : { state: "reading", got: null },
        ),
      stop.signal,
    );
    out.current = one;
    one.done
      .then((got) => {
        if (stop.signal.aborted) return;
        setRead(got ? { state: "done", got } : { state: "none", got: null });
        if (!got) instead();
      })
      .catch((err) => {
        if (!stop.signal.aborted) console.warn("Lifetime flows not read:", err);
      });
    return () => stop.abort();
  }, [asks, wallet, load, instead]);
  return useMemo(() => ({ ...read, asked: asks > 0, ask }), [read, asks, ask]);
}

export function useCompoundV2Flows(p: CompoundV2FlowsInput): {
  timeline: FlowTimeline | null;
  /** The scrubber's days while `timeline` is not in hand. */
  days: FlowTimeline | null;
  read: FlowsRead;
  /** Why it is "failed", where its answer is still to come. */
  wait?: ReadWait;
  /** Starts the charts' read: the life by day on a page that opened on its
   *  days, else the history. */
  ask: () => void;
  /** Starts the history's read. */
  askHistory: () => void;
  focus: FlowFocusValue;
  told: CompoundV2Told;
  /** What a stretch of the life is replayed with (hooks/useCompoundV2Stretches.ts):
   *  the page's options, whether the daily prices in them have landed, and the
   *  ask for those. */
  basis: { opts: CTokenFlowOptions | null; settled: boolean; borrower: boolean; askDaily: (days?: PriceDays) => void };
  states: CTokenEventStates | null;
  /** Each (block, market) price read, keyed "block:market", in USD. */
  prices: ReadonlyMap<string, number> | null;
  /** The replay behind the timeline: the overview's lives. */
  replay: CTokenFlowReplay | null;
  /** The flow history over these events alone, for the strip's marks;
   *  undefined without the history. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null | undefined;
  /** The health view makes no read: a page fixture stands in. */
  noReader: boolean;
} {
  const [fetched, setFetched] = useState<{ events: BaseActivityEvent[] | null; read: FlowsRead }>({
    events: null,
    read: "reading",
  });
  const needRead = p.wholeEvents == null;
  const { fetchAll, fixturePrices } = p;
  const [asks, setAsks] = useState(0);
  const failed = useRef(false);
  failed.current = fetched.read === "failed";
  // A page without its days reads the history unasked. Asking again reads again
  // only where the read failed.
  const unasked = p.days == null;
  const ask = useCallback(() => setAsks((n) => ((n === 0 && !unasked) || failed.current ? n + 1 : n)), [unasked]);
  const { tells, wallet } = p;
  const totals = useServerRead(wallet, fetchCompoundV2Totals, ask);
  const values = useServerRead(wallet, fetchCompoundV2Values, ask);
  const summed = p.days != null && totals.state !== "none";
  const byDay = p.days != null && values.state !== "none";
  const { ask: askSum } = totals;
  useEffect(() => {
    if (summed && tells) askSum();
  }, [summed, tells, askSum]);
  const asked = asks > 0 || unasked;
  useEffect(() => {
    if (!needRead || !asked) return;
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
  }, [needRead, fetchAll, asked, asks]);

  const source = p.wholeEvents ?? fetched.events;
  const rowPrices = useMemo(() => (source ? compoundV2RowPrices(source) : null), [source]);
  const pairs = useMemo(
    () => (source && rowPrices ? compoundV2PricePairs(source, rowPrices) : []),
    [source, rowPrices],
  );
  const pairsKey = pairs.join(",");
  const { viewed } = p;
  const [read, setRead] = useState<{
    key: string;
    map: ReadonlyMap<string, number>;
    none?: ReadonlySet<string>;
  } | null>(null);
  useEffect(() => {
    if (source == null) return;
    if (fixturePrices) {
      setRead({ key: pairsKey, map: new Map(Object.entries(fixturePrices.atBlock)) });
      return;
    }
    if (pairs.length === 0) {
      setRead({ key: pairsKey, map: new Map() });
      return;
    }
    const ac = new AbortController();
    const tx = viewed && source.find((e) => e.id === viewed)?.txHash;
    const own = tx
      ? compoundV2FlowRows(
          source.filter((e) => e.txHash === tx),
          null,
        ).map((r) => priceKey(r.block, r.market))
      : [];
    fetchCompoundV2EventPrices(pairs, new Set(own), ac.signal)
      .then(({ prices, none }) => setRead({ key: pairsKey, map: prices, none }))
      .catch((err) => {
        // A failed read leaves every row on the rows' own prices and one near
        // them; the Explanation counts them.
        if ((err as { name?: string })?.name !== "AbortError")
          setRead({ key: pairsKey, map: new Map(), none: new Set() });
      });
    return () => ac.abort();
    // `pairsKey` stands for the pairs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairsKey, source == null]);
  const prices = useMemo(() => {
    if (!rowPrices || read?.key !== pairsKey) return null;
    return new Map([...rowPrices, ...read.map]);
  }, [rowPrices, read, pairsKey]);
  const rows = useMemo(() => {
    if (!source || !prices) return null;
    const made = compoundV2FlowRows(source, prices);
    // Each row the read had no price for says why.
    return read?.none ? compoundV2PricedRows(made, new Set(pairs), { prices, none: read.none }, true) : made;
  }, [source, prices, read, pairs]);

  // The daily store, one read per page: each market's series from its first
  // row's day, and USDC's for the oracle's ETH years. A failed or empty read
  // carries each market's latest priced row.
  // A page that opened on its days knows both before any row, and a card's
  // figures ask by them.
  // One stretch asks for the days round it; a second, or a chart, for the life's.
  const [dailyAsked, setDailyAsked] = useState<PriceDays | "life" | null>(null);
  const askDaily = useCallback(
    (days?: PriceDays) =>
      setDailyAsked((was) =>
        days && (was == null || (was !== "life" && was.from === days.from && was.to === days.to))
          ? (was ?? days)
          : "life",
      ),
    [],
  );
  const life = p.days ? compoundV2LifeOf(p.days) : null;
  const early = dailyAsked ? life : null;
  const want = useMemo(() => {
    // Either way in the order the account entered them, so it is one request.
    const used = rows ? rows.map((r) => r.market) : (early?.markets.map((m) => m.market) ?? []);
    if (used.length === 0) return null;
    const markets = [...new Set(used)].filter((m) => COMPOUND_V2_MARKET_BY_KEY[m]);
    const from = rows ? Math.floor(rows[0].ts / DAY_S) : early!.from;
    const round = !rows && dailyAsked !== "life" ? dailyAsked : null;
    return { markets, from, round, key: markets.join(",") };
  }, [rows, early, dailyAsked]);
  const [daily, setDaily] = useState<{
    key: string;
    prices: Record<string, [number, number][]> | null;
    /** Over the whole life, or the days round a stretch. */
    whole: boolean;
    /** The block each day's price was read at, by market and day (ui-jobs 743). */
    blocks?: Record<string, Record<number, number>>;
  } | null>(null);
  useEffect(() => {
    if (!want) return;
    if (fixturePrices) {
      setDaily({ key: want.key, prices: fixturePrices.daily, whole: true });
      return;
    }
    const ac = new AbortController();
    const { round, from } = want;
    const whole = round == null;
    const keys = [...new Set([...want.markets, "usdc"])].map((m) =>
      compoundV2SeriesKey(COMPOUND_V2_MARKET_BY_KEY[m].ctoken),
    );
    const days = round ? { from: Math.max(from, round.from), to: round.to } : { from };
    fetchDailyAnswer(1, keys, { ...days, signal: ac.signal })
      .then((body) => {
        const prices = body ? compoundV2DailyPrices(body, want.markets) : {};
        // Each day's block, whatever its unit (an ETH-year day's too).
        const byKey = body ? dailyBlocksFromAnswer(body, () => true) : {};
        const blocks: Record<string, Record<number, number>> = {};
        for (const m of want.markets) {
          const b = byKey[compoundV2SeriesKey(COMPOUND_V2_MARKET_BY_KEY[m].ctoken)];
          if (b) blocks[m] = b;
        }
        setDaily({ key: want.key, prices: Object.keys(prices).length > 0 ? prices : null, blocks, whole });
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setDaily({ key: want.key, prices: null, whole });
      });
    return () => ac.abort();
    // `want.key` stands for the markets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want?.key, want?.from, want?.round]);
  const dailyInHand = want != null && daily?.key === want.key;
  // The charts and the history's replay need the whole life's.
  const dailySettled = dailyInHand && daily.whole;
  const dailyPrices = dailyInHand ? (daily.prices ?? undefined) : undefined;
  const dailyBlocks = dailyInHand ? daily.blocks : undefined;

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const live = useMemo<Record<string, CTokenLiveMarket> | null>(() => {
    if (!p.chain || p.chain.chainStale) return null;
    const out: Record<string, CTokenLiveMarket> = {};
    for (const m of p.chain.markets)
      out[m.market] = {
        symbol: m.symbol,
        supply: m.supplyUnderlying,
        debt: m.borrowUnderlying,
        exchangeRate: m.exchangeRate != null && m.exchangeRate > 0 ? m.exchangeRate : null,
        price: m.priceUsd != null && m.priceUsd > 0 ? m.priceUsd : null,
        block: p.chain.blockNumber,
        supplyApr: m.supplyApr,
        borrowApr: m.borrowApr,
      };
    return out;
  }, [p.chain]);
  const missed =
    p.open === false
      ? null
      : p.chainFailed
        ? "all"
        : Object.values(live ?? {}).some((m) => m.supply === null || m.debt === null)
          ? "some"
          : null;
  const opts = useMemo<CTokenFlowOptions | null>(
    () =>
      now != null
        ? {
            vocab: VOCAB,
            now,
            live,
            ...(p.chainFailed ? { liveFailed: true } : {}),
            todayPrices: p.todayPrices,
            ...(dailyPrices ? { dailyPrices } : {}),
            ...(dailyBlocks ? { dailyBlocks } : {}),
          }
        : null,
    [now, live, p.chainFailed, p.todayPrices, dailyPrices, dailyBlocks],
  );
  const replay = useMemo(() => (rows && opts && rows.length > 0 ? ctokenFlowReplay(rows, opts) : null), [rows, opts]);
  const over = useCallback(
    (only: ReadonlySet<string>) => (replay && opts ? ctokenFlowMarks(replay, opts, only) : undefined),
    [replay, opts],
  );
  const valued = byDay ? values.got : null;
  const replayed = useMemo(() => {
    if (!opts || !(dailySettled || rows?.length === 0)) return null;
    if (valued && p.days) return compoundV2ValuesTimeline(valued, p.days, opts);
    return rows && !byDay ? ctokenFlowTimeline(rows, opts) : null;
  }, [rows, opts, dailySettled, valued, byDay, p.days]);
  // Where the chart is drawn, what it leaves out is what the words say.
  const unread = replayed && !replayed.live.assets?.some((a) => a.unread) ? null : missed;
  // The health view (ui-jobs 328, ruling 15): the Comptroller's collateral
  // factors and the entered markets at the day's last event, the card's read today.
  const healthEvents = useMemo(
    () =>
      valued
        ? valued.days.map(([, , blockNumber, timestamp]) => ({ blockNumber, timestamp }))
        : (rows ?? []).map((r) => ({ blockNumber: r.block, timestamp: r.ts })),
    [valued, rows],
  );
  const marketsKey = want?.key ?? "";
  const reader = useMemo(
    () => (fixturePrices ? null : ctokenHealthReader("compound-v2", p.wallet, marketsKey ? marketsKey.split(",") : [])),
    [p.wallet, marketsKey, fixturePrices],
  );
  // A read that left out a figure the health needs counts as none.
  const chainNow =
    p.chain && !p.chain.chainStale && p.chain.collateralCapacityUsd != null && p.chain.debtValueUsd != null
      ? p.chain
      : null;
  const todayRead = useMemo(() => (chainNow && now != null ? ctokenTodayRead(chainNow, now) : null), [chainNow, now]);
  const liveLevels = useMemo(
    () => (chainNow ? cardLevels(ctokenCardLines(chainNow), replayed?.todayPrices) : null),
    [chainNow, replayed],
  );
  // The collateral factor changes in the life on the markets the account
  // used (ui-jobs 328 step 8): markers, and a factor read at each change's
  // block so the line steps there.
  const counted = p.days;
  const daysAlone = useMemo(
    () =>
      counted && p.open != null && now != null
        ? compoundV2DaysTimeline(counted, {
            open: p.open,
            now,
            words: ctokenFlowWords(
              VOCAB,
              counted.markets.some((m) => m.lastDebtBlock != null),
            ),
          })
        : null,
    [counted, p.open, now],
  );
  const marketSymbols = useMemo(() => {
    const out = new Map<string, { asset: string; symbol: string }>();
    if (!rows)
      for (const { market } of counted?.markets ?? []) {
        const m = COMPOUND_V2_MARKET_BY_KEY[market];
        if (m) out.set(m.ctoken.toLowerCase(), { asset: market, symbol: m.symbol });
      }
    for (const r of rows ?? []) {
      const ctoken = COMPOUND_V2_MARKET_BY_KEY[r.market]?.ctoken;
      if (ctoken && !out.has(ctoken.toLowerCase()))
        out.set(ctoken.toLowerCase(), { asset: r.market, symbol: r.symbol });
    }
    return out;
  }, [rows, counted]);
  const { changes, unavailable: changesUnavailable } = useCTokenFactorChanges(
    "compound-v2",
    fixturePrices ? NO_MARKETS : marketSymbols,
    replayed ?? daysAlone,
  );
  const also = useMemo(() => factorChangePicks(changes, replayed), [changes, replayed]);
  const healthTimeline = useFlowsHealth(replayed, {
    reader,
    source: changes.length > 0 ? V2_HEALTH_SOURCE_CHANGED : V2_HEALTH_SOURCE,
    events: healthEvents,
    liveHf: chainNow?.healthReplica ?? null,
    liveLevels,
    todayRead,
    also,
    chartsShown: p.chartsShown,
  });
  const timeline = useMemo(
    () => withChanges(healthTimeline, changes, changesUnavailable),
    [healthTimeline, changes, changesUnavailable],
  );
  const days = useMemo(
    () => (timeline ? null : withChanges(daysAlone, changes, changesUnavailable)),
    [timeline, daysAlone, changes, changesUnavailable],
  );
  const focusEvents = useMemo(() => (replay ? ctokenFocusEvents(replay) : []), [replay]);
  const states = useMemo(() => (replay ? ctokenEventStates(replay) : null), [replay]);
  // A failed read leaves them unread (`missed`).
  const estimated = live != null && (replayed?.live.assets?.some((a) => a.estimated) ?? false);
  const held = useMemo(
    () =>
      replayed
        ? heldNow(replayed, live != null && !p.chainFailed)
        : p.open === false
          ? { collateral: 0, debt: 0 }
          : live && heldOf(live),
    [replayed, p.open, live, p.chainFailed],
  );
  const facts = useMemo<CompoundV2FlowsFacts | null>(() => {
    if (!replay || !rows) return null;
    const pricing = ctokenPricing(replay);
    const has = (k: string) => replay.replayed.filter((r) => r.legs.some((l) => l.bucket === k)).length;
    const fixed = new Set<string>();
    for (const r of replay.replayed) if (p.fixedPrices?.[r.ev.market]) fixed.add(r.ev.symbol);
    return {
      borrower: replay.borrower,
      priced: pricing.own,
      nearest: pricing.nearest,
      nearestWhy: rows.some((r) => r.noPrice === "unread") ? "unread" : "stored",
      notAsked: pricing.notAsked,
      noFigure: pricing.none,
      ethEra: compoundV2EthEraRows(rows),
      liquidations: replay.replayed.filter((r) => r.ev.kind === "liquidation").length,
      transfersIn: has(CT.received),
      transfersOut: has(CT.sent),
      seizedAsLiquidator: has(CT.seizedIn),
      sums: ctokenSums(replay.replayed),
      held,
      estimated,
      unread,
      fixed: [...fixed],
      between: dailyPrices ? "store" : "carried",
    };
  }, [replay, rows, estimated, held, unread, p.fixedPrices, dailyPrices]);
  const history: FlowsRead =
    p.wholeEvents == null && fetched.read !== "done"
      ? fetched.read
      : now == null || (source != null && prices == null) || (rows != null && rows.length > 0 && !dailySettled)
        ? "reading"
        : "done";
  const state: FlowsRead = !byDay
    ? history
    : values.state === "failed"
      ? "failed"
      : valued && now != null && dailySettled
        ? "done"
        : "reading";
  const told = useMemo<CompoundV2Told>(() => {
    if (!summed || !counted) {
      const flows = { read: history, replay };
      return {
        read: history,
        life: ctokenLife(flows),
        endedInLiquidation: ctokenEndedInLiquidation(flows),
        facts,
        totals: null,
        served: null,
        asked,
        ask,
        waited: unasked || p.wholeEvents != null,
      };
    }
    const { got } = totals;
    const borrower = counted.markets.some((m) => m.lastDebtBlock != null);
    return {
      read: totals.state === "failed" ? "failed" : got && now != null ? "done" : "reading",
      life: got && compoundV2TotalsLife(got),
      endedInLiquidation: counted.endedInLiquidation,
      facts: got && compoundV2TotalsFacts(got, { borrower, estimated, held, unread, fixed: p.fixedPrices }),
      totals:
        got &&
        compoundV2TotalsData(got, {
          borrower,
          txs: counted.days[counted.days.length - 1]?.[3] ?? 0,
          now:
            p.open === false
              ? { usd: 0, unpriced: [] }
              : collateralNow(live, (k) => COMPOUND_V2_MARKET_BY_KEY[k]?.symbol ?? k),
          words: ctokenFlowWords(VOCAB, borrower),
        }),
      peaks: got && compoundV2TotalsPeaks(got),
      lastPeaks: got != null && compoundV2LastPeaks(got) != null,
      served: got,
      asked: totals.asked,
      ask: totals.ask,
      wait: totals.wait,
      waited: true,
    };
  }, [
    unasked,
    p.wholeEvents,
    summed,
    counted,
    history,
    replay,
    facts,
    asked,
    ask,
    totals,
    now,
    live,
    unread,
    held,
    p.open,
    p.fixedPrices,
  ]);
  const basis = useMemo(
    () => ({
      opts,
      settled: dailyInHand,
      borrower: life?.markets.some((m) => m.lastDebtBlock != null) ?? false,
      askDaily,
    }),
    [opts, dailyInHand, life, askDaily],
  );
  const { ask: askValues } = values;
  const askCharts = useCallback(() => {
    if (!byDay) return ask();
    askDaily();
    askValues();
  }, [byDay, ask, askDaily, askValues]);
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, state, days);
  return {
    timeline,
    days,
    read: state,
    wait: byDay ? values.wait : undefined,
    ask: askCharts,
    askHistory: ask,
    focus,
    told,
    basis,
    states,
    prices,
    replay,
    over,
    noReader: fixturePrices != null,
  };
}
