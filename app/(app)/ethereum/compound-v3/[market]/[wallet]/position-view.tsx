"use client";

// Compound V3 (Comet) position detail — the addressable per-(market, wallet)
// deep view. Comet is siloed per base asset (cUSDCv3 / cWETHv3 / cUSDTv3 are
// separate contracts, each with its own shared health), and a wallet holds AT
// MOST ONE position per market — so (market, wallet) is the clean unit for
// "this position," the same shape Aave V4 uses for its spokes. The wallet's
// other markets live on the listing-filtered view at /compound?q=<wallet> —
// that page is the market chooser.
//
// Every value below is chain-direct or chain-derived: position state + timeline
// replayed from the captured Comet events, and the risk surfaces (health factor,
// runway, borrow capacity, market rates, the position narration) read live from
// the market's Comet contract via /api/chain/compound/position (balanceOf /
// collateralBalanceOf / getAssetInfo / getPrice — plus the contract's OWN
// isBorrowCollateralized / isLiquidatable verdicts, verified against the derived
// arithmetic by scripts/verify-compound-v3-chain.mjs). The Lifetime flows panel
// replays the position's whole history (lib/compound/flows.ts), each flow at
// Comet's own oracle price at its block. The page's parts are drawn by
// components/protocol/compound/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { startLiveRead } from "@/lib/shared/live-read";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import Link from "next/link";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCompoundEvent } from "@/lib/shared/types/event-shape";
import { fetchCompoundPositions } from "@/lib/api/fetch-compound-positions";
import type { CompoundPositionSummary } from "@/lib/sources/api/compound-positions";
import {
  fetchCompoundTimeline,
  fetchCompoundGroupedTimeline,
  type CompoundGroupedTimelineResult,
} from "@/lib/api/fetch-compound-timeline";
import {
  fetchCompoundPosition,
  scaleCompoundChainBalance,
  type CompoundMarketChainResponse,
} from "@/lib/api/fetch-compound-position";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { useParams } from "next/navigation";
import { IndexNotice } from "@/components/shared/index-notice";
import { interleaveRowPlan, servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import type { CompoundBoxFilter } from "@/lib/compound-v3/rail-one-map";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { previousEventById, previousEventByTx } from "@/lib/compound/row-facts";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { cometPriceProv } from "@/lib/compound/event-provenance";
import { useWalletContext } from "@/components/nav/wallet-context";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { shortAddr } from "@/lib/shared/format-event";
import { marketOf } from "@/lib/compound/asset-catalog";
import { viewFromSummary, type CompoundPositionView } from "@/components/protocol/compound/compound-position-card";
import { CompoundAccountNotice } from "@/components/protocol/compound/compound-account-notice";
import { CompoundFirstView, CompoundHeadingMenuRows } from "@/components/protocol/compound/compound-first-view";
import { CompoundV3PositionPage } from "@/components/protocol/compound/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { CompoundLiveRead } from "@/components/protocol/compound/compound-risk-slot";
import { useCompoundFlows, type CompoundFixturePrices } from "@/hooks/useCompoundFlows";
import type { CompoundLive } from "@/lib/compound/flows";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { compoundExports } from "@/components/protocol/compound/compound-export-menu";
import { COMPOUND_V3_TERMS } from "@/lib/compound/product";
import { compoundV3Trail } from "@/components/protocol/compound/compound-v3-trail";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

/** The account with its balance from the live Comet read, where that has
 *  landed: every figure of the overview is then of one block (interest ticks
 *  between two reads). */
function withLiveBalance(
  indexView: CompoundPositionView,
  chain: CompoundMarketChainResponse | null,
): CompoundPositionView {
  if (!chain || chain.chainStale || indexView.status !== "open") return indexView;
  const borrowRaw = BigInt(chain.borrowBalanceRaw || "0");
  const supplyRaw = BigInt(chain.supplyBalanceRaw || "0");
  const borrowing = borrowRaw > BigInt(0);
  const raw = borrowing ? borrowRaw : supplyRaw;
  const amount = scaleCompoundChainBalance(raw.toString(), chain.baseDecimals);
  return {
    ...indexView,
    current: {
      amount: borrowing ? -amount : amount,
      amountRaw: borrowing ? `-${raw.toString()}` : raw.toString(),
      side: borrowing ? "borrow" : raw > BigInt(0) ? "lend" : "flat",
      block: chain.blockNumber,
    },
  };
}

interface CompoundPositionViewProps {
  /** Already lower-cased and address-shaped — the server route turned anything
   *  else away with a 404 before this component existed. */
  wallet: string;
  /** The Comet slug, lower-cased. Deliberately NOT gated against the catalog:
   *  `marketOf` synthesises an entry for a slug it has not seen so a
   *  newly-captured market never crashes the UI, and a 404 here would take that
   *  back. */
  market: string;
  initialPosition: CompoundPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — an account with no captured events on this Comet — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events. */
  initialGrouped: CompoundGroupedTimelineResult | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A one map line's filter (`?box=<selection>&by=<address>`, ui-jobs
   *  998): the line's transactions, resolved on the server from the map's
   *  answer. */
  boxFilter?: CompoundBoxFilter | null;
  /** The query named a line's filter: the page reads the flat history. */
  boxAsked?: boolean;
  /** A page fixture's live Comet read (`?fixture=`), in place of the client's;
   *  null where the fixture has none. */
  fixtureChain?: CompoundMarketChainResponse | null;
  /** The same fixture's oracle prices. */
  fixturePrices?: CompoundFixturePrices;
}

