"use client";

// A Maker vault's page: what it reads and works out, handed as parts to the
// shared position page (components/protocol/makerdao/position-page.tsx). Every
// rendered figure is a chain read or Maker's own algebra over chain reads
// (chain-derived) — the liquidation price is the Vat safety line rearranged
// for price, machine-verified in scripts/verify-makerdao-chain.mjs.
//
// The overview reads LIVE vault state via eth_call (Vat.urns slots +
// Spotter/Jug ilk params) — the most literal chain read — and falls back to
// the replay summary if the RPC read is unavailable; the risk surfaces then
// decline rather than guess (the replay can't supply mat/duty/dust).

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { serverReadAt } from "@/lib/shared/server-head-read";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import { useParams } from "next/navigation";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMakerDAOEvent } from "@/lib/shared/types/event-shape";
import type { MakerVaultSummary } from "@/lib/sources/api/makerdao-vaults";
import type { MakerVaultState } from "@/lib/sources/chain/makerdao-position";
import { fetchMakerVaults } from "@/lib/api/fetch-makerdao-vaults";
import {
  fetchMakerTimeline,
  fetchMakerGroupedTimeline,
  type MakerGroupedTimelineResult,
} from "@/lib/api/fetch-makerdao-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { IndexNotice } from "@/components/shared/index-notice";
import { interleaveRowPlan, servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { closingPricesAt, DetailTopRow } from "@/components/shared/detail-back-row";
import { usdPrice } from "@/lib/makerdao/price-format";
import { MakerdaoFirstView } from "@/components/protocol/makerdao/makerdao-first-view";
import { makerVaultNotice } from "@/components/protocol/makerdao/makerdao-vault-lines";
import { viewFromSummary, type MakerVaultView } from "@/components/protocol/makerdao/makerdao-vault-card";
import { MakerdaoPositionPage } from "@/components/protocol/makerdao/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { FirstViewMenuRows, type FirstViewMenuTone } from "@/components/shared/first-view/menu-rows";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { Icon } from "@/components/icons/icon";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName, positionTitle, shortPositionId } from "@/lib/shared/position-name";
import { makerIlkHref } from "@/lib/makerdao/ilk-page";
import { useMakerFixtureReads } from "@/lib/makerdao/fixture-reads";
import { makerdaoExports } from "@/components/protocol/makerdao/makerdao-export-menu";
import { useMakerFlows, type MakerRisk } from "@/hooks/useMakerFlows";
import type { MakerLive } from "@/lib/makerdao/flows";
import { fetchMakerRateLog } from "@/lib/api/fetch-makerdao-rate-log";
import { fetchMakerVaultState, makerLiveNotePending, type MakerRateLogRead } from "@/lib/makerdao/live-reads";
import { liveMakerRateStepNote, makerRateStepNotesFor } from "@/lib/makerdao/market-notes";
import type { MarketNote } from "@/lib/shared/market-note";
import { makerTxHashOf } from "@/lib/makerdao/market-notes";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import {
  useMakerAuctions,
  useMakerIlkAt,
  useMakerMatChanges,
  useMakerTxContexts,
} from "@/lib/makerdao/use-chain-history";
import {
  makerDebtSplits,
  makerLeftoverLinks,
  makerMatSteps,
  makerOwnership,
  makerPreviousAt,
  makerTxRows,
  sortedMakerEvents,
  type MakerMatStep,
  type MakerVaultHistory,
} from "@/lib/makerdao/vault-history";
import { makerIlkBlocks, makerLife, makerLifeView, makerMatAtNewest, makerReturned } from "@/lib/makerdao/life";
import { searchedNameFor, type SearchedName } from "@/lib/wallet/searched-name";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes through MakerdaoPositionPage and MakerdaoFirstView, which hold the receipts scopes";

/** How many of a vault's blocks the page reads the ilk at: the rows' price,
 *  minimum ratio and minimum debt, for the cards. Past it a row reads its own
 *  block when opened. */
const ILK_AT_PAGE_LIMIT = 60;

const STATUS: Record<MakerVaultView["status"], { key: string; word: string; tone: FirstViewMenuTone }> = {
  open: { key: "open", word: "Open", tone: "live" },
  closed: { key: "closed", word: "Closed", tone: "muted" },
  liquidated: { key: "liquidated", word: "Liquidated", tone: "danger" },
};

/** Merge the live chain state (authoritative ink/art/debt) with the replay
 *  summary (status / liquidated flag, which the slot read can't infer). */
function mergeView(chain: MakerVaultState | null, summary: MakerVaultSummary | null): MakerVaultView | null {
  if (chain) {
    return {
      cdpId: chain.cdpId,
      urn: chain.urn,
      ilk: chain.ilk,
      collateralSymbol: chain.collateralSymbol,
      owner: chain.owner,
      status: summary?.status ?? (chain.ink > 0 || chain.art > 0 ? "open" : "closed"),
      ink: chain.ink,
      art: chain.art,
      rate: chain.rate,
      debtDai: chain.debtDai,
      drip: chain.drip ?? null,
      priceUsd: chain.priceUsd,
      collateralUsd: chain.collateralUsd,
      // Peak is a whole-life aggregate the slot read can't infer — carry it from
      // the replay summary; fall back to the current live values.
      peakInk: summary?.peak.collateral ?? chain.ink,
      peakDebtDai: summary?.peak.debtDai ?? chain.debtDai,
      eventCount: summary?.activity.eventCount ?? 0,
      txCount: summary?.activity.txCount ?? 0,
      lastActivityAt: summary?.activity.lastEventAt ?? null,
      everLiquidated: summary?.everLiquidated ?? false,
      source: "chain",
      atBlock: chain.atBlock || undefined,
      readBy: serverReadAt(chain.head, chain.atBlock),
      lse: chain.lse || (summary?.lse ?? false),
      // Live-overlay-only risk facts (runway / CR strip / fee captions).
      matRatio: chain.matRatio,
      liquidationPriceUsd: chain.liquidationPriceUsd,
      stabilityFeeApr: chain.stabilityFeeApr,
      dustDai: chain.dustDai,
      lineDai: chain.lineDai,
      ilkDebtDai: chain.ilkDebtDai,
      systemLineDai: chain.systemLineDai,
      systemDebtDai: chain.systemDebtDai,
      maxLineDai: chain.maxLineDai,
      autoline: chain.autoline,
      priceCap: chain.priceCap ?? null,
      auction: chain.auction ?? null,
      lockstake: chain.lockstake ?? null,
    };
  }
  return summary ? viewFromSummary(summary) : null;
}

interface MakerVaultViewProps {
  /** A cdp id, or a urn ADDRESS for a LockStake engine urn (cdp-less). */
  vault: string;
  /** The index row. */
  initialSummary: MakerVaultSummary | null;
  /** The Vat's own urn slots, read on the server BESIDE the row — the face
   *  figures come from the merge of the two, so seeding one without the other
   *  would render a provisional vault and then change its numbers. `null` is a
   *  failed Vat read: the chain-derived lines are absent rather than wrong. */
  initialChain: MakerVaultState | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a vault with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events, and its folders carry the
   *  arithmetic the whole-history reductions read. */
  initialGrouped: MakerGroupedTimelineResult | null;
  /** The ENS name the reader searched (`?ens=`) and its address; the owner
   *  line names the owner by it where the two match (ui-jobs 892). */
  searched?: SearchedName | null;
  /** The server's positions read (row plus Vat) failed beside a timeline that
   *  answered (`PositionTail.positionsFailed`): the timeline is seeded and the
   *  mount reads the positions leg alone. */
  initialPositionsFailed?: boolean;
}

// Named ...DetailView, not MakerVaultView: that name is already the imported
// view TYPE this component holds in state.
export default function MakerVaultDetailView({
  vault,
  initialSummary,
  initialChain,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  searched,
  initialPositionsFailed = false,
}: MakerVaultViewProps) {
  // Seeded by leg. The row is keyed on the timeline too, since a vault the
  // index has never seen is a real answer the server can seed
  // (`initialSummary` null), unless the server's positions read failed beside
  // it. The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  const [view, setView] = useState<MakerVaultView | null>(() => mergeView(initialChain, initialSummary));
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The same history as ROWS (decision 0019's evening amendment): the index
  // groups this family, because every row carries the urn's own running ink
  // and art, so a folder standing for a hundred frobs leaves nothing here to
  // reconstruct. The grouped answer REPLACES the flat window: `events` holds
  // its ungrouped events and this its row plan and folders.
  const [groupedTail, setGroupedTail] = useState<MakerGroupedTimelineResult | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a vault that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a vault that does not — the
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
  // The ilk's own stability-fee history, fetched once the timeline has named
  // the ilk. Nothing on this page depends on it: a null rate log simply means
  // no rate-step notes (fetchMakerRateLog fails open), never a page that
  // states a fee it could not confirm.
  const [rateLogRead, setRateLog] = useState<MakerRateLogRead | null>(null);
  // A fixture page's is its file's.
  const fixture = useMakerFixtureReads();
  const rateLog = fixture ? (fixture.rateLog ?? null) : (rateLogRead?.log ?? null);
  // The live chain read, kept beside `view` because the merged view drops the
  // fields the live note's later end needs (the head block's own timestamp)
  // and because a vault the index has never seen still has one.
  const [chainState, setChainState] = useState<MakerVaultState | null>(initialChain);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chainState), [chainState]));
  const [chainSettled, setChainSettled] = useState(() => !need.current.positions);
  // Standing display framing (risk view) — a global preference, so the reader's
  // choice on one vault carries to the next.

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A retry
  // (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      // The [vault] param is a cdp id, or a urn ADDRESS for LockStake engine
      // urns (cdp-less, decision 0013) — the summary lookup must use the
      // matching filter (a non-numeric cdpId is ignored server-side and would
      // silently return the wrong vault's page-1 row).
      const isUrnAddr = /^0x[0-9a-fA-F]{40}$/.test(vault);
      // The same choice the server half made (`position-page-data.ts`): ONE
      // timeline read, in the shape the URL asked for.
      const asked = servedFoldersEnabled();
      const got = await readTailLegs(need.current, {
        // The row and the Vat together, as the server's positions leg reads
        // them. The Vat read is additive: its failure leaves `chain` null.
        positions: async () => {
          const [read, vData] = await Promise.all([
            fetchMakerVaultState(vault),
            fetchMakerVaults(isUrnAddr ? { urn: vault, limit: 1 } : { cdpId: vault, limit: 1 }),
          ]);
          let chain = read;
          const summary: MakerVaultSummary | null = vData.data[0] ?? null;
          // A direct-Vat urn: the Vat read needs the ilk the index row names.
          if (isUrnAddr && !chain && summary && summary.cdpId == null && !summary.lse) {
            chain = await fetchMakerVaultState(vault, summary.ilk);
          }
          return { summary, chain };
        },
        timeline: async () => {
          const [flat, grouped] = await Promise.all([
            asked ? null : fetchMakerTimeline(vault, { recent: TIMELINE_WINDOW_ROWS }),
            asked ? fetchMakerGroupedTimeline(vault) : null,
          ]);
          return { tData: grouped ?? flat, grouped };
        },
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) {
        setView(mergeView(got.positions.chain, got.positions.summary));
        setChainState(got.positions.chain);
      }
      if (got.timeline) {
        setEvents(got.timeline.tData?.events ?? []);
        setCutoffBlock(got.timeline.tData?.cutoffBlock ?? null);
        setGroupedTail(got.timeline.grouped);
      }
      if (got.errors.length) {
        console.error("makerdao position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setChainSettled(true);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [vault, tailTry]);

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
      path: `/api/makerdao/vault/${encodeURIComponent(vault)}/timeline/summary`,
      params: {},
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // Memoized: the actor summary below (and the timeline hook) key off this
  // array's identity, so re-filtering on every render would recompute both.
  const makerEvents = useMemo(() => events.filter(isMakerDAOEvent), [events]);

  // ── What the page knows beyond the rows (lib/makerdao/vault-history.tsx) ──
  const sortedMaker = useMemo(() => sortedMakerEvents(makerEvents), [makerEvents]);
  // The ilk names itself on the vault's own rows, so the rate log can only be
  // asked for once the timeline has landed — and it is reset on a vault change
  // so a second vault of a DIFFERENT ilk can never render notes off the first
  // ilk's fees while its own fetch is in flight.
  const ilk = view?.ilk ?? makerEvents[0]?.context.data.ilk ?? null;
  useEffect(() => {
    setRateLog(null);
    if (!ilk || fixture) return;
    const ac = new AbortController();
    fetchMakerRateLog(ilk, ac.signal).then((log) => {
      if (!ac.signal.aborted) setRateLog({ ilk, log });
    });
    return () => ac.abort();
  }, [vault, ilk, fixture]);

  const market = useMemo(
    () => (ilk && rateLog ? { ilk, collateralSymbol: view?.collateralSymbol ?? ilk, jug: rateLog.jug } : null),
    [ilk, rateLog, view?.collateralSymbol],
  );
  // The served list as ROWS, from the same answer as `makerEvents`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, makerEvents) : undefined),
    [groupedTail, makerEvents],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition, which every whole-history reduction
   *  below adds to `opening + events`. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  // The rows hold the vault's whole history from its first event: no window
  // cut and no folder standing for members the page does not hold.
  const wholeRows = historyWindow.state === "whole" && !(servedFolders?.length ?? 0);
  const debtSplit = useMemo(() => makerDebtSplits(sortedMaker, wholeRows), [sortedMaker, wholeRows]);
  const rowBlocks = useMemo(
    () => makerIlkBlocks(sortedMaker, servedFolders, ILK_AT_PAGE_LIMIT),
    [sortedMaker, servedFolders],
  );
  const ilkAtRead = useMakerIlkAt(ilk, rowBlocks, ILK_AT_PAGE_LIMIT);
  const grabRows = useMemo(
    () =>
      sortedMaker
        .filter((e) => e.context.data.eventType === "grab")
        .map((e) => ({ txHash: makerTxHashOf(e), urn: e.context.data.urn })),
    [sortedMaker],
  );
  const auctions = useMakerAuctions(grabRows);
  // The vault's ownership transactions, read for who sent each and through
  // what, who the parties are and what else ran in it
  // (lib/sources/chain/makerdao-tx-context.ts). Any other transaction is read
  // when its card opens (makerdao-event-explainer.tsx).
  const txRows = useMemo(() => makerTxRows(sortedMaker), [sortedMaker]);
  const txRequests = useMemo(() => {
    const out: { txHash: string; addresses: string[] }[] = [];
    for (const [tx, rows] of txRows) {
      const gives = rows.filter((r) => r.context.data.eventType === "give");
      if (gives.length === 0) continue;
      const addrs = gives.flatMap((g) => [g.context.data.giveDst, g.context.data.giveCaller]);
      out.push({ txHash: tx, addresses: [...new Set(addrs.filter((a): a is string => !!a))].slice(0, 8) });
    }
    return out;
  }, [txRows]);
  const txContext = useMakerTxContexts(txRequests);
  const ownership = useMemo(() => makerOwnership(sortedMaker, txContext), [sortedMaker, txContext]);
  // The ilk's minimum ratio between rows, and the governance change behind a
  // step (the Spotter's file logs between the two rows' blocks).
  const matStepsBase = useMemo(
    () => makerMatSteps(sortedMaker, ilkAtRead?.reads ?? new Map()).steps,
    [sortedMaker, ilkAtRead],
  );
  const matSpans = useMemo(
    () => [...matStepsBase.values()].map((m) => ({ from: m.fromBlock, to: m.toBlock })),
    [matStepsBase],
  );
  const matChanges = useMakerMatChanges(ilk, matSpans);
  const matSteps = useMemo(() => {
    const out = new Map<string, MakerMatStep>();
    for (const [id, m] of matStepsBase) {
      const read = matChanges.get(`${m.fromBlock}-${m.toBlock}`);
      const change = read?.changes.length ? read.changes[read.changes.length - 1] : null;
      out.set(id, { from: m.from, to: m.to, previousAt: m.previousAt, change });
    }
    return out;
  }, [matStepsBase, matChanges]);
  const vaultHistory = useMemo<MakerVaultHistory>(
    () => ({
      ilkAt: ilkAtRead?.reads ?? new Map(),
      auctions,
      leftover: makerLeftoverLinks(sortedMaker, auctions),
      debtSplit,
      previousAt: makerPreviousAt(sortedMaker),
      ownership: ownership.steps,
      txRows,
      txContext,
      matSteps,
      owners: ownership.owners,
      owner: view?.owner?.toLowerCase() ?? null,
    }),
    [ilkAtRead, auctions, sortedMaker, debtSplit, ownership, txRows, txContext, matSteps, view?.owner],
  );
  // The card's debt split, from the newest row's.
  const lastSplit = sortedMaker.length ? debtSplit.get(sortedMaker[sortedMaker.length - 1].id) : undefined;
  // The most the vault owed at any event, the fee accrued to that event
  // included: the larger of each row's debt before and after it. A
  // liquidation's debt before is what it seized against.
  const peakDebtOwed = useMemo(() => {
    if (!wholeRows) return null;
    let peak = 0;
    for (const e of sortedMaker) {
      const d = e.context.data;
      if (d.debtAfter == null) return null;
      const after = Number(d.debtAfter);
      const before = after - (Number(d.debtChange) || 0);
      peak = Math.max(peak, after, before);
    }
    return peak;
  }, [sortedMaker, wholeRows]);
  const cardView = useMemo<MakerVaultView | null>(
    () =>
      view && !(servedFolders?.length ?? 0)
        ? {
            ...view,
            drawnDai: lastSplit?.drawnAfter ?? null,
            ...(peakDebtOwed != null && peakDebtOwed > 0 ? { peakDebtDai: peakDebtOwed } : {}),
          }
        : view,
    [view, lastSplit, servedFolders, peakDebtOwed],
  );
  // "12 events in 11 transactions": the count line and the card's counter
  // state one pair. A liquidation is the keeper's transaction, so it is named
  // beside the owner's own.
  const countDetail = useMemo(() => {
    if (!view || !wholeRows) return undefined;
    const grabs = sortedMaker.filter((e) => e.context.data.eventType === "grab").length;
    const tx = view.txCount;
    if (tx + grabs === sortedMaker.length && grabs === 0) return undefined;
    const txWord = `${tx.toLocaleString("en-US")} transaction${tx === 1 ? "" : "s"}`;
    return grabs > 0 ? `: ${txWord} and ${grabs} liquidation${grabs === 1 ? "" : "s"}` : ` in ${txWord}`;
  }, [view, wholeRows, sortedMaker]);

  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  const {
    tl,
    segments,
    readFolderMembers,
    rows: timelineRows,
  } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: makerEvents,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isMakerDAOEvent,
    readGrouped: (span, signal) => fetchMakerGroupedTimeline(vault, { span, signal }),
    readFlat: (span) => fetchMakerTimeline(vault, { span }),
    folderPath: `/api/makerdao/vault/${encodeURIComponent(vault)}/timeline/folder`,
    folderParams: {},
    storageKey: `makerdao-${vault}`,
    protocolKey: "makerdao-vaults",
  });

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchMakerTimeline(vault);
    const served = (res.events ?? []).filter(isMakerDAOEvent);
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [vault]);

  // The Lifetime flows panel replays the vault's whole history
  // (lib/makerdao/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read short of the whole
  // history is a failed read.
  const flowLive = useMemo<MakerLive | null>(() => {
    if (!chainState) return null;
    const rate = Number(chainState.rate) / 1e27;
    return {
      price: chainState.priceUsd,
      ink: chainState.ink,
      debt: chainState.debtDai,
      rate: Number.isFinite(rate) && rate > 0 ? rate : null,
      feeApr: chainState.stabilityFeeApr,
      block: chainState.atBlock > 0 ? chainState.atBlock : null,
    };
  }, [chainState]);
  const flowRisk = useMemo<MakerRisk | null>(
    () =>
      chainState && chainState.atBlock > 0
        ? {
            block: chainState.atBlock,
            mat: chainState.matRatio,
            collateralUsd: chainState.collateralUsd,
            debt: chainState.debtDai,
            liquidationPriceUsd: chainState.liquidationPriceUsd,
          }
        : null,
    [chainState],
  );
  const returnedIds = useMemo(
    () => new Set([...vaultHistory.leftover].filter(([, l]) => l.role === "in").map(([id]) => id)),
    [vaultHistory.leftover],
  );
  const flowColl = view?.collateralSymbol ?? null;
  const flowDebt = ilk ? ilkDebtSymbol(ilk) : null;
  // The event route draws the sub-nav and the event's card beside the shared column (ui-jobs 236).
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const flows = useMakerFlows({
    ilk,
    pending: loading,
    wholeEvents: wholeRows ? makerEvents : null,
    fetchAll: fetchAllHistory,
    collSymbol: flowColl,
    debtSymbol: flowDebt,
    live: flowLive,
    liveSettled: chainSettled,
    returnedIds,
    risk: flowRisk,
    rateLog,
    capped: (cardView ?? view)?.priceCap != null,
  });

  // Market notes: the stretches between two of this vault's own touches where
  // the ilk's stability fee moved at least a percentage point. Both ends are
  // this vault's own rows, but the fee is NOT on them — it is the ilk's last
  // confirmed rate set at or before each, out of the rate log above.
  //
  // On a grouped page `tl.sortedEvents` holds the ungrouped rows only, so the
  // folders the timeline draws are handed over too: a note whose ends enclose
  // one says it spans grouped events (TO-DO-ui-jobs 218).
  const noteFolders = useMemo(
    () =>
      timelineRows
        ? timelineRows.flatMap((row) =>
            row.kind === "folder"
              ? [{ firstBlock: row.folder.firstBlock, lastBlock: row.folder.lastBlock, count: row.folder.count }]
              : [],
          )
        : undefined,
    [timelineRows],
  );
  const notes = useMemo<MarketNote[]>(
    () =>
      market
        ? [...makerRateStepNotesFor(tl.sortedEvents, rateLog, market, noteFolders)].sort(
            (a, b) => a.to.block - b.to.block,
          )
        : [],
    [tl.sortedEvents, rateLog, market, noteFolders],
  );

  // The live note: this vault's own newest rated row against the Jug's own fee
  // read at the head. Open vaults only, and only once the chain overlay has
  // answered — it is the sole source of both the live fee and the block it was
  // read at. A fee that has not moved since the last touch draws no note
  // (`liveNoteStated`).
  const vaultOpen = view?.status === "open";
  const liveNotes = useMemo<MarketNote[]>(() => {
    if (!market || !vaultOpen) return [];
    if (!chainState || chainState.stabilityFeeApr == null || !(chainState.atBlock > 0)) return [];
    const note = liveMakerRateStepNote(
      tl.sortedEvents,
      rateLog,
      market,
      {
        aprPct: chainState.stabilityFeeApr,
        block: chainState.atBlock,
        timestamp: chainState.blockTimestamp,
        debtNow: chainState.debtDai,
      },
      noteFolders,
    );
    return note ? [note] : [];
  }, [market, vaultOpen, chainState, tl.sortedEvents, rateLog, noteFolders]);

  // While the vault is open and either the chain read or the rate log is still
  // in flight, the timeline holds the live slot rather than settling without
  // one — a live note that appears a beat late reads as a page still loading,
  // not as a fee that has only just started existing.
  const liveNotesPending = makerLiveNotePending({
    open: vaultOpen,
    chainSettled,
    ilk: fixture ? null : ilk,
    rateLog: rateLogRead,
  });

  // A closed vault's prices: the ilk's OSM price at the closing block, which
  // the index carries on grab rows only. A vault its owner closed has no read
  // there, and the dropdown is left out.
  const closing = useMemo(() => {
    if (!view || view.status === "open") return undefined;
    return closingPricesAt(makerEvents, (row) => {
      const usd = row.context.data.priceAtBlock?.usd;
      return usd != null && usd > 0 ? [{ symbol: view.collateralSymbol, price: usd }] : undefined;
    });
  }, [view, makerEvents]);

  // The vault as its last life has it, for the menu's status and the exports;
  // the overview works it out from the same rows.
  const lifeView = useMemo(
    () => cardView && makerLifeView(cardView, flows.lifeRows ? makerLife(flows.lifeRows, vaultHistory.auctions) : null),
    [cardView, flows.lifeRows, vaultHistory.auctions],
  );
  // What auctions returned to the owner's balance inside MakerDAO and no row
  // put back into the vault.
  const returnedWaiting = useMemo(
    () =>
      flows.lifeRows
        ? makerReturned(flows.lifeRows, vaultHistory.auctions).reduce((t, r) => t + (r.waiting ? r.amount : 0), 0)
        : 0,
    [flows.lifeRows, vaultHistory.auctions],
  );

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports = view
    ? makerdaoExports({
        // The card's view: it carries the principal the fee split needs.
        view: lifeView ?? view,
        events: makerEvents,
        notes,
        liveNotes,
        csvFilename: `makerdao-${vault}-activity.csv`,
        // A folder's members are not in `makerEvents`, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        history: markdownHistoryScope(historyWindow, makerEvents, servedFolders),
        scopeNote: exportScopeNote(historyWindow, makerEvents, "this vault's whole history", servedFolders),
      })
    : null;

  // The minimum ratio at the vault's newest event; null until that event's read
  // lands, and where it does not.
  const matThen = useMemo(
    () => makerMatAtNewest(sortedMaker, servedFolders, vaultHistory.ilkAt),
    [sortedMaker, servedFolders, vaultHistory.ilkAt],
  );

  const priceAssets: LatestPriceAsset[] =
    view && view.priceUsd != null && view.priceUsd > 0
      ? [
          {
            symbol: view.collateralSymbol,
            price: view.priceUsd,
            // LockStake's feed is capped: the figure is the lower of the cap
            // and the oracle, so "oracle price" would misname it.
            ...(view.priceCap
              ? {
                  tip: `Maker's price for ${view.collateralSymbol} at the latest block: the oracle's, capped by governance at ${usdPrice(view.priceCap.capUsd)}${view.priceCap.oracleUsd != null ? ` (the oracle reads ${usdPrice(view.priceCap.oracleUsd)})` : ""}.`,
                }
              : {}),
          },
        ]
      : [];
  const closed = view != null && view.status !== "open";
  const owner = cardView?.owner ?? null;
  const topRow = (
    <DetailTopRow
      session="makerdao"
      owner={{ wallet: owner, pending: loading || !chainSettled, searchedName: searchedNameFor(searched, owner) }}
      assets={priceAssets}
      closed={closed}
      closing={closing}
      // The overview's menu holds the exports; an event page draws no Tools.
      tools={false}
      {...(onEventPage ? {} : { showPrices: false, showStamp: false })}
    />
  );
  if (loading)
    return (
      <div className="py-8 space-y-6">
        {topRow}
        <DetailBodySkeleton />
      </div>
    );

  const noun = POSITION_NOUN.makerdao;
  const id = cardView ? (cardView.cdpId ?? cardView.urn) : vault;
  const named = { market: cardView?.ilk, noun, id };
  const identityText = () => positionTitle("MakerDAO", named);
  const name = positionName(named).text;
  const overview = cardView ? (
    <MakerdaoFirstView
      v={cardView}
      lifeRows={flows.lifeRows}
      auctions={vaultHistory.auctions}
      ilkAt={vaultHistory.ilkAt}
      priceAssets={closed ? (closing?.assets ?? []) : priceAssets}
      pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
      menu={
        <DetailMenu
          pill={{ noun }}
          menu={{
            leading: () => (
              <FirstViewMenuRows
                noun={noun}
                status={STATUS[lifeView?.status ?? cardView.status]}
                wallet={cardView.owner}
                id={{ full: id, short: shortPositionId(id) }}
                pagePath={`/ethereum/makerdao/${id}`}
                identityText={identityText}
                name={name}
              >
                <ToolsMenuItem
                  icon={<Icon name="arrow-right" size={16} />}
                  title={cardView.ilk}
                  subtitle="The collateral type's page"
                  href={makerIlkHref(cardView.ilk)}
                  internal
                  item="ilk"
                />
              </FirstViewMenuRows>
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
  );
  return (
    <MakerdaoPositionPage
      vault={vault}
      ilk={ilk}
      view={cardView}
      heading={topRow}
      overview={overview}
      notice={cardView ? makerVaultNotice(cardView, matThen, returnedWaiting) : null}
      onEventPage={onEventPage}
      history={vaultHistory}
      prices={flows.prices}
      facts={flows.facts}
      flows={{ read: flows.read, timeline: flows.timeline, over: flows.over }}
      focus={flows.focus}
      tl={tl}
      closed={view?.status !== "open"}
      countDetail={countDetail}
      notes={notes}
      liveNotes={liveNotes}
      liveNotesPending={liveNotesPending}
      segments={segments}
      readFolderMembers={readFolderMembers}
      emptyLabel={tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined}
    />
  );
}
