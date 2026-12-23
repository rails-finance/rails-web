"use client";

// Compound V2 position detail: one account across the Comptroller's markets.
// Every value is chain-direct or chain-derived: position state and timeline
// replayed from the captured cToken events, and the risk figures (the share of
// the liquidation line, the account liquidity, the rates, the notice) read live
// from the protocol's own contracts via /api/chain/compound-v2/position:
// per-market balances and borrowBalanceStored, the Comptroller's oracle prices
// and collateral factors, and its getAccountLiquidity verdict. The tuple
// (liquidity, shortfall) is the chain fact; the ratio beside it is a labelled
// replica. One read covers the account's twenty markets, off the critical path:
// the overview and the timeline draw from the index first, and the debts
// upgrade from the last event's emitted accountBorrows to the live
// borrowBalanceStored where it lands (each row's `live` flag carries the basis
// into the receipts). The page's parts are drawn by
// components/protocol/compound-v2/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { startLiveRead } from "@/lib/shared/live-read";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCompoundV2Event } from "@/lib/shared/types/event-shape";
import { fetchCompoundV2Positions } from "@/lib/api/fetch-compound-v2-positions";
import type { CompoundV2PositionSummary } from "@/lib/sources/api/compound-v2-positions";
import {
  fetchCompoundV2Timeline,
  fetchCompoundV2GroupedTimeline,
  type CompoundV2GroupedTimelineResult,
} from "@/lib/api/fetch-compound-v2-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fetchCompoundV2ChainPosition, type CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";
import Link from "next/link";
import { useParams } from "next/navigation";
import { IndexNotice } from "@/components/shared/index-notice";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { interleaveRowPlan, servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import {
  viewFromSummary,
  type CompoundV2PositionView,
} from "@/components/protocol/compound-v2/compound-v2-position-card";
import { CompoundV2AccountNotice } from "@/components/protocol/compound-v2/compound-v2-account-notice";
import {
  CompoundV2FirstView,
  CompoundV2HeadingMenuRows,
} from "@/components/protocol/compound-v2/compound-v2-first-view";
import { CompoundV2PositionPage } from "@/components/protocol/compound-v2/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { shortAddr } from "@/lib/shared/format-event";
import type { CompoundV2LiveRead } from "@/components/protocol/compound-v2/compound-v2-risk-slot";
import { compoundV2Exports } from "@/components/protocol/compound-v2/compound-v2-export-menu";
import { compoundV2LifetimeWithOpening, computeCompoundV2CardCaptions } from "@/lib/compound-v2/economics";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { useCompoundV2Flows, type CompoundV2FixturePrices } from "@/hooks/useCompoundV2Flows";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { compoundV2PriceProv } from "@/lib/compound-v2/event-provenance";
import { externalActor } from "@/lib/shared/external-actor";
import { liquidationStories } from "@/lib/shared/ctoken-liquidation-story";
import { balancePeaks, withBalancePeaks } from "@/lib/shared/ctoken-peaks";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

interface CompoundV2PositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  wallet: string;
  initialPosition: CompoundV2PositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — an account with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events, and its folders carry the
   *  arithmetic the whole-history reductions read. */
  initialGrouped: CompoundV2GroupedTimelineResult | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live account read (`?fixture=`), in place of the
   *  client's; null where the fixture has none. */
  fixtureChain?: CompoundV2ChainResponse | null;
  /** The same fixture's oracle prices. */
  fixturePrices?: CompoundV2FixturePrices;
}

