"use client";

// Morpho position detail — a reference-depth explorer at reference depth: one view,
// the chain's own values.
// Two lanes feed it: the live index (position summary + replayed
// timeline) and the LIVE chain lane (/api/chain/morpho/position — the
// singleton's own slots at head, the market's own oracle and IRM), which powers
// the risk surfaces (narration, HF runway, borrow-capacity strip, market rates)
// and upgrades the current-debt figure to head. Morpho exposes no public
// health getter, so the health surfaces replicate the internal _isHealthy
// arithmetic — verified against mainnet by scripts/verify-morpho-chain.mjs.
// The index follows a position's collateral and borrowing; a supply is read
// from the live chain lane alone.

import { UnseenDebtProvider, unseenDebtOf } from "@/components/shared/unlisted-debt-context";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useMemo, useState } from "react";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMorphoEvent } from "@/lib/shared/types/event-shape";
import { summariseExternalActors, withOpeningActors } from "@/lib/shared/external-actor";
import { morphoAdapterRule } from "@/lib/morpho/adapters";
import { fetchMorphoPositions } from "@/lib/api/fetch-morpho-positions";
import { splitMorphoPositionId } from "@/lib/morpho/position-id";
import {
  morphoLastLifeView,
  morphoLiveEmpty,
  morphoOverviewOf,
  morphoViewEmpty,
  morphoViewFromLive,
} from "@/lib/morpho/overview-state";
import type { MorphoPositionSummary } from "@/lib/sources/api/morpho-positions";
import {
  fetchMorphoTimeline,
  fetchMorphoGroupedTimeline,
  type MorphoGroupedTimelineResult,
} from "@/lib/api/fetch-morpho-timeline";
import { useLivePosition } from "@/hooks/useLivePosition";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import { usePositionTail } from "@/hooks/usePositionTail";
import {
  scaleBaseUnits,
  TIMELINE_WINDOW_ROWS,
  type TimelineOpeningBalance,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope, markdownPreviousOf } from "@/lib/shared/markdown-history";
