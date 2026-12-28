"use client";

// The Lifetime flows timeline for a Morpho Blue position page (Ethereum and
// Base): the position's whole history replayed by lib/morpho/flows.ts. A page
// that holds the whole history as events hands them over; a windowed or
// folder-served page reads the flat history once (the read its CSV export
// makes), and a read short of the whole history is a failed read, since a
// replay of part of a history would state the wrong lifetime. The market
// oracle is priced once a UTC day (lib/morpho/price-days.ts): from the day's
// last row where it carries a price (a liquidation); on Ethereum, from the
// daily store at the day's close (lib/api/fetch-morpho-day-prices.ts), read once
// per page; else, for today and any day the store has none for, from
// /api/chain/morpho/prices at the block of the day's last row, at most
// MORPHO_PRICES_PER_REQUEST blocks a request, two requests at a time. A store
// that was not read is a failed read: the chain is not asked for its days.
// It also gives the page the value that ties the panel to the timeline
// (components/shared/flow-focus-context.tsx).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { tokensNow, tokenSums, type FlowSums, type TokensNow } from "@/lib/shared/flow-sums";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { useFlowsHealth } from "@/hooks/useFlowsHealth";
import { MORPHO_COLL_KEY, morphoHealthSource, morphoLiqPrice, morphoLltvReads } from "@/lib/morpho/flows-health";
import {
  MO,
  morphoLastLife,
  type MorphoLastLife,
  morphoFlowEvents,
  morphoFlowMarks,
  morphoFlowReplay,
  morphoFlowTimeline,
  morphoFocusEvents,
  morphoUnpriced,
  type MorphoLive,
  type MorphoRoles,
} from "@/lib/morpho/flows";
import { listWords } from "@/lib/shared/flows-sum";
import { unreadTokensIn } from "@/lib/shared/decimals-unread";
import { type MorphoDayMiss, morphoDayPriceMap, morphoPriceDayBlocks } from "@/lib/morpho/price-days";
import {
  type MorphoDayPrices,
  morphoPricesRead,
  type MorphoSeriesOf,
  readMorphoDayPrices,
} from "@/lib/api/fetch-morpho-day-prices";

const NO_EVENTS: never[] = [];

export interface MorphoFlowsInput {
  /** The page's events, when they are the whole history; null otherwise. */
  wholeEvents: BaseActivityEvent[] | null;
  /** Reads the whole flat history; null where the page withholds the read
   *  because its history is not whole (the panel then draws nothing: rails-ops
   *  TO-DO-ui-jobs.md item 415). */
  fetchAll: (() => Promise<{ events: BaseActivityEvent[]; missing: number }>) | null;
  marketId: string;
  chainId: number;
  loanSymbol: string | null;
  collSymbol: string | null;
  /** The tokens' addresses, for the ledgers' icons (a Pendle PT's mark). */
  loanAddress?: string | null;
  collAddress?: string | null;
  lltv: number | null;
  open: boolean;
  /** The page's live read of the position, where it has one. */
  live: MorphoLive | null;
  /** False while that read is still out: an open position's flows wait for the
   *  first one. Unset (Base, Arbitrum), they do not. */
  liveSettled?: boolean;
  /** The card's risk figures from the live read, for the health view; null
   *  where the card states no LTV. */
  risk?: MorphoRisk | null;
  /** The market's oracle and tokens, whose closes the daily store holds;
   *  "reading" while the page finds the oracle, "unread" where it could not.
   *  Unset where the store has no such series (Base, Arbitrum). */
  series?: MorphoSeriesOf | "reading" | "unread";
  /** Makes the live read again, which also gives the oracle where `series` is
   *  "unread". */
  seriesAgain?: () => void;
  /** A page fixture's oracle prices by block, in place of the price reads. */
  fixturePrices?: [number, number][];
}

/** The card's risk figures now (lib/sources/chain/morpho-position.ts). */
export interface MorphoRisk {
  /** The card's LTV: the debt over the collateral's value at the oracle. */
  ltv: number;
  lltv: number;
  collateral: number;
  currentDebt: number;
}