export default function CompoundV2PositionView({
  wallet,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPositionsFailed = false,
  fixtureChain,
  fixturePrices,
}: CompoundV2PositionViewProps) {
  // Seeded by leg. The timeline is keyed on its events; the row on the
  // timeline too, since an account Compound V2 has never seen is a real answer
  // the server can seed (`initialPosition` null), unless the server's
  // positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  // The event route draws the heading and the event's card in page mode with
  // the shared column.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const [view, setView] = useState<CompoundV2PositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The same history as ROWS (decision 0019's evening amendment): the index
  // groups this family, because every row carries its own running state, so a
  // folder standing for a hundred rows leaves nothing here to reconstruct. The
  // grouped answer REPLACES the flat window: `events` holds its ungrouped
  // events and this its row plan and folders, and the two move together.
  const [groupedTail, setGroupedTail] = useState<CompoundV2GroupedTimelineResult | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on an account that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On an account that does not — the
  // overwhelming majority — `cutoffBlock` comes back null, no second request
  // is made and the page is byte-for-byte what it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  // The body waits for the timeline; a row read alone lands in place.
  const [loading, setLoading] = useState(initialEvents == null);
  // The client read of the tail failed too (the server's had already): the
  // history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  const [chain, setChain] = useState<CompoundV2ChainResponse | null>(fixtureChain ?? null);
  // A page fixture's read stands in for the live one, answered.
  const fixtured = fixtureChain !== undefined;
  const [chainSettled, setChainSettled] = useState(fixtured);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A retry
  // (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!wallet) return;
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      // The same choice the server half made (`position-page-data.ts`): ONE
      // timeline read, in the shape the URL asked for.
      const asked = servedFoldersEnabled();
      const got = await readTailLegs(need.current, {
        positions: () => fetchCompoundV2Positions({ wallet, limit: 1 }),
        timeline: async () => {
          const [flat, grouped] = await Promise.all([
            asked ? null : fetchCompoundV2Timeline(wallet, { recent: TIMELINE_WINDOW_ROWS }),
            asked ? fetchCompoundV2GroupedTimeline(wallet) : null,
          ]);
          return { flat, grouped };
        },
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) {
        const summary = got.positions.data[0] ?? null;
        setView(summary ? viewFromSummary(summary) : null);
      }
      if (got.timeline) {
        const { grouped } = got.timeline;
        const tData = grouped ?? got.timeline.flat;
        setEvents(tData?.events ?? []);
        setCutoffBlock(tData?.cutoffBlock ?? null);
        setGroupedTail(grouped);
      }
      if (got.errors.length) {
        console.error("compound-v2 position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet, tailTry]);

  // The opening balance — the second of the windowed page's two requests, and
  // deliberately not merged into the first: the rows land and the list is
  // readable while this is in flight, and every whole-history figure declares
  // itself unknown until it arrives rather than stating the window's
  // arithmetic as a lifetime. A failure is a stated failure for the same
  // reason.
  useEffect(() => {
    // A seeded opening balance is already the answer — only a server-side
    // failure leaves it null with a cutoff block set, which is exactly the
    // case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/compound-v2/timeline/summary",
      params: { wallet },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live per-account read (Comptroller verdict / balances / rates), off
  // the critical path (lib/shared/live-read.ts): its wait ends on an answer,
  // on a stale one and on a throw, and the figures it feeds then draw a dash
  // while the index-derived layer still renders.
  useEffect(() => {
    if (!wallet || fixtured) return;
    setChain(null);
    setChainSettled(false);
    return startLiveRead(() => fetchCompoundV2ChainPosition({ wallet }), {
      answer: setChain,
      settled: () => setChainSettled(true),
    });
  }, [wallet, fixtured]);
  const live: CompoundV2LiveRead = chain ?? (chainSettled ? "failed" : null);

  // Upgrade the debt rows to the live borrowBalanceStored when the chain read
  // landed — the `live` flag routes each row (and the interest split) onto the
  // live-lane provenance. Supplies keep the listing row's chain read (same
  // exchangeRateStored basis).
  const liveView = useMemo<CompoundV2PositionView | null>(() => {
    if (!view || !chain || view.status !== "open") return view;
    return {
      ...view,
      borrows: view.borrows.map((b) => {
        const m = chain.markets.find((x) => x.market === b.market);
        return m && m.borrowUnderlying > 0
          ? { ...b, amount: m.borrowUnderlying, amountRaw: m.borrowBalanceRaw, live: true }
          : b;
      }),
    };
  }, [view, chain]);

  const v2Events = useMemo(() => events.filter(isCompoundV2Event), [events]);
  // The tx-sibling seam: each card reaches its same-tx peers so a seize leg can
  // name the debt market of the liquidation it belongs to.
  const siblingsByTx = useMemo(() => groupEventsByTx(v2Events), [v2Events]);

  // The served list as ROWS, from the same answer as `v2Events`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, v2Events) : undefined),
    [groupedTail, v2Events],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition, which every whole-history reduction
   *  below adds to `opening + events`. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: v2Events,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isCompoundV2Event,
    readGrouped: (span, signal) => fetchCompoundV2GroupedTimeline(wallet, { span, signal }),
    readFlat: (span) => fetchCompoundV2Timeline(wallet, { span }),
    folderPath: "/api/compound-v2/timeline/folder",
    folderParams: { wallet },
    storageKey: `compound-v2-${wallet}`,
    protocolKey: "compound-v2",
  });

  // ⚠️ On a windowed page every lifetime surface must read the MERGED history,
  // not the window's. `lifetimeEvents` is undefined until the opening balance
  // is known, and the reducers treat an absent event list as "no lifetime
  // layer" rather than as an empty one — so the surfaces state nothing while
  // they cannot state the whole, which is the only correct answer between the
  // two requests.
  const lifetimeKnown = lifetimeFiguresKnown(historyWindow);
  const lifetimeEvents = lifetimeKnown ? v2Events : undefined;
  const precomputedLifetime = useMemo(
    () => compoundV2LifetimeWithOpening(v2Events, opening, servedFolders),
    [v2Events, opening, servedFolders],
  );

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchCompoundV2Timeline(wallet);
    const served = (res.events ?? []).filter(isCompoundV2Event);
    // The proxy's page cap, passed through rather than absorbed: a download
    // that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [wallet]);

  // Stat captions (accrued interest, borrow rate) — the event stream feeds the
  // interest splits; the rates ride the listing row's per-market chain read.
  // A card's liquidation stories and a closed card's peaks need every row on
  // the page.
  const wholeRows = historyWindow.state === "whole" && (servedFolders?.length ?? 0) === 0 && v2Events.length > 0;

  // The Lifetime flows panel replays the account's whole history
  // (lib/shared/ctoken-flows.ts): the page's rows where they are all of it,
  // else the flat history read once (the CSV's read); a read the row ceiling
  // cut short is a failed read.
  // The health view's reads wait until the reader asks for the liquidation
  // prices (lib/shared/health-read-gate.ts).
  const [levelsAsked, setLevelsAsked] = useState(false);
  const flows = useCompoundV2Flows({
    wholeEvents: wholeRows ? v2Events : null,
    fetchAll: fetchAllHistory,
    chain,
    todayPrices: view?.priceByMarket,
    fixedPrices: view?.priceFixedByMarket,
    wallet,
    chartsShown: levelsAsked,
    fixturePrices,
  });
  // The reads are in once the replay carries their view, or says they gave none.
  const levelsSettled =
    levelsAsked &&
    flows.read !== "reading" &&
    (flows.noReader || flows.timeline?.health != null || flows.timeline?.noLevels === true);
  const levels = useMemo(
    () => ({ asked: levelsAsked, ask: () => setLevelsAsked(true), settled: levelsSettled }),
    [levelsAsked, levelsSettled],
  );

  // What each liquidation did, and a closed card's peaks as each row's balance
  // before and after it (interest included), where the page holds every row.
  const cardView = useMemo<CompoundV2PositionView | null>(() => {
    if (!liveView) return liveView;
    // Each market's last borrow, repay or liquidation row: the block its
    // emitted debt stands at, named where the live read has not reached it.
    // Only where the page holds every row: a folder or a window can hide the
    // row the debt comes from, and then no block is named.
    const debtBlockByMarket: Record<string, number> = {};
    for (const e of wholeRows ? v2Events : []) {
      const d = e.context.data;
      if (d.side !== "debt" || d.debtAfter == null) continue;
      debtBlockByMarket[d.market] = Math.max(debtBlockByMarket[d.market] ?? 0, e.blockNumber);
    }
    const counted = { ...liveView, eventTotal: lifetimeKnown ? tl.totalCount : undefined, debtBlockByMarket };
    if (!wholeRows) return counted;
    const liquidations = liquidationStories(
      v2Events.map((e) => {
        const d = e.context.data;
        return {
          timestamp: e.timestamp,
          txHash: e.txHash,
          kind: d.eventType === "liquidation" ? "liquidation" : d.eventType === "repay" ? "repay" : "other",
          market: d.market,
          symbol: d.marketSymbol,
          amount: d.assetsDelta != null ? Math.abs(Number(d.assetsDelta)) : undefined,
          debtBefore: d.debtBefore != null ? Number(d.debtBefore) : undefined,
          debtAfter: d.debtAfter != null ? Number(d.debtAfter) : undefined,
          byOwner: externalActor({ txFrom: d.txFrom, poolCaller: d.caller }, e.wallet) == null,
        };
      }),
    );
    if (liveView.status === "open") return { ...counted, liquidations };
    const peaks = balancePeaks(
      v2Events.map((e) => {
        const d = e.context.data;
        return {
          market: d.market,
          decimals: COMPOUND_V2_MARKET_BY_KEY[d.market]?.decimals ?? 18,
          side: d.side,
          supplyBefore: d.supplyBefore,
          supplyAfter: d.supplyAfter,
          debtBefore: d.debtBefore,
          debtAfter: d.debtAfter,
        };
      }),
    );
    return {
      ...counted,
      liquidations,
      peakSupplies: withBalancePeaks(liveView.peakSupplies, peaks, "supply"),
      peakBorrows: withBalancePeaks(liveView.peakBorrows, peaks, "debt"),
    };
  }, [liveView, wholeRows, v2Events, lifetimeKnown, tl.totalCount]);

  const captions = liveView ? computeCompoundV2CardCaptions(liveView, lifetimeEvents, precomputedLifetime) : null;

  // The top row's price dropdown: the on-chain oracle price of each
  // market the account currently touches. Deduped by the underlying token
  // (the two WBTC markets share one asset; cETH keys on its own market).
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view || view.status !== "open") return [];
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const r of [...view.supplies, ...view.borrows]) {
      const cat = COMPOUND_V2_MARKET_BY_KEY[r.market];
      const address = (cat?.underlying ?? cat?.ctoken ?? r.market).toLowerCase();
      if (seen.has(address)) continue;
      seen.add(address);
      const p = view.priceByMarket?.[r.market];
      if (typeof p === "number" && p > 0)
        out.push({
          symbol: r.symbol,
          address,
          price: p,
          info: compoundV2PriceProv(r.symbol, view.priceFixedByMarket?.[r.market] === true, {
            cSymbol: r.cSymbol,
            price: p,
            read: view.marketRead,
          }),
        });
    }
    return out;
  }, [view]);

  const exports = liveView
    ? compoundV2Exports({
        wallet,
        view: liveView,
        chain,
        events: v2Events,
        csvFilename: `compound-v2-${wallet.slice(0, 10)}-activity.csv`,
        // A folder's members are not in the page's events, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        queued: {
          protocol: "compound-v2",
          params: { wallet },
          totalEvents: lifetimeFiguresKnown(historyWindow) ? tl.totalCount : null,
        },
        history: markdownHistoryScope(historyWindow, v2Events, servedFolders),
        scopeNote: exportScopeNote(historyWindow, v2Events, "this wallet's whole history", servedFolders),
      })
    : null;

  const noun = POSITION_NOUN["compound-v2"];
  const named = { noun, id: wallet };
  const identityText = () => positionTitle("Compound V2", named);
  const name = positionName(named).text;
  const closed = liveView ? liveView.status !== "open" : undefined;
  const topRow = (
    <DetailTopRow
      closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
      session="compound-v2"
      wallet={wallet}
      owner={{ wallet }}
      assets={stripAssets}
      closed={closed ?? false}
      tools={false}
      {...(onEventPage ? {} : { showPrices: false, showStamp: false })}
    />
  );
  // A page with no position to draw: its heading over what the reads said.
  const bare = (body: ReactNode) => (
    <div className="space-y-6 py-8">
      {topRow}
      {body}
    </div>
  );

  if (loading) return bare(<DetailBodySkeleton />);
  // The timeline stands under the overview, or under the position's slot while
  // the positions leg is read or failed; the "has no position" line is for a
  // positions read that answered with no row beside an empty timeline.
  if (!liveView && positionsLeg === "ready" && events.length === 0)
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={() => setTailTry((n) => n + 1)} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(wallet)}</span> has no Compound V2 position
          </p>
          <p className="text-sm text-rb-500">
            <Link href="/ethereum/compound-v2" className={FOOT_LINK}>
              Browse Compound V2 positions
            </Link>
          </p>
        </div>
      ),
    );
  return (
    <CompoundV2PositionPage
      wallet={wallet}
      heading={topRow}
      overview={
        cardView ? (
          <CompoundV2FirstView
            v={cardView}
            live={live}
            captions={captions ?? undefined}
            flows={flows}
            priceAssets={stripAssets}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <CompoundV2HeadingMenuRows
                      v={cardView}
                      flows={flows}
                      noun={noun}
                      wallet={wallet}
                      pagePath={`/ethereum/compound-v2/${wallet}`}
                      identityText={identityText}
                      name={name}
                    />
                  ),
                  exports: exports ?? undefined,
                }}
                identityText={identityText}
                name={name}
              />
            }
          />
        ) : (
          <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
        )
      }
      positionNotice={cardView && <CompoundV2AccountNotice view={cardView} live={live} />}
      onEventPage={onEventPage}
      siblings={siblingsByTx}
      read={liveView != null}
      flows={flows}
      levels={levels}
      tl={tl}
      closed={closed}
      segments={segments}
      readFolderMembers={readFolderMembers}
      emptyLabel={tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined}
    />
  );
}