import { fetchMorphoPosition, type MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { interleaveRowPlan } from "@/lib/shared/timeline-folder";
import { withFolderActors } from "@/lib/shared/timeline-folder-reductions";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { closingPricesAt } from "@/lib/shared/closing-prices";
import { morphoTrail } from "@/components/protocol/morpho/morpho-trail";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { oraclePriceProv } from "@/lib/morpho/position-provenance";
import { atBlockOraclePriceProv } from "@/lib/morpho/event-provenance";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { DetailMenu } from "@/components/shared/position-card";
import {
  morphoPagePath,
  viewFromSummary,
  type MorphoPositionView,
} from "@/components/protocol/morpho/morpho-position-card";
import {
  MorphoFirstView,
  morphoUnlistedDebts,
  MorphoHeadingMenuRows,
  MorphoSupplyFirstView,
} from "@/components/protocol/morpho/morpho-first-view";
import { morphoLiveUnreadLine, morphoSupplyEventsLine } from "@/components/protocol/morpho/morpho-position-explanation";
import { MorphoPositionPage } from "@/components/protocol/morpho/position-page";
import { marketLabel } from "@/lib/morpho/asset-catalog";
import { morphoHasDebt } from "@/lib/morpho/position-legs";
import { morphoRisk, useMorphoFlows } from "@/hooks/useMorphoFlows";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { lltvTag, positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { morphoExports } from "@/components/protocol/morpho/morpho-export-menu";
import { heldMorphoAtBlock } from "@/hooks/useMorphoAtBlock";
import { tellMorphoEvent } from "@/lib/morpho/export-events";
import { morphoNeighbours } from "@/lib/morpho/timeline-neighbours";
import { heldTimeline, readExportPage } from "@/lib/shared/export-page";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside what it composes (DetailTopRow, MorphoFirstView and MorphoPositionPage's parts), which hold the receipts scopes";

interface MorphoPositionViewProps {
  /** `<marketId>-<user>`, as it appears in the URL. */
  positionId: string;
  initialPosition: MorphoPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a (market, user) pair with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events, and its folders carry the
   *  arithmetic the whole-history reductions read. */
  initialGrouped: MorphoGroupedTimelineResult | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's reads (`?fixture=`) in place of the live chain read and
   *  the oracle's day prices; the page then reads nothing live. */
  fixture?: { chain: MorphoChainPositionResponse | null; prices: [number, number][] };
  /** The market's oracle from the census; null for a market made since, whose
   *  oracle the live read gives. */
  marketOracle: string | null;
}

export default function MorphoPositionView({
  positionId,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPositionsFailed = false,
  fixture,
  marketOracle,
}: MorphoPositionViewProps) {
  const [view, setView] = useState<MorphoPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const {
    chain,
    settled: chainSettled,
    again: readChainAgain,
  } = useLivePosition<MorphoChainPositionResponse>({
    position: positionId,
    fixture: fixture ? (fixture.chain ?? null) : undefined,
    read: async () => {
      const { market, user } = splitMorphoPositionId(positionId);
      if (!market || !user) throw new Error("not a market and a wallet");
      return fetchMorphoPosition({ market, user });
    },
  });

  const { events, cutoffBlock, groupedTail, loading, positionsLeg, tailFailed, retryTail } = usePositionTail({
    name: "morpho",
    position: positionId,
    seeded: {
      events: initialEvents,
      cutoffBlock: initialCutoffBlock,
      grouped: initialGrouped,
      positionsFailed: initialPositionsFailed,
    },
    positions: () => {
      const { market, user } = splitMorphoPositionId(positionId);
      return fetchMorphoPositions({ market, user, limit: 1 });
    },
    onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
    flat: () => fetchMorphoTimeline(positionId, { recent: TIMELINE_WINDOW_ROWS }),
    grouped: () => fetchMorphoGroupedTimeline(positionId),
  });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/morpho/timeline/summary",
    params: { positionId },
  });

  const morphoEvents = useMemo(() => events.filter(isMorphoEvent), [events]);
  // The served list as ROWS, from the same answer as `morphoEvents`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, morphoEvents) : undefined),
    [groupedTail, morphoEvents],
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
    events: morphoEvents,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isMorphoEvent,
    readGrouped: (span, signal) => fetchMorphoGroupedTimeline(positionId, { span, signal }),
    readFlat: (span) => fetchMorphoTimeline(positionId, { span }),
    folderPath: `/api/morpho/position/${encodeURIComponent(positionId)}/timeline/folder`,
    folderParams: {},
    storageKey: `morpho-${positionId}`,
    protocolKey: "morpho",
  });

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchMorphoTimeline(positionId);
    const served = (res.events ?? []).filter(isMorphoEvent);
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [positionId]);

  // Who executed this position's events — the SAME externalActor() verdict each
  // event card renders on its spine, reduced over the whole history so the
  // Explanation can state it once. Derived from the events already on the page;
  // no new field on the position response.
  const externalActivity = useMemo(
    () =>
      summariseExternalActors(
        morphoEvents.map((e) => ({
          txFrom: e.context.data.txFrom,
          poolCaller: e.context.data.caller,
          action: e.context.data.eventType,
          wallet: e.wallet,
        })),
        morphoAdapterRule(MAINNET_CHAIN_ID),
      ),
    [morphoEvents],
  );

  // On a windowed page the opening balance's own split is added: rails-server
  // reconstructs the same two-fact verdict from the base tables (liquidation
  // excluded, exactly as the rows exclude it), so both halves judge on the
  // same fact and never count one event twice.
  //
  // The folders add theirs the same way: rails-server judges a member by the
  // route's own two-fact verdict, liquidations excluded.
  const externalActivityWithOpening = useMemo(() => {
    const withOpening = withOpeningActors(externalActivity, opening?.actors, opening?.totalEvents ?? 0);
    return servedFolders && servedFolders.length > 0 ? withFolderActors(withOpening, servedFolders) : withOpening;
  }, [externalActivity, opening, servedFolders]);

  // The liquidations in the whole history: the loaded rows plus the members
  // of any served liquidation folder.
  const liquidationCount = useMemo(
    () =>
      morphoEvents.filter((e) => e.context.data.eventType === "liquidation").length +
      (servedFolders ?? []).reduce((n, f) => n + (f.counts.find((c) => c.key === "liquidation")?.count ?? 0), 0),
    [morphoEvents, servedFolders],
  );

  // Upgrade the card's current-debt figure to the live head read when the chain
  // lane agrees with the index wei-exact on borrow shares (the verified normal
  // case — scripts/verify-morpho-chain.mjs) — the same toAssetsUp conversion,
  // fresher operands (interest accrued to head in view). On any disagreement
  // the backend pairing stays untouched.
  // A terminal card's peak debt: the highest debt OWED at any event, before
  // or after it (the share-derived figure each event shows, interest
  // included), where the page holds the whole history; the index's principal
  // peak stands otherwise. A liquidation run only lowers the debt, so its
  // highest is the debt going into it (the folder's `stateBefore`); a run of
  // the owner's own events can peak inside, and the principal peak stands.
  const peakDebtOwed = useMemo(() => {
    if (historyWindow.state !== "whole") return undefined;
    let peak = 0;
    for (const e of morphoEvents) {
      const after = Number(e.context.data.debtAfter);
      if (!Number.isFinite(after)) return undefined;
      const before = e.context.data.debtBefore != null ? Number(e.context.data.debtBefore) : 0;
      peak = Math.max(peak, after, Number.isFinite(before) ? before : 0);
    }
    for (const f of servedFolders ?? []) {
      if (f.kind !== "liquidation") return undefined;
      const decimals = f.legs.find((l) => l.asset === "loan")?.decimals;
      const before = f.stateBefore?.debt;
      if (decimals == null || before == null) return undefined;
      const d = scaleBaseUnits(before, decimals);
      if (d == null) return undefined;
      if (d > peak) peak = d;
    }
    return peak > 0 ? peak : undefined;
  }, [historyWindow, servedFolders, morphoEvents]);

  const indexView = useMemo(() => {
    if (view && (view.status !== "open" || morphoViewEmpty(view)))
      return peakDebtOwed != null ? { ...view, peakDebtOwed } : view;
    if (!view || !chain || view.status !== "open") return view;
    if (chain.borrowSharesRaw !== view.borrowSharesRaw || chain.currentDebt <= 0) return view;
    return {
      ...view,
      borrowApr: chain.borrowApr,
      currentDebt: {
        amount: chain.currentDebt,
        accruedAmount: Math.max(0, chain.currentDebt - view.borrowed),
        totalBorrowAssets: chain.totalBorrowAssetsRaw,
        totalBorrowShares: chain.totalBorrowSharesRaw,
      },
    };
  }, [view, chain, peakDebtOwed]);
  // The index files a position by its borrowing; what it holds now, a supply
  // included, is the live read's (lib/morpho/overview-state.ts).
  const newestBlock = useMemo(() => {
    const blocks = [...morphoEvents.map((e) => e.blockNumber), ...(servedFolders ?? []).map((f) => f.lastBlock)];
    return blocks.length > 0 ? blocks.reduce((a, b) => Math.max(a, b)) : null;
  }, [morphoEvents, servedFolders]);
  // With no row, the read says a position is there only once the index has
  // answered that it holds none.
  const drawn =
    view || (positionsLeg === "ready" && !tailFailed)
      ? morphoOverviewOf({
          status: view?.status ?? null,
          live: chain,
          newestBlock,
          rowEmpty: view != null && morphoViewEmpty(view),
        })
      : null;
  const supplyOnly = drawn === "supply" ? chain : null;
  // The live read finds a borrower the index has closed or not listed, or
  // nothing where the index has one open.
  const liveEmpty = morphoLiveEmpty({ status: view?.status ?? null, live: chain, newestBlock });
  // The index's row owes; one that does not trails a read that finds a debt.
  const indexOwes = view?.status === "open" && morphoHasDebt(view.borrowSharesRaw);
  const debtUnlisted =
    drawn === "borrow" &&
    view?.status === "open" &&
    !indexOwes &&
    chain != null &&
    !chain.chainStale &&
    morphoHasDebt(chain.borrowSharesRaw) &&
    (newestBlock == null || chain.blockNumber >= newestBlock);
  const indexBehind =
    liveEmpty || debtUnlisted || (drawn === "borrow" && view?.status !== "open" && view?.status !== "unread");
  // The position's stamp follows the singleton's read once its figures stand on it.
  const liveRead = useMemo(
    () =>
      supplyOnly
        ? readOfHeadAnswer(supplyOnly)
        : chain && (indexBehind || (view?.status === "open" && indexView !== view))
          ? readOfHeadAnswer(chain)
          : null,
    [supplyOnly, indexView, indexBehind, view, chain],
  );
  useReportPositionRead(liveRead);

  // The Lifetime flows panel replays the position's whole history
  // (lib/morpho/flows.ts): the page's rows where they are all of it, else the
  // flat history read once (the CSV's read); a read the row ceiling cut short
  // is a failed read.
  const flowWhole = historyWindow.state === "whole" && !servedFolders?.length;
  const flowLive = useMemo(
    () =>
      chain && !chain.chainStale
        ? {
            price: chain.oraclePrice > 0 ? chain.oraclePrice : null,
            coll: chain.collateral,
            debt: chain.currentDebt,
            supply: chain.currentSupply,
            borrowApr: chain.borrowApr,
          }
        : null,
    [chain],
  );
  const flowOracle = marketOracle ?? chain?.oracle ?? null;
  // Until the position's tokens are in, its series is not known and nothing is
  // asked: the chain would answer for days the store may hold.
  const flowSeries =
    !view && positionsLeg !== "ready"
      ? "reading"
      : view?.collateralToken && view.loanToken
        ? flowOracle
          ? { oracle: flowOracle, collateral: view.collateralToken, loan: view.loanToken }
          : chainSettled
            ? "unread"
            : "reading"
        : undefined;
  const flows = useMorphoFlows({
    wholeEvents: flowWhole ? morphoEvents : null,
    fetchAll: fetchAllHistory,
    marketId: splitMorphoPositionId(positionId).market,
    chainId: MAINNET_CHAIN_ID,
    loanSymbol: view && !view.loanDecimalsUnread ? view.loanSymbol : null,
    collSymbol: view && !view.collateralDecimalsUnread ? view.collateralSymbol : null,
    loanAddress: view?.loanToken ?? null,
    collAddress: view?.collateralToken ?? null,
    lltv: view?.lltv ?? null,
    open: view?.status === "open",
    live: flowLive,
    liveSettled: chainSettled,
    risk: morphoRisk(chain && !chain.chainStale ? chain : null),
    series: flowSeries,
    seriesAgain: readChainAgain,
    fixturePrices: fixture?.prices,
  });

  const liveView = useMemo(() => {
    if (indexBehind && chain) return morphoViewFromLive(chain, positionId, view);
    return indexView && morphoLastLifeView(indexView, flows.life);
  }, [indexBehind, chain, positionId, view, indexView, flows.life]);

  // The top row's price dropdown. Morpho Blue runs no USD oracle: a market's
  // oracle prices the collateral in that market's own loan token, which is the
  // space the liquidation engine judges in, so that is what the collateral row
  // carries. The loan token is the unit it is quoted in and has no price of its
  // own, so its row names the asset and stops there.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    const v = liveView ?? supplyOnly;
    if (!v) return [];
    const out: LatestPriceAsset[] = [];
    if (v.collateralSymbol) {
      const oracle = chain && !chain.chainStale && chain.oraclePrice > 0 ? chain.oraclePrice : undefined;
      out.push({
        symbol: v.collateralSymbol,
        address: v.collateralToken,
        price: oracle,
        unit: oracle ? v.loanSymbol : undefined,
        label: `${v.collateralSymbol} in ${v.loanSymbol} (the market's oracle)`,
        info:
          oracle && chain
            ? oraclePriceProv(
                {
                  collSym: v.collateralSymbol,
                  loanSym: v.loanSymbol,
                  oracle: chain.oracle,
                  block: chain.blockNumber,
                  lane: "GET /api/chain/morpho/position",
                },
                { marketId: splitMorphoPositionId(positionId).market },
              )
            : undefined,
      });
    }
    out.push({ symbol: v.loanSymbol, address: v.loanToken, label: `${v.loanSymbol}, the market's loan asset` });
    return out;
  }, [liveView, supplyOnly, chain, positionId]);

  // A closed position's prices: the market oracle at the closing block, which
  // the index carries on liquidation rows only. A position its owner closed
  // has no read there, and the dropdown is left out.
  const closing = useMemo(() => {
    const v = liveView;
    if (!v || supplyOnly || v.status === "open" || !v.collateralSymbol) return undefined;
    const collateralSymbol = v.collateralSymbol;
    return closingPricesAt(morphoEvents, (row) => {
      const price = row.context.data.oraclePriceAtBlock?.loanPerCollateral;
      if (price == null || !(price > 0)) return undefined;
      return [
        {
          symbol: collateralSymbol,
          address: v.collateralToken,
          price,
          unit: v.loanSymbol,
          label: `${collateralSymbol} in ${v.loanSymbol} (the market's oracle)`,
          info: atBlockOraclePriceProv(
            collateralSymbol,
            v.loanSymbol,
            { txHash: row.txHash, blockNumber: row.blockNumber, marketId: splitMorphoPositionId(positionId).market },
            price,
          ),
        },
        { symbol: v.loanSymbol, address: v.loanToken, label: `${v.loanSymbol}, the market's loan asset` },
      ];
    });
  }, [liveView, supplyOnly, morphoEvents, positionId]);

  const exportScope = markdownHistoryScope(historyWindow, morphoEvents, servedFolders);
  // The heading menu's export shapes; none while the index misses the events
  // that opened or emptied the position.
  const exports =
    liveView && !indexBehind
      ? morphoExports({
          view: liveView,
          whole: indexView,
          chain,
          suppliesOnly: supplyOnly != null,
          events: morphoEvents,
          csvFilename: `morpho-${positionId.slice(0, 10)}-activity.csv`,
          // A folder's members are not in `morphoEvents`, so a grouped page
          // reads the whole history for the CSV as a windowed one does.
          fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
          history: exportScope,
          page: () =>
            readExportPage(
              heldTimeline(morphoEvents, exportScope),
              tellMorphoEvent({
                marketAt: (block) =>
                  heldMorphoAtBlock(splitMorphoPositionId(positionId).market, block, MAINNET_CHAIN_ID),
                neighbours: morphoNeighbours(morphoEvents, servedFolders),
                previousOf: markdownPreviousOf(morphoEvents, exportScope),
                unlisted: unseenDebtOf(unlisted, "position"),
              }),
            ),
          scopeNote: exportScopeNote(historyWindow, morphoEvents, "this position's whole history", servedFolders),
        })
      : null;

  const owner = liveView?.owner ?? supplyOnly?.user;
  const closed = liveView != null && !supplyOnly && liveView.status !== "open";
  const noun = POSITION_NOUN.morpho;
  const { market: marketId, user } = splitMorphoPositionId(positionId);
  const market =
    liveView?.marketLabel ??
    (supplyOnly ? marketLabel(supplyOnly.loanSymbol, supplyOnly.collateralSymbol, supplyOnly.lltv === 0) : undefined);
  const topRow = (
    <DetailTopRow
      session="morpho"
      owner={{
        wallet: owner,
        pending: loading,
        vault: liveView?.vaultOwner,
        // The protocol menu leads with the owner's Morpho map.
        trail: morphoTrail(owner),
        position: { market, id: user, term: lltvTag(liveView?.lltv ?? supplyOnly?.lltv) },
      }}
      assets={stripAssets}
      priceReason={ORACLE_USD_REASON.morpho}
      closed={closed}
      closing={closing}
      // The heading's ⋯ carries the menu.
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );
  if (loading)
    return (
      <div className="py-8 space-y-6">
        {topRow}
        <PositionLoading />
      </div>
    );

  const identityText = () => positionTitle("Morpho Blue", { market, noun, id: user });
  const name = positionName({ market, noun, id: user }).text;
  const menu = (
    <DetailMenu
      pill={{ noun }}
      menu={{
        leading: () => (
          <MorphoHeadingMenuRows
            positionId={positionId}
            marketId={liveView?.marketId ?? supplyOnly?.marketId ?? marketId}
            loanToken={liveView?.loanToken ?? supplyOnly?.loanToken}
            status={supplyOnly ? "open" : (liveView?.status ?? "open")}
            wallet={user}
            pagePath={morphoPagePath("morpho", { positionId, owner: user, marketId })}
            identityText={identityText}
            name={name}
          />
        ),
        exports: exports ?? undefined,
      }}
      identityText={identityText}
      name={name}
    />
  );
  const past = {
    events: morphoEvents,
    folders: servedFolders,
    liquidationCount: historyWindow.state === "whole" ? liquidationCount : undefined,
    life: flows.life,
  };
  const loadedHistory = { events: morphoEvents, folders: servedFolders };
  const unlisted =
    supplyOnly || liveView == null
      ? []
      : // Named by the loan's symbol: its rows key it by nothing else.
        morphoUnlistedDebts(liveView.loanSymbol, chain, indexOwes, loadedHistory).map(({ symbol }) => ({ symbol }));
  const overview = supplyOnly ? (
    <MorphoSupplyFirstView
      chain={supplyOnly}
      ended={liveView ? { v: liveView, past, externalActivity: externalActivityWithOpening } : undefined}
      priceAssets={stripAssets}
      menu={menu}
    />
  ) : liveView ? (
    <MorphoFirstView
      v={historyWindow.state === "whole" && liquidationCount > 0 ? { ...liveView, liquidationCount } : liveView}
      live={chain ?? (chainSettled ? undefined : null)}
      liveEmpty={liveEmpty}
      indexOwes={indexOwes}
      history={loadedHistory}
      past={past}
      externalActivity={externalActivityWithOpening}
      priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
      pricesAt={closed && closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
      menu={menu}
    />
  ) : (
    <PositionsLegSlot status={positionsLeg} onRetry={retryTail} />
  );
  return (
    <UnseenDebtProvider debts={unlisted} noun="position">
      <MorphoPositionPage
        copies={{ off: "No Copy for LLM is built for this family's events yet.", standard: "S140" }}
        liveOut={!chainSettled}
        positionId={positionId}
        market={
          liveView && {
            label: liveView.marketLabel,
            loanSymbol: liveView.loanSymbol,
            collateralSymbol: liveView.collateralSymbol,
          }
        }
        supplyOnly={supplyOnly != null}
        chain={closed ? null : chain}
        heading={topRow}
        overview={overview}
        events={morphoEvents}
        folders={servedFolders}
        flows={flows}
        tl={tl}
        closed={liveView ? closed : !supplyOnly}
        segments={segments}
        readFolderMembers={readFolderMembers}
        retryHistory={tailFailed ? retryTail : undefined}
        emptyLabel={
          supplyOnly && !view
            ? morphoSupplyEventsLine()
            : !view && positionsLeg === "ready" && chainSettled && !chain
              ? morphoLiveUnreadLine()
              : undefined
        }
      />
    </UnseenDebtProvider>
  );
}
