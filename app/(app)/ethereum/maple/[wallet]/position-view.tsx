"use client";

// A Maple lender's position on the shared position page
// (components/protocol/maple/position-page.tsx). The position and its timeline
// are replayed from the captured pool and queue events; what a claim pays out
// now and the pools' cash and loans ride the per-pool chain read the listing
// proxy already takes. A lender has no liquidation, so the page states no risk.
// A bridge escrow, which is no lender, keeps its custody view.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { serverReadAt, stampHeadRead } from "@/lib/shared/server-head-read";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMapleEvent } from "@/lib/shared/types/event-shape";
import { fetchMaplePositions } from "@/lib/api/fetch-maple-positions";
import type { MaplePositionSummary } from "@/lib/sources/api/maple-positions";
import {
  fetchMapleTimeline,
  fetchMapleGroupedTimeline,
  type MapleGroupedTimelineResult,
} from "@/lib/api/fetch-maple-timeline";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import { usePositionTail } from "@/hooks/usePositionTail";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  type TimelineOpeningBalance,
} from "@/lib/shared/timeline-opening-balance";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { useMountedNow } from "@/hooks/useMountedNow";
import { interleaveRowPlan } from "@/lib/shared/timeline-folder";
import { withFolderActors } from "@/lib/shared/timeline-folder-reductions";
import { MaplePoolStatsBand } from "@/components/protocol/maple/maple-pool-stats-band";
import { viewFromSummary, type MaplePositionView } from "@/components/protocol/maple/maple-position-card";
import { MaplePositionPage } from "@/components/protocol/maple/position-page";
import { MapleFirstView } from "@/components/protocol/maple/maple-first-view";
import { MAPLE_FIRST_VIEW } from "@/lib/maple/first-view-words";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { IndexNotice } from "@/components/shared/index-notice";
import { DetailMenu } from "@/components/shared/position-card";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { MaplePositionLines } from "@/components/protocol/maple/maple-position-lines";
import {
  computeMapleCardCaptions,
  mapleFlowSummaries,
  mapleLifetimeWithOpening,
  mapleTransfersUnread,
} from "@/lib/maple/economics";
import { useMapleFlows } from "@/hooks/useMapleFlows";
import type { MapleLive } from "@/lib/maple/flows";
import {
  mapleBoundaryFolders,
  MAPLE_READ_MOST,
  mapleHoldings,
  mapleLives,
  mapleHoldingWaits,
  mapleRowTimes,
  mapleSinceLastEvent,
  mapleSinceLastWaits,
  mapleStretchFolders,
} from "@/lib/maple/row-times";
import { MapleSinceLastEventRow } from "@/components/protocol/maple/maple-since-last-event";
import type { FolderMembersReader } from "@/lib/shared/folder-members";
import { DetailBackButton, DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { MAPLE_POOLS, maplePoolOf } from "@/lib/maple/asset-catalog";
import { poolExitRateProv } from "@/lib/maple/event-provenance";
import type { MaplePoolState } from "@/lib/sources/chain/maple-pool-state";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { getCcipEscrow, getProtocolContract, type GrowthepieLabel } from "@/lib/shared/known-infrastructure";
import { summariseExternalActors, withOpeningActors } from "@/lib/shared/external-actor";
import { MapleCustodyCard } from "@/components/protocol/maple/maple-custody-card";
import type { MapleCustody } from "@/lib/sources/chain/maple-custody";
import { listWords } from "@/lib/shared/flows-sum";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fitExportPage, heldTimeline, readExportPage } from "@/lib/shared/export-page";
import { tellMapleEvent } from "@/lib/maple/export-events";
import type { PositionCardExports } from "@/components/shared/position-card";
import { maplePositionToMarkdown } from "@/lib/maple/position-to-markdown";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "composition only: the overview, the pool band, the custody card, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

interface MaplePositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  wallet: string;
  initialPosition: MaplePositionSummary | null;
  /** Per-pool chain state, which rides the positions envelope. */
  initialPoolState: Record<string, MaplePoolState> | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a lender with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events, and its folders carry the
   *  arithmetic the whole-history reductions read. */
  initialGrouped: MapleGroupedTimelineResult | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** Unix seconds a fixture's answers were read at: the page's now. */
  readAt?: number;
}