/** The card's figures, where it prints its LTV (the card's test). */
export function morphoRisk(
  chain: { currentDebt: number; maxBorrow: number; ltv: number | null; lltv: number; collateral: number } | null,
): MorphoRisk | null {
  return chain && chain.currentDebt > 0 && chain.maxBorrow > 0 && chain.ltv != null && chain.ltv > 0
    ? { ltv: chain.ltv, lltv: chain.lltv, collateral: chain.collateral, currentDebt: chain.currentDebt }
    : null;
}

export interface MorphoFlowsNoteFacts {
  /** Each line's tokens over the position's life, and what is held now. */
  sums: FlowSums;
  now: TokensNow | null;
  /** The live read answered with no balance, or failed. */
  todayUnread: boolean;
  roles: MorphoRoles;
  /** Collateral flows valued at their day's oracle price (a liquidation at
   *  the price it ran on), at the nearest day's within 7 days, and those
   *  with no price that near. */
  priced: number;
  nearest: number;
  noFigure: number;
  /** Of those two, the flows on a day the page did not ask the oracle about. */
  notAsked: number;
  /** The store's closes price the past days, all but `unstored` of those with a
   *  collateral flow; null where the store was not asked or has none. */
  closes: { unstored: number } | null;
  /** Days with events whose price was not read, on Ethereum. */
  unreadDays: number;
  /** The collateral's price now was not read, and none stands in for it, on
   *  Ethereum. */
  nowUnread: boolean;
  /** Rows whose debt the answer states as principal (no market totals). */
  principalRows: number;
  /** Liquidations, and those that wrote debt off. */
  liquidations: number;
  badDebt: number;
}

