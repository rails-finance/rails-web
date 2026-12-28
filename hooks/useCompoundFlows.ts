"use client";

// The Lifetime flows timeline for a Compound V3 position page (Ethereum's
// (market, wallet) page and each market of the Base wallet page): the
// position's whole history replayed by lib/compound/flows.ts. A page that
// holds the whole history as events hands them over; a windowed or
// folder-served page reads the flat history once (the read its CSV export
// makes), and a read short of the whole history is a failed read, since a
// replay of part of a history would state the wrong lifetime. A page whose
// history is not whole makes no read, and the read is `withheld` (rails-ops
// TO-DO-ui-jobs.md item 415). Comet's oracle
// prices at each row's block, up to COMPOUND_PRICE_READS blocks, come from the
// prices the server stores for every event block (/api/compound/prices-at),
// and from the archive for the blocks not stored yet
// (lib/api/fetch-compound-event-prices.ts). Between events each asset is valued at the
// daily price store's price for the day (`cv3:<comet>:<asset>`), one read per
// page. It also gives the page the value that ties the panel to the timeline
// (components/shared/flow-focus-context.tsx).

import { useCallback, useEffect, useMemo, useState } from "react";
import { heldNow, type HeldNow } from "@/lib/shared/flow-sums";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { isCompoundEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { CometMarket } from "@/lib/compound/asset-catalog";
import {
  COMPOUND_PRICE_READS,
  collAsset,
  compoundAssets,
  compoundFlowEvents,
  compoundFlowFacts,
  compoundFlowMarks,
  compoundFlowReplay,
  compoundFlowTimeline,
  compoundFocusEvents,
  compoundPriceBlocks,
  replayedIndex,
  type CompoundFlowFacts,
  type CompoundFlowReplay,
  type CompoundLive,
} from "@/lib/compound/flows";
import type { CometFactor } from "@/lib/compound/at-block-prices";
import {
  COMPOUND_CHAIN_ID,
  COMPOUND_STORED,
  cometAsksFor,
  fetchCometEventPrices,
  loadPricesAt,
} from "@/lib/api/fetch-compound-event-prices";
import { dailyBlocksFromAnswer, dailyPricesFromAnswer, fetchDailyAnswer } from "@/lib/api/fetch-daily-prices";
import type { CompoundDeploymentKey } from "@/lib/compound/deployments";
import type { CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { cometCardLines, cometHealthReader, cometHealthSource, cometTodayRead } from "@/lib/compound/flows-health";
import { cardLevels } from "@/lib/shared/flows-health";
import { useFlowsHealth, type HealthReader } from "@/hooks/useFlowsHealth";
import { useCometFactorChanges } from "@/hooks/useFactorChanges";
import { decimalsWere } from "@/lib/shared/decimals-unread";
import { factorChangePicks } from "@/lib/shared/collateral-factor-changes";
import { withChanges } from "@/lib/shared/flows-changes";

const DAY_S = 86_400;

export interface CompoundFlowsInput {
  /** The page's events in this market, when they are the whole history;
   *  null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history; null where the page withholds the read
   *  because its history is not whole (the panel then draws nothing: rails-ops
   *  TO-DO-ui-jobs.md item 415). */
  fetchAll: (() => Promise<{ events: BaseActivityEvent[]; missing: number }>) | null;
  deployment: CompoundDeploymentKey;
  market: CometMarket;
  open: boolean;
  /** The page's live read of the position, where it has one. */
  live: CompoundLive | null;
  /** The live read failed: today's balances rest on the last events'. */
  chainFailed?: boolean;
  /** The card's Comet read, for the health view's today. */
  chain?: CompoundMarketChainResponse | null;
  /** The Lifetime flows panel's charts are open: the health view's reads wait
   *  for them (hooks/useFlowsHealth.ts). Undefined reads at once. */
  chartsShown?: boolean;
  /** The event an event page is about: its block alone is asked of the archive
   *  where the stored prices were not read. */
  viewed?: string;
  /** `chartsShown` is the older panel's state (lib/shared/health-read-gate.ts). */
  chartsByPanel?: boolean;
  /** A page fixture's prices, in place of every read this hook makes. */
  fixturePrices?: CompoundFixturePrices;
}

/** A page fixture's oracle prices: at each row's block, and each token's by
 *  UTC day, keyed by token address in lower case. */
export interface CompoundFixturePrices {
  atBlock: [block: number, prices: Record<string, number>][];
  daily: Record<string, [day: number, usd: number][]>;
}

const NO_COLLATERAL: ReadonlyMap<string, { asset: string; symbol: string }> = new Map();

export function useCompoundFlows(p: CompoundFlowsInput): {
  timeline: FlowTimeline | null;
  read: FlowsRead;
  /** What a failed read did not get, where it is not the history. */
  unread?: string;
  focus: FlowFocusValue;
  facts: (CompoundFlowFacts & { liveFailed: boolean; held: HeldNow | null }) | null;
  /** The blocks whose prices the page asks for, in words. */
  asksFor: string;
  replay: CompoundFlowReplay | null;
  /** The flow history over these events alone, for the strip's marks. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null;
  /** The health view makes no read: the rows hold no collateral, or a page
   *  fixture stands in. */
  noReader: boolean;
} {
  const [fetched, setFetched] = useState<{ events: BaseActivityEvent[] | null; read: FlowsRead }>({
    events: null,
    read: "reading",
  });
  const needRead = p.wholeEvents == null;
  const { fetchAll, market } = p;
  useEffect(() => {
    if (!needRead) return;
    if (!fetchAll) {
      setFetched({ events: null, read: "withheld" });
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

  const source = useMemo(
    () =>
      (p.wholeEvents ?? fetched.events)?.filter((e) => !isCompoundEvent(e) || e.context.data.market === market.key) ??
      null,
    [p.wholeEvents, fetched.events, market.key],
  );
  const bare = useMemo(
    () => (source ? compoundFlowEvents(source, market.baseToken, market.baseDecimals) : []),
    [source, market.baseToken, market.baseDecimals],
  );
  // Collateral amounts with no scale draw no chart; the base's figures stand.
  const unscaled = useMemo(
    () => [...new Map(bare.flatMap((e) => (e.unread ? [[e.unread.address, e.unread] as const] : []))).values()],
    [bare],
  );
  const { fixturePrices, viewed } = p;
  const viewedBlock = useMemo(
    () => (viewed ? (bare.find((e) => e.id === viewed)?.block ?? null) : null),
    [bare, viewed],
  );
  const blocks = useMemo(() => compoundPriceBlocks(bare, COMPOUND_PRICE_READS, viewedBlock), [bare, viewedBlock]);
  const assets = useMemo(() => compoundAssets(bare, market.baseToken), [bare, market.baseToken]);
  const blocksKey = `${p.deployment}:${market.key}:${assets.join(",")}:${blocks.join(",")}`;
  const [prices, setPrices] = useState<{
    key: string;
    map: Map<number, Record<string, number>>;
    factors: Map<number, Record<string, CometFactor>>;
    /** The blocks asked for; unset where a fixture answers. */
    asked?: ReadonlySet<number>;
  } | null>(null);
  useEffect(() => {
    if (source == null) return;
    if (fixturePrices) {
      setPrices({ key: blocksKey, map: new Map(fixturePrices.atBlock), factors: new Map() });
      return;
    }
    let live = true;
    void fetchCometEventPrices({
      deployment: p.deployment,
      market,
      blocks,
      assets,
      viewed: viewedBlock,
      stopped: () => !live,
    }).then((got) => {
      const asked = new Set(blocks.filter((b) => !got.notAsked.has(b)));
      if (live) setPrices({ key: blocksKey, map: got.prices, factors: got.factors, asked });
    });
    return () => {
      live = false;
    };
    // `blocksKey` stands for the deployment, the market, the assets and the blocks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocksKey, source == null, viewedBlock]);
  // The viewed event's block once more, on a press: one archive read.
  const [asking, setAsking] = useState(false);
  const askViewed = useCallback(() => {
    if (viewedBlock == null) return;
    setAsking(true);
    void loadPricesAt(p.deployment, market.key, viewedBlock, assets).then((got) => {
      setAsking(false);
      if (!got) return;
      setPrices((was) =>
        was?.key === blocksKey
          ? {
              ...was,
              map: new Map(was.map).set(viewedBlock, got.prices),
              factors: new Map(was.factors).set(viewedBlock, got.factors),
            }
          : was,
      );
    });
  }, [viewedBlock, p.deployment, market.key, assets, blocksKey]);
  const priced = prices?.key === blocksKey ? prices.map : null;
  const factors = prices?.key === blocksKey ? prices.factors : null;
  const askedFor = prices?.key === blocksKey ? prices.asked : undefined;
  const rows = useMemo(
    () =>
      source && priced
        ? compoundFlowEvents(source, market.baseToken, market.baseDecimals, priced, factors, askedFor)
        : null,
    [source, priced, factors, askedFor, market.baseToken, market.baseDecimals],
  );

  // The daily store, one read per page: each asset's series (the base's
  // too) from the first row's day. A failed or empty read carries each
  // asset's latest priced event.
  const want = useMemo(() => {
    if (!rows || rows.length === 0) return null;
    return { from: Math.floor(rows[0].ts / DAY_S), key: `${p.deployment}:${market.comet}:${assets.join(",")}` };
  }, [rows, p.deployment, market.comet, assets]);
  const [daily, setDaily] = useState<{
    key: string;
    prices: Record<string, [number, number][]> | null;
    /** The block each day's price was read at, by token and day (ui-jobs 743). */
    blocks?: Record<string, Record<number, number>>;
  } | null>(null);
  useEffect(() => {
    if (!want) return;
    if (fixturePrices) {
      setDaily({ key: want.key, prices: fixturePrices.daily });
      return;
    }
    if (!COMPOUND_STORED[p.deployment]) {
      setDaily({ key: want.key, prices: null });
      return;
    }
    const ac = new AbortController();
    const comet = market.comet.toLowerCase();
    fetchDailyAnswer(
      COMPOUND_CHAIN_ID[p.deployment],
      assets.map((t) => `cv3:${comet}:${t}`),
      { from: want.from, signal: ac.signal },
    )
      .then((body) => {
        const byKey = body ? dailyPricesFromAnswer(body) : null;
        const blocksByKey = body ? dailyBlocksFromAnswer(body) : {};
        const prices: Record<string, [number, number][]> = {};
        const blocks: Record<string, Record<number, number>> = {};
        for (const t of assets) {
          const obs = byKey?.[`cv3:${comet}:${t}`];
          if (obs) prices[t] = obs;
          const b = blocksByKey[`cv3:${comet}:${t}`];
          if (b) blocks[t] = b;
        }
        setDaily({ key: want.key, prices: Object.keys(prices).length > 0 ? prices : null, blocks });
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setDaily({ key: want.key, prices: null });
      });
    return () => ac.abort();
    // `want.key` stands for the deployment, the Comet and the assets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want?.key, want?.from]);
  const dailySettled = want != null && daily?.key === want.key;
  const dailyPrices = dailySettled ? (daily?.prices ?? undefined) : undefined;
  const dailyBlocks = dailySettled ? daily?.blocks : undefined;

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const opts = useMemo(
    () =>
      now != null
        ? {
            baseToken: market.baseToken,
            baseSymbol: market.baseSymbol,
            baseDecimals: market.baseDecimals,
            comet: market.label,
            quoteUnit: market.quoteUnit,
            now,
            live: p.open ? p.live : null,
            ...(dailyPrices ? { dailyPrices } : {}),
            ...(dailyBlocks ? { dailyBlocks } : {}),
          }
        : null,
    [
      now,
      market.baseToken,
      market.baseSymbol,
      market.baseDecimals,
      market.label,
      market.quoteUnit,
      p.open,
      p.live,
      dailyPrices,
      dailyBlocks,
    ],
  );
  const replay = useMemo(() => (rows && opts && rows.length > 0 ? compoundFlowReplay(rows, opts) : null), [rows, opts]);
  const over = useCallback(
    (only: ReadonlySet<string>) => (replay && opts ? compoundFlowMarks(replay, opts, only) : null),
    [replay, opts],
  );
  const replayed = useMemo(
    () =>
      rows && opts && unscaled.length === 0 && (dailySettled || rows.length === 0)
        ? compoundFlowTimeline(rows, opts)
        : null,
    [rows, opts, unscaled, dailySettled],
  );
  // The health view (ui-jobs 328, ruling 15): each collateral's liquidate
  // factor at the day's last event, the card's read today.
  const healthEvents = useMemo(() => (rows ?? []).map((r) => ({ blockNumber: r.block, timestamp: r.ts })), [rows]);
  const collTokens = useMemo(
    () => assets.filter((t) => t !== market.baseToken.toLowerCase()),
    [assets, market.baseToken],
  );
  const reader = useMemo<HealthReader | null>(() => {
    if (collTokens.length === 0 || fixturePrices) return null;
    return cometHealthReader(p.deployment, market.key, collTokens);
  }, [collTokens, p.deployment, market.key, fixturePrices]);
  // The liquidate factor changes the Comet's upgrades carried in the life, on
  // the collaterals the account used (ui-jobs 328 step 8): markers, and a
  // factor read at each upgrade's block so the line steps there.
  const collSymbols = useMemo(() => {
    const out = new Map<string, { asset: string; symbol: string }>();
    for (const e of bare)
      if (!e.isBase && !e.token.startsWith("symbol:") && !out.has(e.token))
        out.set(e.token, { asset: collAsset(e.token), symbol: e.symbol });
    return out;
  }, [bare]);
  const { changes, unavailable: changesUnavailable } = useCometFactorChanges(
    p.deployment,
    market.key,
    fixturePrices ? NO_COLLATERAL : collSymbols,
    replayed,
  );
  const also = useMemo(() => factorChangePicks(changes, replayed), [changes, replayed]);
  const changed = changes.length > 0;
  const healthSource = useMemo(
    () => cometHealthSource(COMPOUND_CHAIN_ID[p.deployment], changed),
    [p.deployment, changed],
  );
  const chainNow = p.open && p.chain && !p.chain.chainStale ? p.chain : null;
  const todayRead = useMemo(() => (chainNow && now != null ? cometTodayRead(chainNow, now) : null), [chainNow, now]);
  const liveLevels = useMemo(
    () => (chainNow ? cardLevels(cometCardLines(chainNow), replayed?.todayPrices) : null),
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
    chartsByPanel: p.chartsByPanel,
  });
  const timeline = useMemo(
    () => withChanges(healthTimeline, changes, changesUnavailable),
    [healthTimeline, changes, changesUnavailable],
  );
  const focusEvents = useMemo(
    () => (replay && unscaled.length === 0 ? compoundFocusEvents(replay) : []),
    [replay, unscaled],
  );
  const facts = useMemo(
    () =>
      replay
        ? {
            ...compoundFlowFacts(replay, dailyPrices ? "store" : "carried"),
            liveFailed: p.live == null && p.chainFailed === true,
            held: timeline && heldNow(timeline, p.live != null),
          }
        : null,
    [replay, dailyPrices, p.live, p.chainFailed, timeline],
  );
  const read: FlowsRead =
    p.wholeEvents == null && fetched.read !== "done"
      ? fetched.read
      : unscaled.length > 0 && rows != null
        ? "failed"
        : now == null || (source != null && priced == null) || (rows != null && rows.length > 0 && !dailySettled)
          ? "reading"
          : "done";
  const tied = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, read);
  // The viewed event has no dollars because its block was not read. Arbitrum
  // has no stored prices and asks twice already.
  const row = replay && viewed ? replay.replayed[replayedIndex(replay.replayed, viewed)] : undefined;
  const priceUnread =
    read === "done" &&
    !asking &&
    !fixturePrices &&
    COMPOUND_STORED[p.deployment] &&
    row != null &&
    Object.entries(row.miss).some(
      ([t, m]) => m.why === "unread" && (t === row.ev.token || (t === replay?.base ? row.base : row.coll.get(t))),
    );
  const focus = useMemo<FlowFocusValue>(
    () =>
      priceUnread
        ? { ...tied, unread: { why: "The prices at this event did not load.", again: askViewed, event: viewed } }
        : tied,
    [tied, priceUnread, askViewed, viewed],
  );
  const asksFor = cometAsksFor(p.deployment, COMPOUND_PRICE_READS);
  return {
    timeline,
    read,
    ...(unscaled.length > 0 ? { unread: decimalsWere(unscaled) } : {}),
    focus,
    facts,
    asksFor,
    replay,
    over,
    noReader: reader == null,
  };
}
