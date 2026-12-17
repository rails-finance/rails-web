"use client";

// A wallet's CoW trades: the account card (C1), then the trades, newest first,
// on the shared timeline's spine in its raised box (P3, ui-jobs 988: the phone
// caption, one card open at a time on a phone, each row's number), narrowed by
// the shared AssetChooser. A read of the trades or of the wallet's tokens that
// fails draws the index notice (H17) with its retry. The chosen tokens and the pair switch
// live in the URL (?token=0x…,0x…&pair=1); a change replaces the URL and reads
// the first page again through the trades proxy, and "Show more" reads the
// next page below the last row. A `?at=` landing (lib/cow/landing.ts) starts
// the list at its trade, scrolls that row to the middle of the view and rings
// it as the shared timeline's landing does; "Show the newest trades" reads the
// first page again.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { BlockRef } from "@/components/shared/block-ref";
import { SpineTipContext } from "@/components/shared/spine-column";
import { SpineLine } from "@/components/shared/spine-line";
import { EventCaptionContext, SpineViewProvider } from "@/components/shared/mobile-spine";
import { IndexNotice } from "@/components/shared/index-notice";
import { EventDateContext } from "@/components/shared/event-time";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { AssetChooser, type AssetChooserOption } from "@/components/shared/asset-chooser";
import { CowAccountCard } from "@/components/protocol/cow/cow-account-card";
import { CowTradeCard } from "@/components/protocol/cow/cow-trade-card";
import { formatDate } from "@/lib/date";
import {
  COW_CHAIN_ID,
  checkpointProv,
  cowLogSellToken,
  cowPhoneCaption,
  cowTokenLabel,
  type CowTokenLabel,
} from "@/lib/cow/trade";
import {
  COW_ACCOUNT_WORDS,
  cowEmptyLine,
  COW_ADAPTER_WORDS,
  COW_EXPORT_WORDS,
  COW_FILLS_SENTENCE,
  COW_LANDING_WORDS,
  COW_TERMS,
  cowLoadedFilterLine,
  cowTradeCaption,
} from "@/lib/cow/terms";
import {
  cowFilterLoaded,
  cowRangeWords,
  cowLoadedFilterOn,
  cowRowNumber,
  cowTradesSlot,
  type CowLoadedFilter,
  type CowTradesFailure,
} from "@/lib/cow/timeline";
import { COW_TRADES_SERVER_FILTERS, cowProxySearch, cowServerFilters } from "@/lib/cow/trades-query";
import { COW_RAIL_ROUTES } from "@/lib/cow/rail";
import { CowTradesFilters } from "@/components/protocol/cow/cow-trades-filters";
import { cowTradeEventPath, isCowLandingTrade, type CowLanding } from "@/lib/cow/landing";
import { EventShareProvider } from "@/components/shared/event-share-context";
import { SectionSidebar, useTimelineEntry } from "@/components/shared/section-sidebar";
import { cowAaveBarSubject, cowAaveSubjectProv, cowTradeAaveFamily } from "@/lib/cow/bar-subject";
import {
  cowRouteKind,
  type CowAsOf,
  type CowTrade,
  type CowTradesPage,
  type CowWalletSummary,
  type CowWalletTokens,
} from "@/lib/cow/types";
import { cowTradesCsv, cowTradesCsvName, cowWalletMarkdown, type CowExportInput } from "@/lib/cow/export";
import type { SectionMenuExports } from "@/components/shared/section-menu";
import { SECTION_HEADING, CARD_INSET_START } from "@/lib/shared/ui-grammar";
import { useAssetScope } from "@/lib/shared/asset-scope";
import { assetKey } from "@/lib/shared/asset-family";
import { FocusCountNote } from "@/components/shared/asset-scope-note";
import { TIMELINE_ROW_GAP_CLASS } from "@/lib/shared/spine-metrics";

const PAGE = 50;
/** The most tokens the trades route filters by at once. */
const MAX_FILTER = 20;
const n = (v: number) => v.toLocaleString("en-US");

/** The timeline's raised box and its grounds, as a position page's timeline draws them (chain-truth-timeline.tsx,
 *  `boxed`). */
const TIMELINE_BOX = "space-y-3 rounded-2xl bg-raised px-3 py-4 md:px-5";
const TIMELINE_GROUND = {
  "--spine-ground": "var(--surface-raised)",
  "--event-ground": "var(--background)",
  "--event-cell": "var(--surface-raised)",
  "--timeline-cell": "var(--background)",
  "--color-note": "var(--background)",
} as CSSProperties;