export function useMorphoFlows(p: MorphoFlowsInput): {
  timeline: FlowTimeline | null;
  read: FlowsRead;
  focus: FlowFocusValue;
  facts: MorphoFlowsNoteFacts | null;
  /** The flow history over these events alone, for the strip's marks. */
  over: (only: ReadonlySet<string>) => FlowTimeline | null;
  /** The time the position was last open; null while its whole history is not
   *  in hand. */
  life: MorphoLastLife | null;
  /** Asks again for what the prices' read failed on: the store, the
   *  days `facts.unreadDays` counts, or the price now (`facts.nowUnread`). */
  again?: () => void;
  /** What was not read, where the prices are what failed. */
  unread?: string;
} {
  const [fetched, setFetched] = useState<{ events: BaseActivityEvent[] | null; read: FlowsRead }>({
    events: null,
    read: "reading",
  });
  const needRead = p.wholeEvents == null;
  const { fetchAll } = p;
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

  const source = p.wholeEvents ?? fetched.events;
  const bare = useMemo(() => (source ? morphoFlowEvents(source, p.chainId) : []), [source, p.chainId]);
  // The days a price is wanted for, where any row holds collateral.
  const borrower = useMemo(() => bare.some((e) => Math.abs(e.collDelta) > 0 || (e.collAfter ?? 0) > 0), [bare]);
  const [tries, setTries] = useState(0);
  const again = useCallback(() => setTries((n) => n + 1), []);
  const { fixturePrices, series } = p;
  const seriesKey = typeof series === "object" ? `${series.oracle}:${series.collateral}:${series.loan}` : series;
  const daysKey = borrower
    ? morphoPriceDayBlocks(bare, Infinity).join(",") || (bare.length > 0 ? String(bare[0].block) : "")
    : "";
  const marketKey = `${p.marketId}:${p.chainId}:${seriesKey}`;
  // Without the loan token, or a borrower's amounts at their scale, nothing is
  // drawn, so nothing is priced.
  const unscaled = useMemo(
    () => (source && (borrower || !p.loanSymbol) ? unreadTokensIn(source) : []),
    [source, borrower, p.loanSymbol],
  );
  const drawable = p.loanSymbol != null && unscaled.length === 0;
  const pricesKey = `${marketKey}:${drawable}:${daysKey}`;
  // The page asks the store once, and the chain once a block: a new event adds
  // its day's read.
  const kept = useRef({ key: "", had: morphoPricesRead() });
  // What was read stays drawn, with the rows it priced, until a new event's
  // read returns.
  const [prices, setPrices] = useState<{
    key: string;
    market: string;
    source: BaseActivityEvent[];
    got: MorphoDayPrices | "failed";
  } | null>(null);
  useEffect(() => {
    if (source == null) return;
    const none = { map: new Map<number, number>(), closes: null, unread: 0, missed: new Map<number, MorphoDayMiss>() };
    const put = (got: MorphoDayPrices | "failed") => setPrices({ key: pricesKey, market: marketKey, source, got });
    if (fixturePrices) {
      put({ ...none, map: morphoDayPriceMap(bare, new Map(fixturePrices)) });
      return;
    }
    if (!borrower) {
      put(none);
      return;
    }
    if (series === "reading") return;
    if (!drawable) {
      put(none);
      return;
    }
    if (series === "unread") {
      put("failed");
      return;
    }
    let live = true;
    setPrices((was) => (was?.market === marketKey && was.got !== "failed" ? was : null));
    if (kept.current.key !== marketKey) kept.current = { key: marketKey, had: morphoPricesRead() };
    const { had } = kept.current;
    readMorphoDayPrices({ bare, series, marketId: p.marketId, chainId: p.chainId, going: () => live, had }).then(
      (got) => {
        if (live) put(got);
      },
    );
    return () => {
      live = false;
    };
    // `pricesKey` stands for the market, the chain, its series and the days.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricesKey, source == null, tries]);
  const stands = prices?.key === pricesKey || (drawable && prices?.market === marketKey && prices.got !== "failed");
  const got = prices && stands ? prices.got : null;
  const pricedSource = prices?.key === pricesKey ? source : (prices?.source ?? null);
  const unread = got === "failed";
  const priced = got === "failed" ? null : (got?.map ?? null);
  const closes = got === "failed" ? null : (got?.closes ?? null);
  const rows = useMemo(
    () => (source && pricedSource && priced ? morphoFlowEvents(pricedSource, p.chainId, priced) : null),
    [source, pricedSource, priced, p.chainId],
  );

  const missed = got === "failed" ? undefined : got?.missed;
  const nearOnly = p.chainId === MAINNET_CHAIN_ID;
  const unreadDays = got === "failed" || !nearOnly ? 0 : (got?.unread ?? 0);

  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  // A live read made again leaves the chart drawn.
  const [settledOnce, setSettledOnce] = useState(false);
  if (p.liveSettled && !settledOnce) setSettledOnce(true);
  const waits = p.open && p.liveSettled === false && !settledOnce;
  const opts = useMemo(
    () =>
      !waits && now != null && drawable && p.loanSymbol && p.lltv != null
        ? {
            loanSymbol: p.loanSymbol,
            collSymbol: p.collSymbol ?? "collateral",
            loanAddress: p.loanAddress ?? null,
            collAddress: p.collSymbol ? (p.collAddress ?? null) : null,
            lltv: p.lltv,
            now,
            live: p.open ? p.live : null,
            closes,
            missed,
            nearOnly,
          }
        : null,
    [
      now,
      drawable,
      p.loanSymbol,
      p.collSymbol,
      p.loanAddress,
      p.collAddress,
      p.lltv,
      p.open,
      p.live,
      closes,
      missed,
      nearOnly,
      waits,
    ],
  );
  const replay = useMemo(() => (rows && opts && rows.length > 0 ? morphoFlowReplay(rows, opts) : null), [rows, opts]);
  const over = useCallback(
    (only: ReadonlySet<string>) => (replay && opts ? morphoFlowMarks(replay, opts, only) : null),
    [replay, opts],
  );
  const life = useMemo(() => morphoLastLife(bare), [bare]);
  const replayedTimeline = useMemo(() => (rows && opts ? morphoFlowTimeline(rows, opts) : null), [rows, opts]);
  // The health view in the card's terms (ui-jobs 328 step 6;
  // lib/morpho/flows-health.ts): the LTV against the market's LLTV.
  const given = useMemo(
    () =>
      replay?.roles.borrower && p.lltv != null
        ? morphoLltvReads(
            replay.replayed.map((r) => r.ev),
            p.lltv,
          )
        : null,
    [replay, p.lltv],
  );
  const healthSource = useMemo(
    () => morphoHealthSource(p.chainId, p.loanSymbol ?? "", closes != null),
    [p.chainId, p.loanSymbol, closes],
  );
  const risk = p.open ? (p.risk ?? null) : null;
  const grain = 10 ** (replayedTimeline?.unit?.scale ?? 0);
  // Keyed by its figures: the page hands a new object on each render.
  const [rColl, rDebt, rLltv] = [risk?.collateral ?? 0, risk?.currentDebt ?? 0, risk?.lltv ?? 0];
  const liveLevels = useMemo(
    () => (rColl > 0 && rLltv > 0 ? { [MORPHO_COLL_KEY]: morphoLiqPrice(rColl, rDebt, rLltv) * grain } : null),
    [rColl, rDebt, rLltv, grain],
  );
  const timeline = useFlowsHealth(replayedTimeline, {
    reader: null,
    given,
    source: healthSource,
    events: NO_EVENTS,
    liveHf: risk ? risk.lltv / risk.ltv : null,
    liveLevels,
    liveLine: risk?.lltv ?? null,
  });
  const focusEvents = useMemo(
    () => (replay && p.loanSymbol ? morphoFocusEvents(replay, p.loanSymbol, p.collSymbol ?? "collateral") : []),
    [replay, p.loanSymbol, p.collSymbol],
  );
  const nowUnread = nearOnly && p.open && (replayedTimeline?.live.assets?.some((a) => a.unpriced) ?? false);
  const facts = useMemo<MorphoFlowsNoteFacts | null>(() => {
    if (!replay) return null;
    const collFlows = replay.replayed.filter((r) =>
      r.legs.some((l) => l.bucket === MO.collIn || l.bucket === MO.collOut || l.bucket === MO.collSeized),
    );
    const { near, none, notAsked } = morphoUnpriced(replay, missed);
    const liq = replay.replayed.filter((r) => r.ev.kind === "liquidation");
    const last = replay.replayed[replay.replayed.length - 1];
    const held = tokensNow(p.open, p.live, last);
    return {
      sums: tokenSums(replay.replayed),
      now: held,
      todayUnread: held ? Object.values(held).includes(null) : p.liveSettled === true,
      roles: replay.roles,
      priced: collFlows.length - near - none,
      nearest: near,
      noFigure: none,
      notAsked,
      closes: closes && { unstored: closes.unstored },
      unreadDays,
      nowUnread,
      principalRows: replay.replayed.filter(
        (r) => r.ev.debtBefore == null && (r.ev.kind === "borrow" || r.ev.kind === "repay"),
      ).length,
      liquidations: liq.length,
      badDebt: liq.filter((r) => r.legs.some((l) => l.bucket === MO.badDebt)).length,
    };
  }, [replay, closes, missed, unreadDays, nowUnread, p.open, p.live, p.liveSettled]);
  const read: FlowsRead =
    p.wholeEvents == null && fetched.read !== "done"
      ? fetched.read
      : unread || unscaled.length > 0
        ? "failed"
        : now == null || waits || (source != null && priced == null)
          ? "reading"
          : "done";
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, read);
  // An oracle the page could not find is not found by asking the store again.
  const retry = series === "unread" ? p.seriesAgain : again;
  const { seriesAgain } = p;
  const readUnread = () => {
    if (unreadDays > 0) again();
    if (nowUnread) seriesAgain?.();
  };
  return {
    timeline,
    read,
    focus,
    facts,
    over,
    life,
    ...(unscaled.length > 0
      ? { unread: `the decimals of ${listWords(unscaled.map((x) => x.label))} were` }
      : unread
        ? { unread: "the collateral's prices were", again: retry }
        : unreadDays > 0 || nowUnread
          ? { again: readUnread }
          : {}),
  };
}