export default function MaplePositionView({
  wallet,
  initialPosition,
  initialPoolState,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPositionsFailed = false,
  readAt,
}: MaplePositionViewProps) {
  // The clock arrives after mount, so the server render and a browser at another time draw one text.
  const clock = useMountedNow();
  const mountedNow = readAt ?? clock;
  const [view, setView] = useState<MaplePositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [poolState, setPoolState] = useState<Record<string, MaplePoolState>>(initialPoolState ?? {});
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(Object.values(poolState)[0]), [poolState]));

  // Known infrastructure (the CCIP bridge escrows) is not a lender — the page
  // renders the custody view instead of the position scaffolding (the backend
  // returns no roster row and no timeline for these addresses; what the
  // escrow holds rides its own chain read).
  const infra = getCcipEscrow(wallet);
  // A protocol contract (Uniswap V4's PoolManager, CoW's settlement contract)
  // has a Maple record of its own and keeps its timeline, but it is not a
  // lender: the listing leaves it out and the position card never renders for
  // it, so the page opens by saying what the address is.
  const protocolContract = getProtocolContract(wallet, MAINNET_CHAIN_ID);
  const [custody, setCustody] = useState<MapleCustody | null>(null);

  useEffect(() => {
    if (!wallet || !getCcipEscrow(wallet)) return;
    (async () => {
      const notRead: MapleCustody = { holdings: [], unread: MAPLE_POOLS.map((p) => p.symbol) };
      try {
        const res = await fetch(`/api/chain/maple/custody?address=${wallet}`);
        const data = res.ok ? await res.json() : null;
        setCustody(Array.isArray(data?.holdings) && Array.isArray(data?.unread) ? data : notRead);
      } catch {
        setCustody(notRead);
      }
    })();
  }, [wallet]);

  const { events, cutoffBlock, groupedTail, loading, positionsLeg, tailFailed, retryTail } = usePositionTail({
    name: "maple",
    position: wallet && !infra ? wallet : null,
    seeded: {
      events: initialEvents,
      cutoffBlock: initialCutoffBlock,
      grouped: initialGrouped,
      positionsFailed: initialPositionsFailed,
    },
    positions: () => fetchMaplePositions({ wallet, limit: 1, status: undefined }),
    onPositions: (got) => {
      setView(got.data[0] ? viewFromSummary(got.data[0]) : null);
      setPoolState(got.poolState ?? {});
    },
    flat: () => fetchMapleTimeline(wallet, { recent: TIMELINE_WINDOW_ROWS }),
    grouped: () => fetchMapleGroupedTimeline(wallet),
  });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/maple/timeline/summary",
    params: { wallet },
  });

  const mapleEvents = useMemo(() => events.filter(isMapleEvent), [events]);
  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename. The same narrowing the page applies to its
  // own events applies here, so the spreadsheet and the timeline agree.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchMapleTimeline(wallet);
    const served = res.events ?? [];
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served.filter(isMapleEvent),
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [wallet]);

  // ⚠️ On a windowed page the reducers below must read the MERGED lifetime, not
  // the window's. `lifetimeEvents` is undefined until the opening balance is
  // known, and both reducers treat an absent event list as "no lifetime layer"
  // rather than as an empty one — so the withdrawn segments, the inflow bar and
  // the interest split state nothing while they cannot state the whole, which is
  // the only correct answer between the two requests.
  const lifetimeEvents = lifetimeFiguresKnown(historyWindow) ? mapleEvents : undefined;

  // The served list as ROWS, from the same answer as `mapleEvents`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, mapleEvents) : undefined),
    [groupedTail, mapleEvents],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition, which every whole-history reduction
   *  below adds to `opening + events`. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  /** The oldest member any folder stands for, so a page whose oldest row is a
   *  folder still dates the wallet from inside it. */
  const oldestFolderAt = useMemo(
    () =>
      servedFolders?.reduce<number | undefined>(
        (min, f) => (min == null || f.firstAt < min ? f.firstAt : min),
        undefined,
      ),
    [servedFolders],
  );
  const precomputedLifetime = useMemo(
    () => mapleLifetimeWithOpening(mapleEvents, opening, servedFolders),
    [mapleEvents, opening, servedFolders],
  );

  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: mapleEvents,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isMapleEvent,
    readGrouped: (span, signal) => fetchMapleGroupedTimeline(wallet, { span, signal }),
    readFlat: (span) => fetchMapleTimeline(wallet, { span }),
    folderPath: "/api/maple/timeline/folder",
    folderParams: { wallet },
    storageKey: `maple-${wallet}`,
    protocolKey: "maple",
  });

  // Who executed this account's events — the SAME verdict each event card
  // renders on its spine, reduced over the whole history so the Explanation can
  // state it once. Queue fills are stripped of their facts rather than dropped:
  // a fill is `onlyRedeemer` (a registered redeemer or the pool delegate), so it
  // must never mark, but it is still one of the account's events and belongs in
  // the denominator — the same exclusion the card makes.
  //
  // On a windowed page the opening balance's own split is added: rails-server
  // makes the SAME exclusion in SQL (`action <> 'request_fill'`) and reads
  // tx_from and caller from the base tables exactly as /timeline does, so both
  // halves judge on the same fact. The two never count one event twice — they
  // are the two sides of an exclusive cut. The folders add theirs the same way:
  // rails-server judges a member by the same rule, queue fills excluded.
  const externalActivity = useMemo(() => {
    const withOpening = withOpeningActors(
      summariseExternalActors(
        mapleEvents.map((e) =>
          e.context.data.eventType === "request_fill"
            ? { wallet: e.wallet }
            : { txFrom: e.context.data.txFrom, poolCaller: e.context.data.caller, wallet: e.wallet },
        ),
      ),
      opening?.actors,
      opening?.totalEvents ?? 0,
    );
    return servedFolders && servedFolders.length > 0 ? withFolderActors(withOpening, servedFolders) : withOpening;
  }, [mapleEvents, opening, servedFolders]);

  // Requests the wallet cancelled, counted over the rows and the folders'
  // own counts; unstated on a windowed page, whose older rows are not here.
  const cancelledRequests = useMemo(() => {
    if (cutoffBlock != null) return undefined;
    let n = mapleEvents.filter((e) => e.context.data.eventType === "request_cancel").length;
    for (const f of servedFolders ?? []) n += f.counts.find((c) => c.key === "request_cancel")?.count ?? 0;
    return n;
  }, [mapleEvents, servedFolders, cutoffBlock]);

  // Stat captions (earned interest) — the event stream feeds the split; the
  // rate rides the listing row's per-pool chain read.
  const captions = view ? computeMapleCardCaptions(view, lifetimeEvents, precomputedLifetime) : null;
  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exportScope = markdownHistoryScope(historyWindow, mapleEvents, servedFolders);
  const exports: PositionCardExports | null = view
    ? {
        buildMarkdown: () =>
          fitExportPage(readExportPage(heldTimeline(mapleEvents, exportScope), tellMapleEvent), (page) =>
            maplePositionToMarkdown({
              view,
              events: mapleEvents,
              captions,
              history: exportScope,
              page,
              generatedAt: new Date(),
            }),
          ),
        events: mapleEvents,
        csvFilename: `maple-${wallet}-activity.csv`,
        // A folder's members are not in `mapleEvents`, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        queued: {
          protocol: "maple",
          params: { wallet },
          totalEvents: lifetimeFiguresKnown(historyWindow) ? tl.totalCount : null,
        },
        scopeNote: exportScopeNote(historyWindow, mapleEvents, "this wallet's whole history", servedFolders),
      }
    : null;

  const poolFlows = view ? mapleFlowSummaries(view, lifetimeEvents, precomputedLifetime) : [];

  // The access band on the pools this wallet touches — the liquid/deployed
  // split IS the position's risk surface, so it belongs on the page.
  const walletPoolState = useMemo(() => {
    if (!view) return poolState;
    const touched = new Set(view.pools.map((p) => p.pool));
    return Object.fromEntries(Object.entries(poolState).filter(([k]) => touched.size === 0 || touched.has(k)));
  }, [view, poolState]);

  // The top row's price dropdown: one row per pool, its exit rate, the amount
  // one share pays out on withdrawal, in the pool's token. USDC and USDT get
  // no row of their own: amounts stay in the token, and the reason under the
  // list says so once.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view) return [];
    const out: LatestPriceAsset[] = [];
    for (const p of view.pools) {
      const state = walletPoolState[p.pool];
      const rate = state && !Number.isNaN(state.exitRate) && state.exitRate > 0 ? state.exitRate : undefined;
      out.push({
        symbol: p.symbol,
        address: maplePoolOf(p.pool).pool,
        price: rate,
        unit: rate ? p.assetSymbol : undefined,
        label: `Exit rate: what one ${p.symbol} pays out on withdrawal, in ${p.assetSymbol}`,
        info:
          rate && state
            ? stampHeadRead(
                poolExitRateProv(p.assetSymbol, p.symbol, state.blockNumber),
                serverReadAt(state.head, state.blockNumber),
              )
            : undefined,
        moreInWords: true,
      });
    }
    return out;
  }, [view, walletPoolState]);

  // The Lifetime flows panel replays the wallet's whole history, one pool at a
  // time (lib/maple/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read the row ceiling cut
  // short is a failed read. Today's claim and rate are the card's chain read.
  const flowWhole = historyWindow.state === "whole" && !servedFolders?.length;
  const flowLive = useMemo<Record<string, MapleLive>>(() => {
    const out: Record<string, MapleLive> = {};
    for (const p of view?.pools ?? []) {
      const rate = poolState[p.pool]?.exitRate;
      out[p.pool] = {
        claim: p.currentValue,
        rate: rate != null && Number.isFinite(rate) && rate > 0 ? rate : null,
      };
    }
    return out;
  }, [view, poolState]);
  // The pool the panel opens on: the one the wallet holds most of now, else
  // the one it put most into.
  const preferredPool = useMemo(() => {
    const pools = view?.pools ?? [];
    const held = [...pools].sort((a, b) => (b.currentValue ?? 0) - (a.currentValue ?? 0))[0];
    if (held && (held.currentValue ?? 0) > 0) return held.pool;
    return [...pools].sort((a, b) => b.lifetimeDeposited - a.lifetimeDeposited)[0]?.pool ?? null;
  }, [view]);
  // A page with no position draws no panel: the whole history is not read for
  // one where it holds a large folder, and its cards state the claim alone.
  const flowsUnseen = !view && !!servedFolders?.some((f) => f.count > MAPLE_READ_MOST);
  const flows = useMapleFlows({
    wholeEvents: flowWhole ? mapleEvents : null,
    fetchAll: flowsUnseen ? null : fetchAllHistory,
    live: flowLive,
    preferred: preferredPool,
    now: readAt,
  });
  // The rows the dates, the yield window and the since-last-event line are
  // worked out from: the whole history the flows panel reads, or, where that
  // read failed, the page's rows and the folder members read so far. The
  // reader opens a folder, or the page reads one that holds a pool's first or
  // last row, where it is small enough (`MAPLE_READ_MOST`).
  const [memberEvents, setMemberEvents] = useState<Record<string, BaseActivityEvent[]>>({});
  const readMembers = useCallback<FolderMembersReader>(
    async (ask) => {
      const res = await readFolderMembers(ask);
      const { folder } = res;
      if (folder) setMemberEvents((m) => ({ ...m, [folder.responseId]: res.events }));
      return res;
    },
    [readFolderMembers],
  );
  const { whole } = flows;
  const readFolders = useMemo(
    () => new Set<string>(whole ? servedFolders?.map((f) => f.responseId) : Object.keys(memberEvents)),
    [whole, servedFolders, memberEvents],
  );
  const rowEvents = useMemo(() => {
    if (whole) return whole.filter(isMapleEvent);
    const seen = new Set(mapleEvents.map((e) => e.id));
    const extra = Object.values(memberEvents)
      .flat()
      .filter((e) => isMapleEvent(e) && !seen.has(e.id) && (seen.add(e.id), true));
    return extra.length > 0 ? [...mapleEvents, ...extra] : mapleEvents;
  }, [whole, mapleEvents, memberEvents]);
  // The folders the yield window, the held stretches and the since-last-event
  // line need read: a pool's first or last row, and any row that could have
  // emptied a holding.
  const alone = flows.read === "failed";
  const boundaryFolders = useMemo(() => {
    if (!alone) return [];
    const need = mapleBoundaryFolders(rowEvents, servedFolders, readFolders);
    const ids = new Set(need.map((f) => f.responseId));
    for (const f of mapleStretchFolders(servedFolders, readFolders)) if (!ids.has(f.responseId)) need.push(f);
    return need;
  }, [alone, rowEvents, servedFolders, readFolders]);
  useEffect(() => {
    for (const f of boundaryFolders) void readMembers({ folder: f.responseId }).catch(() => {});
    // One read per folder: a failed one is not retried, and its figures stay unstated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundaryFolders.map((f) => f.responseId).join(",")]);

  // Each row's previous row in its pool and, for a queue fill, its request:
  // the period a row's interest covers and how long a fill waited.
  const rowTimes = useMemo(
    () => mapleRowTimes(rowEvents, servedFolders, readFolders),
    [rowEvents, servedFolders, readFolders],
  );
  // The stretches the wallet held shares in each pool, for the yield window
  // and the overview's first day: stated only on a page that holds the whole
  // history.
  const holdings = useMemo(
    () => (cutoffBlock == null ? mapleHoldings(rowEvents, servedFolders, readFolders) : undefined),
    [rowEvents, servedFolders, readFolders, cutoffBlock],
  );
  // Without the whole history, the pools whose stretches wait for a large
  // folder to be opened. Until then the overview gives no first day.
  const holdingWaits = useMemo(
    () => (alone && cutoffBlock == null ? mapleHoldingWaits(rowEvents, servedFolders, readFolders) : undefined),
    [alone, rowEvents, servedFolders, readFolders, cutoffBlock],
  );
  // When the wallet first held shares: its first event, wherever the page has
  // it. Null until a windowed page's opening balance names it.
  const since = useMemo(() => {
    if (!lifetimeFiguresKnown(historyWindow)) return null;
    const at = [opening?.firstTimestamp, oldestFolderAt, ...rowEvents.map((e) => e.timestamp)];
    const first = at.reduce<number>((min, t) => (t != null && t > 0 && t < min ? t : min), Infinity);
    return Number.isFinite(first) ? first : null;
  }, [historyWindow, opening, oldestFolderAt, rowEvents]);
  // Each stretch it held some, where the page holds the rows that say so.
  const lives = useMemo(() => {
    if (!holdings || holdingWaits?.size) return null;
    const pools = new Set(rowEvents.flatMap((e) => (isMapleEvent(e) ? [e.context.data.pool] : [])));
    return [...pools].every((p) => holdings.has(p)) ? mapleLives(holdings) : null;
  }, [holdings, holdingWaits, rowEvents]);
  // The stretch from the newest row to now, per live pool: the interest no row
  // states, drawn at the head of the timeline.
  const sinceLast = useMemo(
    () =>
      view && view.status === "open"
        ? mapleSinceLastEvent(rowEvents, servedFolders, readFolders, view.pools, (pool) => poolState[pool]?.blockNumber)
        : [],
    [view, rowEvents, servedFolders, readFolders, poolState],
  );
  const sinceLastWaits = useMemo(
    () =>
      alone && view && view.status === "open"
        ? mapleSinceLastWaits(rowEvents, servedFolders, readFolders, view.pools)
        : [],
    [alone, view, rowEvents, servedFolders, readFolders],
  );
  const flowFocus = flows.read !== "failed" ? flows.focus : null;
  const poolOf = useMemo(
    () => new Map(rowEvents.flatMap((e) => (isMapleEvent(e) ? [[e.id, e.context.data.pool] as const] : []))),
    [rowEvents],
  );
  // The custody view — the factual page for a bridge escrow address. The
  // identity card states what the contract is and links the verified source;
  // the custody card beneath it carries what the escrow holds in the pool,
  // every figure traced to its own chain read, and a line names what was not
  // read.
  if (infra) {
    return (
      <div className="py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DetailBackButton session="maple" wallet={wallet} />
        </div>
        <ContractIdentityCard
          kicker="Bridge infrastructure"
          name={infra.name}
          wallet={wallet}
          contractName={infra.contractName}
          label={infra.growthepie}
        >
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-rb-500">{infra.description}</p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-rb-500">
            Custody, not lending: the shares this contract holds are not a lender position, it never deposits or
            withdraws on its own. Transfers real lenders make to and from it appear on their own timelines as bridge
            transfers, with this escrow named as the counterparty.
          </p>
        </ContractIdentityCard>
        {custody != null && custody.holdings.length > 0 && (
          <MapleCustodyCard infra={infra} wallet={wallet} holdings={custody.holdings} />
        )}
        {custody != null && custody.unread.length > 0 && (
          <p className="text-sm text-rb-500" data-custody-unread="">
            The {listWords(custody.unread)} this contract holds was not read. Reload to try again.
          </p>
        )}
        <ProvInspectorLayer />
      </div>
    );
  }

  const noun = POSITION_NOUN.maple;
  const named = { noun, id: wallet };
  const identityText = () => positionTitle("Maple", named);
  const name = positionName(named).text;
  const closed = view ? view.status !== "open" : undefined;
  const topRow = (
    <DetailTopRow
      closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
      session="maple"
      wallet={wallet}
      owner={{ wallet, position: {} }}
      assets={stripAssets}
      priceReason={ORACLE_USD_REASON.maple}
      closed={closed ?? false}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );
  // A page with no position to draw: its heading over what the reads said.
  const bare = (body: ReactNode) => (
    <div className="space-y-6 py-8">
      {topRow}
      {body}
    </div>
  );
  if (loading) return bare(<PositionLoading />);
  if (!view && !protocolContract && positionsLeg === "ready" && events.length === 0 && tailFailed)
    return bare(<IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={retryTail} />);

  return (
    <MaplePositionPage
      copies={{ tell: tellMapleEvent, position: identityText }}
      wallet={wallet}
      heading={topRow}
      overview={
        view ? (
          <MapleFirstView
            v={view}
            flows={poolFlows}
            flowsRead={lifetimeFiguresKnown(historyWindow)}
            transfersUnread={mapleTransfersUnread(view, lifetimeEvents, precomputedLifetime)}
            since={since}
            lives={lives}
            now={mountedNow}
            cancelledRequests={cancelledRequests}
            priceAssets={stripAssets}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <FirstViewMenuRows
                      noun={noun}
                      status={
                        closed
                          ? { key: "closed", word: MAPLE_FIRST_VIEW.statusClosed, tone: "muted" }
                          : {
                              key: view.inQueue ? "queued" : "open",
                              word: view.inQueue ? MAPLE_FIRST_VIEW.statusQueued : MAPLE_FIRST_VIEW.statusOpen,
                              tone: "live",
                            }
                      }
                      wallet={wallet}
                      id={null}
                      pagePath={`/ethereum/maple/${wallet}`}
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
          <PositionsLegSlot status={positionsLeg} onRetry={retryTail} />
        )
      }
      notice={
        <>
          {protocolContract && (
            <ContractIdentityCard
              kicker="Protocol contract"
              // The wallet heading above is the page's h1.
              level={2}
              name={protocolContract.name}
              wallet={wallet}
              contractName={protocolContract.contractName}
              label={protocolContract.growthepie}
            >
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-rb-500">
                This address is {protocolContract.role}. It is not a lender position, so the Maple listing leaves it
                out. The timeline below is its record in Maple&rsquo;s pools.
              </p>
            </ContractIdentityCard>
          )}
          {Object.keys(walletPoolState).length > 0 && <MaplePoolStatsBand poolState={walletPoolState} />}
        </>
      }
      explanation={
        view && (
          <MaplePositionLines
            v={view}
            externalActivity={externalActivity}
            holdings={holdings}
            holdingWaits={holdingWaits}
          />
        )
      }
      flows={view ? flows : null}
      focus={flowFocus}
      poolOf={poolOf}
      rowTimes={rowTimes}
      tl={tl}
      closed={closed}
      retryHistory={tailFailed ? retryTail : undefined}
      // The queued export (rails-ops decision 0029) has no row cap: the CSV is
      // offered whenever the total is known.
      csvExportCeiling={null}
      readFolderMembers={readMembers}
      segments={segments}
      liveWindow={
        sinceLast.length > 0 || sinceLastWaits.length > 0
          ? () => <MapleSinceLastEventRow lines={sinceLast} waits={sinceLastWaits} now={mountedNow} />
          : undefined
      }
    />
  );
}

/** The identity card for an address Rails knows to be a contract rather than a
 *  lender: what it is, and the verified source it was named from. */
function ContractIdentityCard({
  kicker,
  name,
  wallet,
  contractName,
  label,
  level = 1,
  children,
}: {
  kicker: string;
  name: string;
  wallet: string;
  contractName: string;
  /** growthepie's label, the registry's first source, where it has one. */
  label?: GrowthepieLabel;
  level?: 1 | 2;
  children: React.ReactNode;
}) {
  const H = level === 1 ? "h1" : "h2";
  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <div className="text-[11px] uppercase tracking-wider text-rb-500">{kicker}</div>
      <H className="mt-1.5 text-lg font-semibold text-foreground">{name}</H>
      {children}
      <p className="mt-3 text-sm text-rb-500">
        Contract{" "}
        <a
          href={explorerUrl(MAINNET_CHAIN_ID, "address", wallet)}
          target="_blank"
          rel="noopener"
          className="font-mono text-[13px] text-foreground underline decoration-line underline-offset-2 hover:decoration-foreground"
        >
          {wallet}
        </a>{" "}
        ({label?.owner ? <>labelled {label.owner} by growthepie, </> : null}Etherscan-verified as{" "}
        <span className="font-mono text-[13px]">{contractName}</span>).
      </p>
    </div>
  );
}