/** One trade's row on the timeline: the phone caption (the kind, the date and the number), the date once a day, the
 *  spine's tip, the landing's scroll target and ring, and the trade's event page (its ⋮ "Open event page" and Copy
 *  link, through `EventShareProvider`). */
function CowTradeRow({
  wallet,
  trade,
  number,
  datePrefix,
  tip,
  ringed,
  children,
}: {
  wallet: string;
  trade: CowTrade;
  number: number | undefined;
  datePrefix: string | null;
  tip: boolean;
  ringed: boolean;
  children: ReactNode;
}) {
  // A trade that served Aave stands in Aave's hue on the bar (P3.1.1); a plain trade declares nothing.
  const family = cowTradeAaveFamily(trade);
  const subjectInfo = useMemo(() => (family ? cowAaveSubjectProv(trade, family) : undefined), [trade, family]);
  useTimelineEntry(family ? trade.id : undefined, {
    wallet,
    ...(family ? { subject: cowAaveBarSubject(family), subjectInfo } : {}),
  });

  return (
    <EventDateContext.Provider value={datePrefix}>
      <EventShareProvider href={cowTradeEventPath(wallet, trade.id)}>
        <EventCaptionContext.Provider value={{ kind: cowPhoneCaption(trade), ts: trade.timestamp, n: number }}>
          <SpineTipContext.Provider value={tip ? "above" : null}>
            <div
              id={`event-${trade.id}`}
              data-event-id={trade.id}
              data-row-at={trade.timestamp}
              className={`rounded-xl transition-shadow duration-[2000ms] ${
                ringed ? "ring-2 ring-teal-500/70" : "ring-0 ring-teal-500/0"
              }`}
            >
              {children}
            </div>
          </SpineTipContext.Provider>
        </EventCaptionContext.Provider>
      </EventShareProvider>
    </EventDateContext.Provider>
  );
}

/** The date once a day: a row names it where the row above is another UTC day. */
const utcDay = (ts: number) => Math.floor(ts / 86_400);
const datePrefix = (ts: number, aboveTs: number | null): string | null =>
  aboveTs != null && utcDay(aboveTs) === utcDay(ts) ? null : `${shortDate(ts)} ${shortDateYear(ts)}`;

function queryString(tokens: string[], pair: boolean, before?: string): string {
  const p = new URLSearchParams();
  if (tokens.length) p.set("token", tokens.join(","));
  if (pair && tokens.length === 2) p.set("pair", "1");
  if (before) p.set("before", before);
  // Keep the commas readable in the address bar.
  return p.toString().replace(/%2C/g, ",");
}