export default function CompoundPositionView({
  wallet,
  market,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPositionsFailed = false,
  boxFilter = null,
  boxAsked = false,
  fixtureChain,
  fixturePrices,
}: CompoundPositionViewProps) {
  const marketLabel = marketOf(market).label;
  // The event route draws the heading and the event's card in page mode with
  // the shared column.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  // Seeded by leg. The timeline is keyed on its events; the row on the
  // timeline too, since an account this Comet has never seen is a real answer
  // the server can seed (`initialPosition` null), unless the server's
  // positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  // The wallet's other positions = the listing filtered to this wallet. The
  // listing's free-text search decodes from the `q` param (BaseListFilters.q →
  // decodeListFilters), so `?q=<wallet>` is what actually pre-fills the search
  // and filters the rows — and it trips the listing's onFilters wallet-pill
  // dispatch. (The listing has no `wallet`/`ownerAddress` param.)
  const walletFilterHref = `/ethereum/compound-v3?q=${wallet}`;

  const [view, setView] = useState<CompoundPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The same history as ROWS (decision 0019's evening amendment): the index
  // groups this family, because every row carries its own replayed base and
  // collateral, so a folder leaves nothing here to reconstruct. The grouped
  // answer REPLACES the flat window, and the two move together.
  const [groupedTail, setGroupedTail] = useState<CompoundGroupedTimelineResult | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a position that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a position that does not — the great
  // majority of the index's Comet positions — `cutoffBlock` comes back null, no
  // second request is made and the page is byte-for-byte what it was.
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
  const [chain, setChain] = useState<CompoundMarketChainResponse | null>(fixtureChain ?? null);
  // A page fixture's read stands in for the live one, answered.
  const fixtured = fixtureChain !== undefined;
  const [chainSettled, setChainSettled] = useState(fixtured);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  // Surface the wallet in the header pill (the Aave V4 treatment), so the nav
  // chrome reads the same on the detail page as on the wallet-filtered chooser.
  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!/^0x[a-f0-9]{40}$/.test(wallet ?? "")) return;
    setWallets([wallet], { [wallet]: null });
  }, [wallet, setWallets]);

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A retry
  // (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!wallet || !market) return;
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      // The same choice the server half made: ONE timeline read, in the
      // shape the URL asked for.
      const asked = servedFoldersEnabled() && !boxAsked;
      // Both scoped to the one market — the backend filters on `market`, so
      // the position list is 0-or-1 row and the timeline is this market only.
      const got = await readTailLegs(need.current, {
        positions: () => fetchCompoundPositions({ wallet, market, limit: 1 }),
        timeline: async () => {
          const [flat, grouped] = await Promise.all([
            asked ? null : fetchCompoundTimeline(wallet, { market, recent: TIMELINE_WINDOW_ROWS }),
            asked ? fetchCompoundGroupedTimeline(wallet, market) : null,
          ]);
          return { flat, grouped };
        },
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) setView(got.positions.data[0] ? viewFromSummary(got.positions.data[0]) : null);
      if (got.timeline) {
        const { grouped } = got.timeline;
        const tData = grouped ?? got.timeline.flat;
        setEvents(tData?.events ?? []);
        setCutoffBlock(tData?.cutoffBlock ?? null);
        setGroupedTail(grouped);
      }
      if (got.errors.length) {
        console.error("compound-v3 position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet, market, tailTry, boxAsked]);

  // The opening balance — the second of the windowed page's two requests, and
  // deliberately not merged into the first: the rows land and the list is
  // readable while this is in flight, and every whole-history figure declares
  // itself unknown until it arrives rather than stating the window's arithmetic
  // as a lifetime. A failure is a stated failure for the same reason.
  useEffect(() => {
    // A seeded opening balance is already the answer — re-requesting it would
    // blank the whole-history figures for a round trip and put them back
    // unchanged. Only a server-side failure leaves it null with a cutoff block
    // set, which is exactly the case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/compound/timeline/summary",
      // A Comet position is (market, wallet) and the summary route requires
      // both: an all-markets opening balance attached to one market's rows
      // would be a wrong number rather than a partial one.
      params: { wallet, market },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet, market, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live Comet read (health / capacity / rates) for this market, off the
  // critical path (lib/shared/live-read.ts): its wait ends on an answer, on a
  // stale one and on a throw, and the figures it feeds then draw a dash while
  // the index-derived layer still renders.
  useEffect(() => {
    if (!wallet || !market || fixtured) return;
    setChain(null);
    setChainSettled(false);
    return startLiveRead(() => fetchCompoundPosition({ wallet, market }), {
      answer: setChain,
      settled: () => setChainSettled(true),
    });
  }, [wallet, market, fixtured]);
  const live: CompoundLiveRead = chain ?? (chainSettled ? "failed" : null);

  const compoundEvents = useMemo(() => events.filter(isCompoundEvent), [events]);
  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename. The same narrowing the page applies to its
  // own events applies here, so the spreadsheet and the timeline agree.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchCompoundTimeline(wallet, { market });
    const served = res.events ?? [];
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served.filter(isCompoundEvent),
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [wallet, market]);

  // The tx-sibling seam: each card reaches its same-tx peers so an AbsorbCollateral
  // leg can cross-reference the AbsorbDebt narrator (the whole-account absorption).
  const siblingsByTx = useMemo(() => groupEventsByTx(compoundEvents), [compoundEvents]);
  // Each row's previous row in this market: the interest line's yearly rate
  // and the absorb's "what moved" read from them.
  const previousById = useMemo(() => previousEventById(compoundEvents), [compoundEvents]);
  const previousByTx = useMemo(() => previousEventByTx(compoundEvents), [compoundEvents]);
  // The served list as ROWS, from the same answer as `compoundEvents`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, compoundEvents) : undefined),
    [groupedTail, compoundEvents],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  // A one map line's filter (ui-jobs 998): the other rows hide after
  // numbering, as on the Aave V3 wallet page.
  const lineFilter = useRailRouteFilter(compoundEvents, boxFilter?.txs, ["box", "by", "fixture"]);
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    hideIds: lineFilter.hideIds,
    onClearHideIds: lineFilter.clear,
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: compoundEvents,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isCompoundEvent,
    readGrouped: (span, signal) => fetchCompoundGroupedTimeline(wallet, market, { span, signal }),
    readFlat: (span) => fetchCompoundTimeline(wallet, { market, span }),
    folderPath: "/api/compound/timeline/folder",
    folderParams: { wallet, market },
    storageKey: `compound-${market}-${wallet}`,
    protocolKey: "compound",
  });

  // The Lifetime flows panel replays the position's whole history
  // (lib/compound/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read the row ceiling cut
  // short is a failed read.
  const flowWhole = historyWindow.state === "whole" && !servedFolders?.length;
  const flowLive = useMemo<CompoundLive | null>(() => {
    if (!chain || chain.chainStale || !view || view.status !== "open") return null;
    const supply = scaleCompoundChainBalance(chain.supplyBalanceRaw || "0", chain.baseDecimals);
    const borrow = scaleCompoundChainBalance(chain.borrowBalanceRaw || "0", chain.baseDecimals);
    return {
      base: supply - borrow,
      coll: Object.fromEntries(
        chain.collateral.map((c) => [c.address.toLowerCase(), scaleCompoundChainBalance(c.balanceRaw, c.decimals)]),
      ),
      prices: Object.fromEntries(Object.entries(view.priceByAddress ?? {}).map(([a, p]) => [a.toLowerCase(), p])),
      block: view.priceBlock ?? null,
      supplyApr: chain.supplyApr,
      borrowApr: chain.borrowApr,
    };
  }, [chain, view]);
  const cometMarket = useMemo(() => marketOf(market), [market]);
  const exports = view
    ? compoundExports({
        wallet,
        views: [view],
        chainByMarket: chain ? { [market]: chain } : {},
        events: compoundEvents,
        csvFilename: `compound-${market}-${wallet.slice(0, 10)}-activity.csv`,
        // A folder's members are not in the page's events, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        queued: {
          protocol: "compound-v3",
          params: { wallet, market },
          totalEvents: lifetimeFiguresKnown(historyWindow) ? tl.totalCount : null,
        },
        history: markdownHistoryScope(historyWindow, compoundEvents, servedFolders),
        scopeNote: exportScopeNote(
          historyWindow,
          compoundEvents,
          "this wallet's whole history in this market",
          servedFolders,
        ),
      })
    : null;
  // The health view's reads wait until the reader asks for the liquidation
  // prices (lib/shared/health-read-gate.ts).
  const [levelsAsked, setLevelsAsked] = useState(false);
  const flows = useCompoundFlows({
    wholeEvents: flowWhole ? compoundEvents : null,
    fetchAll: fetchAllHistory,
    deployment: "ethereum",
    market: cometMarket,
    open: view?.status === "open",
    live: flowLive,
    chain,
    chartsShown: levelsAsked,
    fixturePrices,
  });
  // The reads are in once the replay carries their view, or says they gave
  // none; an account that never held collateral asks for none.
  const levelsSettled =
    levelsAsked &&
    flows.read !== "reading" &&
    (flows.noReader || flows.timeline?.health != null || flows.timeline?.noLevels === true);
  const levels = useMemo(
    () => ({ asked: levelsAsked, ask: () => setLevelsAsked(true), settled: levelsSettled }),
    [levelsAsked, levelsSettled],
  );
  const cardView = useMemo(() => (view ? withLiveBalance(view, chain) : null), [view, chain]);
  const neighbours = useMemo(
    () => ({ siblings: siblingsByTx, previous: previousById, previousTx: previousByTx, folders: servedFolders }),
    [siblingsByTx, previousById, previousByTx, servedFolders],
  );

  // The top row's price dropdown: the open market's base +
  // held collateral at Comet's own oracle price.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view || view.status !== "open") return [];
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    const assets = [
      { symbol: view.base.symbol, address: view.base.address },
      ...view.collateral.filter((c) => c.amount > 0).map((c) => ({ symbol: c.symbol, address: c.address })),
    ];
    for (const a of assets) {
      if (!a.address) continue;
      const addr = a.address.toLowerCase();
      if (seen.has(addr)) continue;
      seen.add(addr);
      const p = view.priceByAddress?.[addr];
      if (typeof p === "number" && p > 0)
        out.push({
          symbol: a.symbol,
          address: a.address,
          price: p,
          info: cometPriceProv(a.symbol, { comet: view.comet, marketLabel: view.marketLabel }),
        });
    }
    return out;
  }, [view]);

  const noun = POSITION_NOUN.compound;
  const named = { noun, id: wallet, market: marketLabel };
  const identityText = () => positionTitle("Compound V3", named);
  const name = positionName(named).text;
  const closed = view ? view.status !== "open" : undefined;
  const topRow = (
    <DetailTopRow
      closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
      session="compound"
      wallet={wallet}
      owner={{ wallet, trail: compoundV3Trail(wallet) }}
      assets={stripAssets}
      pricesSubject={COMPOUND_V3_TERMS.position.one}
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
  // positions read that answered with no row.
  if (!view && positionsLeg === "ready")
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={() => setTailTry((n) => n + 1)} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(wallet)}</span> has no {marketLabel} position
          </p>
          <p className="text-sm text-rb-500">
            <Link href={walletFilterHref} className={FOOT_LINK}>
              See this wallet&rsquo;s other positions
            </Link>
          </p>
        </div>
      ),
    );
  return (
    <CompoundV3PositionPage
      wallet={wallet}
      market={cometMarket}
      heading={topRow}
      overview={
        cardView ? (
          <CompoundFirstView
            v={cardView}
            live={live}
            flows={flows}
            priceAssets={stripAssets}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <CompoundHeadingMenuRows
                      v={cardView}
                      flows={flows}
                      noun={noun}
                      wallet={wallet}
                      pagePath={`/ethereum/compound-v3/${market}/${wallet}`}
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
      positionNotice={cardView && <CompoundAccountNotice view={cardView} live={live} />}
      onEventPage={onEventPage}
      neighbours={neighbours}
      read={view != null}
      flows={flows}
      levels={levels}
      tl={tl}
      closed={closed}
      segments={segments}
      readFolderMembers={readFolderMembers}
      emptyLabel={tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined}
      notice={
        lineFilter.clear && boxFilter ? (
          <RailRouteFilterNotice
            shown={lineFilter.shown}
            total={lineFilter.total}
            route={boxFilter.route}
            onWords={boxFilter.onWords}
            mapName={boxFilter.mapName}
            anatomy="L13·compound-v3"
            onClear={lineFilter.clear}
          />
        ) : undefined
      }
    />
  );
}