export function CowWalletView({
  wallet,
  tokens,
  initial,
  initialQuery,
  landing: initialLanding,
  readFailed,
}: {
  wallet: string;
  tokens: CowWalletTokens | null;
  initial: CowTradesPage | null;
  initialQuery: { tokens: string[]; pair: boolean };
  /** The trade the page opened at; the server's page starts there. */
  landing: CowLanding | null;
  readFailed: number | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [selected, setSelected] = useState<string[]>(initialQuery.tokens);
  const [pair, setPair] = useState(initialQuery.pair);
  const [trades, setTrades] = useState<CowTrade[]>(initial?.trades ?? []);
  const [next, setNext] = useState<string | null>(initial?.next ?? null);
  const [matched, setMatched] = useState<number | null>(initial?.matched ?? null);
  const [labels, setLabels] = useState(initial?.tokens ?? {});
  const [loading, setLoading] = useState<"filter" | "more" | null>(null);
  // The server's first page failed where it handed no page.
  const [failed, setFailed] = useState<CowTradesFailure>(initial == null && readFailed != null ? "first" : null);
  const [adapterUnread, setAdapterUnread] = useState((initial?.adapterTrades ?? tokens?.adapterTrades) === "unread");
  const reqId = useRef(0);
  // The Kind and Date choice; `serverFilter` holds it for a read (`read` below).
  const [loadedFilter, setLoadedFilter] = useState<CowLoadedFilter>({ kind: null, range: null });
  const serverFilter = useRef<CowLoadedFilter>(loadedFilter);
  // The landing holds until a read of the first page drops it.
  const [landing, setLanding] = useState<CowLanding | null>(initialLanding);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const landed = useRef(false);
  // The trade rows' receipts scope; each card holds its own inside it.
  const registry = useReceiptRegistry();

  // Focus (ui-jobs 557): the trades whose sell or buy token is in focus. The
  // wallet's tokens are judged here and the trades read through the route's
  // token filter, so the count and the pages are the focus's. Show all lifts
  // it on this page until the page is left.
  const scope = useAssetScope();
  const [peek, setPeek] = useState(false);
  const focused = scope.ready && scope.on && !peek;
  const inFocus = useMemo(
    () =>
      new Set(
        (tokens?.tokens ?? [])
          .map((t) => t.address.toLowerCase())
          .filter((a) => scope.matches([assetKey(COW_CHAIN_ID, a)], COW_CHAIN_ID)),
      ),
    [tokens, scope.matches],
  );
  const focusTokens = useMemo(() => [...inFocus].slice(0, MAX_FILTER), [inFocus]);
  /** The tokens a read filters by: the chosen ones (those in focus, under Focus), else the focus's. */
  const filterOf = useCallback(
    (chosen: string[]) => (!focused ? chosen : chosen.length ? chosen.filter((t) => inFocus.has(t)) : focusTokens),
    [focused, inFocus, focusTokens],
  );

  const options: AssetChooserOption[] = useMemo(
    () =>
      (tokens?.tokens ?? [])
        .filter((t) => !focused || inFocus.has(t.address.toLowerCase()))
        .map((t) => ({
          address: t.address,
          symbol: t.symbol,
          count: t.trades,
          last: t.lastBlock,
        })),
    [tokens, focused, inFocus],
  );
  const labelOf = useCallback(
    (address: string): CowTokenLabel => {
      const t = tokens?.tokens.find((x) => x.address === address);
      const l = labels[address];
      return cowTokenLabel(address, {
        [address]: { symbol: t?.symbol ?? l?.symbol ?? null, decimals: t?.decimals ?? l?.decimals ?? null },
      });
    },
    [tokens, labels],
  );

  // `before` with `append` reads the next page below the last row; without
  // it, a page starting there replaces the list (a landing's re-read).
  const read = useCallback(
    async (nextTokens: string[], nextPair: boolean, before?: string, append = !!before) => {
      const id = ++reqId.current;
      setLoading(append ? "more" : "filter");
      setFailed(null);
      try {
        const qs = cowProxySearch({
          tokens: nextTokens,
          pair: nextPair && nextTokens.length === 2,
          before,
          limit: PAGE,
          ...cowServerFilters(serverFilter.current, nextTokens.length > 0),
        });
        const res = await fetch(`/api/cow/ethereum/wallet/${wallet}/trades?${qs}`);
        const body = (await res.json()) as CowTradesPage & { success: boolean };
        if (id !== reqId.current) return;
        if (!res.ok || !body.success) throw new Error(String(res.status));
        setTrades((prev) => (append ? [...prev, ...body.trades] : body.trades));
        setNext(body.next);
        if (!append) setMatched(body.matched);
        setAdapterUnread(body.adapterTrades === "unread");
        setLabels((prev) => ({ ...prev, ...body.tokens }));
      } catch {
        if (id !== reqId.current) return;
        setFailed(append ? "more" : "first");
        // A list read for another choice or from another start does not stand for this one.
        if (!append) {
          setTrades([]);
          setNext(null);
          setMatched(null);
        }
      } finally {
        if (id === reqId.current) setLoading(null);
      }
    },
    [wallet],
  );

  const apply = (nextTokens: string[], nextPair: boolean) => {
    const p = nextPair && nextTokens.length === 2;
    setSelected(nextTokens);
    setPair(p);
    setLanding(null);
    const qs = queryString(nextTokens, p);
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    void read(filterOf(nextTokens), p);
  };

  // The server's first page is drawn before the focus is read; under Focus,
  // or when Show all lifts it, the trades are read again. `readFor` names
  // what the trades in hand were read for: "all" is the server's page.
  const want = focused ? `f:${filterOf(selected).join(",")}` : "all";
  const [readFor, setReadFor] = useState("all");
  const nothingInFocus = focused && filterOf(selected).length === 0;
  useEffect(() => {
    if (!scope.ready || !tokens || readFor === want) return;
    setReadFor(want);
    if (nothingInFocus) {
      reqId.current++;
      setTrades([]);
      setNext(null);
      setMatched(0);
      setLoading(null);
      setFailed(null);
      return;
    }
    void read(filterOf(selected), pair, landing?.cursor, false);
    // A read follows the focus and Show all; the chooser reads on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope.ready, want, tokens]);

  // The landing, once the list it reads is drawn: the target row to the middle
  // of the view, ringed for two seconds (none under reduced motion), and `at`
  // dropped from the address, as the shared timeline does.
  const listReady = scope.ready && readFor === want && loading == null;
  useEffect(() => {
    if (!landing || landed.current || !listReady) return;
    landed.current = true;
    const target = trades.find((t) => isCowLandingTrade(landing, t));
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("at");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* the address keeps `at` */
    }
    const el = target && document.getElementById(`event-${target.id}`);
    if (!target || !el) return;
    let reduced = false;
    try {
      reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      /* matchMedia unavailable: no preference */
    }
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    if (reduced) return;
    setHighlightId(target.id);
    setTimeout(() => setHighlightId(null), 2000);
  }, [landing, listReady, trades]);

  // Until the trades route serves kind and time (`COW_TRADES_SERVER_FILTERS`), the Kind and Date filters
  // narrow the loaded trades (lib/cow/timeline.ts `cowFilterLoaded`) and say so; once it does, the server pages
  // and counts within them.
  const narrowing = cowLoadedFilterOn(loadedFilter);
  const shown = useMemo(
    () => (COW_TRADES_SERVER_FILTERS ? trades : cowFilterLoaded(trades, loadedFilter, cowRouteKind)),
    [trades, loadedFilter],
  );
  const kindCounts = useMemo(() => {
    const c: Record<string, number> = {};
    if (COW_TRADES_SERVER_FILTERS) return c;
    for (const k of COW_RAIL_ROUTES) c[k] = 0;
    for (const t of trades) c[cowRouteKind(t)] += 1;
    return c;
  }, [trades]);
  const changeLoadedFilter = (f: CowLoadedFilter) => {
    setLoadedFilter(f);
    serverFilter.current = f;
    if (!COW_TRADES_SERVER_FILTERS) return;
    setLanding(null);
    // Under Focus with nothing in focus the list stays empty: a read with no tokens would list the whole wallet.
    if (nothingInFocus) return;
    void read(filterOf(selected), pair);
  };
  const slot = cowTradesSlot({ failed, loading: loading != null, rows: trades.length, nothingInFocus });
  // A row's number is the wallet's own, counted from its oldest trade: the first page's match count, unfiltered.
  // Under a token or pair filter, the focus, or a Kind or Date filter, no row is numbered unless it carries the
  // server's wallet-wide `n` (`cowRowNumber`), nor on a page read from a landing's cursor (`cowTradeNumber`).
  // Server-side Kind and Date filters count as a filter: `matched` counts within them.
  const filtered = selected.length > 0 || focused || (COW_TRADES_SERVER_FILTERS && narrowing);
  const unnumbered = filtered || narrowing;
  const numberedFrom = unnumbered ? null : matched;

  const summary = tokens?.summary ?? null;
  // The account card's ⋮ exports: the counts and tokens at the checkpoint, and the trades loaded here.
  const exportsFor = (t: CowWalletTokens, s: CowWalletSummary, at: CowAsOf): SectionMenuExports => {
    const input = (): CowExportInput => ({
      wallet,
      summary: s,
      tokens: t.tokens,
      asOf: at,
      trades,
      label: labelOf,
      matched,
      narrowed: filtered ? filterOf(selected).map((a) => labelOf(a).symbol ?? a) : [],
      pair,
      focus: focused,
      chosen: selected.length > 0,
      origin: window.location.origin,
    });
    return {
      markdown: { build: () => cowWalletMarkdown(input()), copySubtitle: COW_EXPORT_WORDS.markdown },
      csv: {
        filename: cowTradesCsvName(wallet, trades.length, at.block),
        build: () => cowTradesCsv(input()),
        subtitle: COW_EXPORT_WORDS.csv(trades.length),
      },
    };
  };
  const asOf = tokens?.asOf ?? initial?.asOf ?? null;
  const total = summary?.trades ?? null;
  const ethflowRead = (tokens?.ethflowTrades ?? initial?.ethflowTrades) === "read";
  const ethflowState = tokens?.ethflowTrades ?? initial?.ethflowTrades;
  const unhashed = tokens?.ethflowUnhashed ?? 0;
  const narrowLine =
    narrowing && !COW_TRADES_SERVER_FILTERS ? cowLoadedFilterLine(shown.length, trades.length, next != null) : null;
  // A page read from a cursor (a landing's) carries no match count; unfiltered,
  // the wallet's total stands.
  const countLine =
    total == null
      ? null
      : !filtered
        ? `${n(total)} ${total === 1 ? "trade" : "trades"}`
        : matched == null
          ? null
          : `${n(matched)} of ${n(total)} trades`;

  const explanation =
    summary && summary.trades > 0 && summary.firstTimestamp != null ? (
      <div className="space-y-2 text-sm leading-relaxed">
        <p>
          {COW_ACCOUNT_WORDS.count(
            formatDate(summary.firstTimestamp),
            summary.trades,
            tokens?.tokens.length ?? 0,
            ethflowRead,
          )}{" "}
          {COW_ACCOUNT_WORDS.logs} {COW_FILLS_SENTENCE}
        </p>
        {/* Read on chain: an Eth-flow sale's Trade log names the Eth-flow
            contract as owner (rails-ops reference/official-docs/cow.md); the
            server pairs it to the wallet through the order it placed. */}
        <p data-cow-ethflow={ethflowState ?? "absent"}>
          {ethflowRead
            ? COW_ACCOUNT_WORDS.ethflowRead
            : ethflowState === "too_heavy"
              ? COW_ACCOUNT_WORDS.ethflowHeavy
              : COW_ACCOUNT_WORDS.ethflowUnread}
          {ethflowRead && unhashed > 0 ? ` ${COW_ACCOUNT_WORDS.ethflowUnhashed(unhashed)}` : ""}
        </p>
      </div>
    ) : null;

  return (
    <div className="space-y-6 py-8">
      <DetailTopRow
        session="cow"
        wallet={wallet}
        owner={{ wallet }}
        assets={[]}
        pricesSubject={COW_TERMS.pricesSubject}
        tools
      />

      {asOf && (
        <ProvReceiptsScope registry={registry}>
          <p className="text-xs text-rb-500" data-cow-asof={asOf.block}>
            {COW_TERMS.name} · Ethereum · block{" "}
            <Prov info={checkpointProv(asOf)} value={String(asOf.block)}>
              <BlockRef block={asOf.block} chainId={COW_CHAIN_ID} />
            </Prov>
          </p>
        </ProvReceiptsScope>
      )}

      {readFailed != null && !tokens && (
        <div data-cow-read-failed={readFailed}>
          <IndexNotice />
        </div>
      )}

      {tokens && summary && asOf && (
        <CowAccountCard
          summary={summary}
          tokenCount={tokens.tokens.length}
          asOf={asOf}
          explanation={explanation}
          exports={exportsFor(tokens, summary, asOf)}
          ethflow={ethflowRead}
          wallet={wallet}
        />
      )}

      {tokens && summary && summary.trades === 0 && <p className="text-sm text-rb-500">{COW_ACCOUNT_WORDS.none}</p>}

      {tokens && summary && summary.trades > 0 && (
        <SectionSidebar section="timeline">
          <section className={TIMELINE_BOX} style={TIMELINE_GROUND} data-anatomy="P3" aria-label="Trades">
            <div className={`flex flex-wrap items-baseline justify-between gap-2 ${CARD_INSET_START}`}>
              <h2 className={SECTION_HEADING}>Trades</h2>
              {scope.ready && scope.on && !selected.length && total != null ? (
                <span className="text-xs tabular-nums text-rb-500" aria-live="polite" data-cow-count="">
                  {loading === "filter" || readFor !== want ? (
                    "Reading…"
                  ) : (
                    <FocusCountNote
                      shown={focused ? (matched ?? 0) : total}
                      total={total}
                      noun={["trade", "trades"]}
                      peek={peek}
                      setPeek={setPeek}
                    />
                  )}
                </span>
              ) : (
                countLine && (
                  <span className="text-xs tabular-nums text-rb-500" aria-live="polite" data-cow-count="">
                    {loading === "filter" ? "Reading…" : countLine}
                  </span>
                )
              )}
            </div>
            {adapterUnread && (
              <div className={CARD_INSET_START}>
                <p className="text-xs text-rb-500" data-cow-adapter-unread="">
                  {COW_ADAPTER_WORDS.unread}
                </p>
              </div>
            )}
            <div className={CARD_INSET_START}>
              <AssetChooser
                options={options}
                selected={selected}
                onChange={(t) => apply(t, pair)}
                pair={pair}
                onPairChange={(p) => apply(selected, p)}
                label="Tokens"
                countNoun="trades"
                sheetStatus={countLine}
                anatomy="L1.11"
              />
            </div>
            <div className={CARD_INSET_START}>
              <CowTradesFilters
                wallet={wallet}
                // Under Focus the months count the focus's tokens, as the list does; nothing in focus reads none.
                tokens={filterOf(selected)}
                monthsOff={nothingInFocus}
                filter={loadedFilter}
                onChange={changeLoadedFilter}
                loaded={trades.map((t) => t.timestamp)}
                life={
                  summary?.firstTimestamp != null && summary.lastTimestamp != null
                    ? [summary.firstTimestamp, summary.lastTimestamp]
                    : null
                }
                kindCounts={kindCounts}
                status={narrowLine ?? countLine}
              />
            </div>
            {narrowLine && (
              <div className={CARD_INSET_START}>
                <p className="text-xs text-rb-500" aria-live="polite" data-cow-narrowed={shown.length}>
                  {narrowLine}
                </p>
              </div>
            )}
            {landing && (
              <div className={CARD_INSET_START}>
                <button
                  type="button"
                  onClick={() => apply(selected, pair)}
                  disabled={loading != null}
                  className="inline-flex h-8 items-center rounded-full border border-teal-500/60 px-3 text-xs font-semibold text-teal-600 transition-colors hover:bg-teal-500/10 disabled:opacity-50 dark:text-teal-400"
                  data-cow-newest=""
                >
                  {COW_LANDING_WORDS.newest}
                </button>
              </div>
            )}
            {/* The rows' receipts; the toolbar's counts carry none until the
                chooser's receipts land with the stored order reads. The rows
                stand on the shared spine: under 640px each is its segment with
                the phone caption, one card open at a time. */}
            <ProvReceiptsScope registry={registry}>
              <SpineViewProvider>
                <div
                  className={`relative flex flex-col ${TIMELINE_ROW_GAP_CLASS} ${loading === "filter" ? "opacity-60 transition-opacity" : "transition-opacity"}`}
                  data-cow-trades=""
                  // Held hidden until the focus is read and its trades are in, so the
                  // server's unfiltered page does not draw and then vanish.
                  data-scope-list=""
                  {...(scope.ready && readFor === want && loading !== "filter" ? { "data-scope-ready": "" } : {})}
                >
                  {shown.length > 0 && <SpineLine />}
                  {shown.map((t, i) => {
                    const number = cowRowNumber(t, numberedFrom, i, unnumbered);
                    return (
                      <CowTradeRow
                        key={t.id}
                        wallet={wallet}
                        trade={t}
                        number={number}
                        datePrefix={datePrefix(t.timestamp, i > 0 ? shown[i - 1].timestamp : null)}
                        tip={i === 0 && !filtered && !narrowing && !landing}
                        ringed={highlightId === t.id}
                      >
                        <CowTradeCard
                          trade={t}
                          sell={labelOf(cowLogSellToken(t))}
                          buy={labelOf(t.buyToken)}
                          isLast={i === shown.length - 1 && !next}
                          eventNumber={number}
                        />
                      </CowTradeRow>
                    );
                  })}
                  {slot === "empty" && (
                    <p className="py-6 text-sm text-rb-500" data-cow-empty="">
                      {cowEmptyLine({
                        tokens: selected.length > 0 || focused,
                        kind: loadedFilter.kind,
                        when: loadedFilter.range ? cowRangeWords(loadedFilter.range) : null,
                        ethflowHeavy: ethflowState === "too_heavy",
                      })}
                    </p>
                  )}
                </div>
              </SpineViewProvider>
            </ProvReceiptsScope>
            {slot === "failed" && (
              <div className={CARD_INSET_START} data-cow-trades-failed="first">
                <IndexNotice onRetry={() => void read(filterOf(selected), pair, landing?.cursor, false)} />
              </div>
            )}
            {failed === "more" && next && (
              <div className={CARD_INSET_START} data-cow-trades-failed="more">
                <IndexNotice onRetry={() => void read(filterOf(selected), pair, next)} />
              </div>
            )}
            {next && (
              <div className={CARD_INSET_START}>
                <button
                  type="button"
                  onClick={() => void read(filterOf(selected), pair, next)}
                  disabled={loading != null}
                  className="inline-flex h-8 items-center rounded-full border border-teal-500/60 px-3 text-xs font-semibold text-teal-600 transition-colors hover:bg-teal-500/10 disabled:opacity-50 dark:text-teal-400"
                  data-cow-more=""
                >
                  {loading === "more" ? "Reading…" : `Show ${PAGE} more`}
                </button>
              </div>
            )}
          </section>
        </SectionSidebar>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
