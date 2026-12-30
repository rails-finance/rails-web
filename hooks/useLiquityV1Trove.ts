"use client";

// A Liquity V1 Trove page's reads: the tail the server seeded or the browser
// reads, the life the URL names, the live contract read, the events' receipts,
// what the ending left the owner, the timeline and the flows. The page draws
// them (components/protocol/liquity-v1/position-page.tsx).
//
// A position is one life of a wallet's Trove, (wallet, epoch). The live read
// (/api/chain/liquity-v1/position) describes the current Trove, so only an
// open life takes its figures; a closed one takes its price alone. It is an
// effect of its own, so the first paint never waits on it, and a stale answer
// leaves its figures off. A page opened from a fixture is handed its live read
// and its receipts and makes no read.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { usePageFixture } from "@/components/shared/page-fixture";
import { useReportPositionRead } from "@/components/shared/position-read";
import { viewFromSummary, type LiquityV1PositionView } from "@/components/protocol/liquity-v1/liquity-v1-position-card";
import { useLiquityDailyPrices } from "@/hooks/useLiquityDailyPrices";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { fetchLiquityV1Position, type LiquityV1PositionChainResponse } from "@/lib/api/fetch-liquity-v1-position";
import { fetchLiquityV1Positions } from "@/lib/api/fetch-liquity-v1-positions";
import { fetchLiquityV1Timeline } from "@/lib/api/fetch-liquity-v1-timeline";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import { liquityV1RedemptionTotals } from "@/lib/liquity-v1/economics";
import { redemptionSplit } from "@/lib/liquity-v1/event-figures";
import type { LiquityV1EndedBy } from "@/lib/liquity-v1/event-templates";
import { liquityV1FlowEvents, liquityV1FlowTxs } from "@/lib/liquity-v1/flows";
import { liquityV1OutcomeTxs, liquityV1OwnerOutcome } from "@/lib/liquity-v1/owner-outcome";
import {
  keepServedReads,
  seedLiquityV1Reads,
  useLiquityV1EventReads,
  useLiquityV1EventReadState,
  useLiquityV1SurplusState,
  type LiquityV1SeededReads,
} from "@/lib/liquity-v1/use-event-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { NATIVE } from "@/lib/shared/asset-roster";
import { collSurplusClaimEvent } from "@/lib/shared/liquity-coll-surplus-claim";
import { liquityV1SurplusUnread } from "@/lib/liquity-v1/surplus-unread";
import { liquityFlowTimeline, liquityFocusEvents } from "@/lib/shared/liquity-flows";
import { startLiveRead } from "@/lib/shared/live-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { TIMELINE_WINDOW_ROWS, type TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { isLiquityV1Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { LiquityV1PositionSummary } from "@/lib/sources/api/liquity-v1-positions";

/** The server read's tail. */
export interface LiquityV1TroveSeed {
  /** Lower-cased and address-shaped: the route answers anything else with a
   *  404. */
  wallet: string;
  /** `?epoch=`, decoded on the server so the document renders the life the
   *  URL names. */
  epochParam: string | null;
  /** Every life this wallet has had; null where the server seeded no tail
   *  (lib/liquity-v1/position-page-data.ts). */
  initialSummaries: LiquityV1PositionSummary[] | null;
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered: the
   *  browser reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A fixture's live read. */
  initialChain?: LiquityV1PositionChainResponse | null;
  /** A fixture's receipt reads. */
  initialReads?: LiquityV1SeededReads;
}

export function useLiquityV1Trove(seed: LiquityV1TroveSeed) {
  const { wallet, epochParam } = seed;
  const fixture = usePageFixture() != null;
  // Before any card's own read: a child's effects run first.
  useState(() => {
    if (seed.initialReads) seedLiquityV1Reads(wallet, seed.initialReads);
    if (seed.initialEvents) keepServedReads(wallet, seed.initialEvents);
  });
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(seed.initialEvents, seed.initialPositionsFailed));
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  // What the window and the roster last said, across rounds: a retry may read
  // only one of them.
  const seen = useRef<{ count: number | null; cut: number | null }>({
    count: seed.initialSummaries?.length ?? null,
    cut: seed.initialCutoffBlock,
  });
  const [summaries, setSummaries] = useState<LiquityV1PositionSummary[]>(seed.initialSummaries ?? []);
  const [events, setEvents] = useState<BaseActivityEvent[]>(seed.initialEvents ?? []);
  // Where the window opened; null where the rows are the whole history.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(seed.initialCutoffBlock);
  // The body waits for the timeline; a roster read alone lands in place.
  const [loading, setLoading] = useState(seed.initialEvents == null);
  // The browser's read failed after the server's: the history slot says so,
  // with a retry (`tailTry`).
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  const [chain, setChain] = useState<LiquityV1PositionChainResponse | null>(seed.initialChain ?? null);
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  // The live read has returned or failed: until then the ratio waits.
  const [chainSettled, setChainSettled] = useState(fixture);

  // Each leg the server did not seed is read on its own, so one failing does
  // not drop the other.
  useEffect(() => {
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      const got = await readTailLegs(need.current, {
        positions: () => fetchLiquityV1Positions({ wallet, limit: 100 }),
        timeline: () => fetchLiquityV1Timeline(wallet, { recent: TIMELINE_WINDOW_ROWS, life: epochParam }),
      });
      if (cancelled) return;
      if (got.positions) {
        setSummaries(got.positions.data);
        seen.current.count = got.positions.data.length;
      }
      if (got.timeline) seen.current.cut = got.timeline.cutoffBlock ?? null;
      // The window is cut at the wallet and the page draws one life, so a
      // windowed wallet with several lives reads its whole history
      // (lib/liquity-v1/position-page-data.ts).
      const lifeScoped = seen.current.cut != null && seen.current.count != null && seen.current.count !== 1;
      let rows = got.timeline;
      let cleared = false;
      if (lifeScoped && (got.positions || got.timeline)) {
        try {
          rows = await fetchLiquityV1Timeline(wallet, { life: epochParam });
          seen.current.cut = rows.cutoffBlock ?? null;
        } catch (err) {
          got.failed.timeline = true;
          got.errors.push(err);
          rows = undefined;
          cleared = true;
        }
        if (cancelled) return;
      }
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (rows) {
        keepServedReads(wallet, rows.events ?? []);
        setEvents(rows.events ?? []);
        setCutoffBlock(rows.cutoffBlock ?? null);
      } else if (cleared) {
        setEvents([]);
        setCutoffBlock(null);
      }
      if (got.errors.length) {
        console.error("liquity-v1 position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the overview's slot has
        // its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet, epochParam, tailTry]);

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: seed.initialOpening,
    path: "/api/liquity-v1/timeline/summary",
    params: { wallet },
  });
  const whole = historyWindow.state === "whole";

  useEffect(() => {
    if (fixture) return;
    return startLiveRead(() => fetchLiquityV1Position({ wallet }), {
      answer: setChain,
      settled: () => setChainSettled(true),
    });
  }, [fixture, wallet]);

  // The life `?epoch=` names, else the latest.
  const epochNum = epochParam != null && epochParam !== "" ? Number(epochParam) : null;
  const selected =
    (epochNum != null ? summaries.find((s) => s.epoch === epochNum) : undefined) ??
    [...summaries].sort((a, b) => b.epoch - a.epoch)[0];
  // Until the roster answers, the ?epoch= param slices the rows on its own.
  const epoch =
    selected?.epoch ?? (positionsLeg !== "ready" && epochNum != null && Number.isFinite(epochNum) ? epochNum : null);
  const indexed = useMemo(() => (selected ? viewFromSummary(selected) : null), [selected]);
  const open = indexed?.status === "open";
  const ofLife = useCallback(
    (rows: BaseActivityEvent[]) =>
      rows.filter(isLiquityV1Event).filter((e) => epoch == null || e.context.data.epoch === epoch),
    [epoch],
  );
  const lifeEvents = useMemo(() => ofLife(events), [ofLife, events]);

  // The life's whole history, for the CSV of a page that holds a window.
  // `missing`: the rows the index's ceiling cut.
  const readAll = useCallback(async () => {
    const res = await fetchLiquityV1Timeline(wallet, { life: epochParam });
    const served = res.events ?? [];
    keepServedReads(wallet, served);
    return { events: served, missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0) };
  }, [wallet, epochParam]);
  const fetchAllHistory = useCallback(async () => {
    const { events: served, missing } = await readAll();
    return { events: ofLife(served), missing };
  }, [readAll, ofLife]);

  // A life that ended in a full redemption or a liquidation may have left ETH
  // in the CollSurplusPool, and its claim is a row of its own: the index
  // records the credit alone.
  const lastRow = lifeEvents.length > 0 ? lifeEvents[lifeEvents.length - 1] : null;
  const lastType = lastRow?.context.data.eventType ?? null;
  const closingTx =
    indexed != null &&
    !open &&
    lastRow != null &&
    (lastType === "liquidation" || (lastType === "redemption" && Number(lastRow.context.data.debtAfter) <= 1e-9))
      ? lastRow.txHash
      : null;
  const {
    surplus,
    credit,
    pending: surplusPending,
    failed: surplusFailed,
  } = useLiquityV1SurplusState(closingTx, wallet);
  // The closing receipt says whether ETH was left where the pool's read failed.
  const receiptTx = surplusFailed && lastType === "liquidation" ? (closingTx ?? undefined) : undefined;
  const { read: closingReceipt, pending: receiptPending } = useLiquityV1EventReadState(receiptTx, wallet);
  const surplusUnread =
    surplusFailed && lastRow && !(receiptTx && receiptPending)
      ? liquityV1SurplusUnread(lastRow.context.data, closingReceipt)
      : null;
  // The read builds a fresh object each render, so the row is keyed on the
  // claim's own figures.
  const claimNow = collSurplusClaimEvent({
    source: surplus,
    family: "liquity-v1",
    protocolName: "Liquity V1",
    chainId: MAINNET_CHAIN_ID,
    symbol: "ETH",
    address: NATIVE,
    owner: wallet,
    creditTx: closingTx,
    creditKind: lastType === "liquidation" ? "liquidation" : "redemption",
    creditAt: lastRow?.timestamp ?? null,
  });
  const claimKey = claimNow
    ? `${claimNow.id}:${claimNow.context?.protocol === "liquity-coll-surplus-claim" ? claimNow.context.data.paidRaw : ""}`
    : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const claimRow = useMemo(() => claimNow, [claimKey]);
  const tl = useTimelineEvents(
    useMemo(() => (claimRow ? [...lifeEvents, claimRow] : lifeEvents), [lifeEvents, claimRow]),
    {
      size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
      storageKey: `liquity-v1-${wallet}-${epoch ?? "all"}`,
      protocolKey: "liquity-v1",
      window: historyWindow,
    },
  );

  // The flows replay the life's whole history: a windowed page reads the
  // wallet's once, and a read the row ceiling cut short is a failed read.
  const [flowHistory, setFlowHistory] = useState<{ events: BaseActivityEvent[] | null; read: FlowsRead }>({
    events: null,
    read: "reading",
  });
  useEffect(() => {
    if (whole) return;
    let cancelled = false;
    readAll()
      .then(({ events: served, missing }) => {
        if (!cancelled)
          setFlowHistory(missing > 0 ? { events: null, read: "failed" } : { events: served, read: "done" });
      })
      .catch((err) => {
        console.warn("Lifetime flows history not read:", err);
        if (!cancelled) setFlowHistory({ events: null, read: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [whole, readAll]);
  /** The life's every row, once the page holds them. */
  const lifeRows = useMemo(
    () => (whole ? lifeEvents : flowHistory.events ? ofLife(flowHistory.events) : null),
    [whole, lifeEvents, flowHistory.events, ofLife],
  );
  const flowRows = useMemo(() => lifeRows ?? [], [lifeRows]);

  // What a liquidated life left its owner, from its draws' receipts.
  const liquidatedRows = indexed?.status === "liquidated" ? lifeRows : null;
  const outcomeReads = useLiquityV1EventReads(
    useMemo(() => (liquidatedRows ? liquityV1OutcomeTxs(liquidatedRows) : null), [liquidatedRows]),
    wallet,
    flowRows,
  );
  const ownerOutcome = useMemo(
    () => (liquidatedRows ? liquityV1OwnerOutcome(liquidatedRows, outcomeReads) : null),
    [liquidatedRows, outcomeReads],
  );
  const priceNow = chain && !chain.chainStale && chain.price > 0 ? chain.price : null;
  const redemptions = lifeRows
    ? liquityV1RedemptionTotals(
        lifeRows,
        epoch,
        surplus && closingTx ? { tx: closingTx, raw: surplus.surplusRaw } : null,
      )
    : null;
  /** How a closed life ended, from its last event. */
  const endedBy: LiquityV1EndedBy | null =
    indexed?.status === "closed" && lastRow ? (lastType === "redemption" ? "redemption" : "owner") : null;

  // An owner's close carries no price: its receipt read has the PriceFeed's
  // at that block.
  const closeTx =
    indexed != null && !open && lastRow && !(lastRow.context.data.priceAtBlock?.usd ?? 0) ? lastRow.txHash : undefined;
  const { read: closeRead } = useLiquityV1EventReadState(closeTx, closeTx ? wallet : undefined);

  // The open life's balances are the live read's, pending redistributions
  // included.
  const live = open && chain?.troveStatus === "active" ? chain : null;
  const view = useMemo<LiquityV1PositionView | null>(
    () =>
      indexed && live
        ? { ...indexed, collateral: live.coll, debt: live.debt, atBlock: live.blockNumber, readBy: serverReadOf(live) }
        : indexed,
    [indexed, live],
  );

  // The owner's transactions' receipts: each event's price at its block and
  // each draw's borrowing fee.
  const flowTxs = useMemo(() => (lifeRows ? liquityV1FlowTxs(lifeRows) : null), [lifeRows]);
  const flowReads = useLiquityV1EventReads(flowTxs, wallet, flowRows);
  // ETH's price at each day's close: Liquity V2's WETH branch, from 19 May 2025.
  const daily = useLiquityDailyPrices("WETH");
  const mapped = useMemo(
    () =>
      liquityV1FlowEvents({
        events: flowRows,
        reads: flowReads,
        asked: flowTxs && new Set(flowTxs),
        daily: daily.obs,
        surplus: surplus && closingTx ? { tx: closingTx, eth: surplus.surplus, raw: surplus.surplusRaw } : null,
        closing: closingTx ? { tx: closingTx, credit, read: closingReceipt } : null,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flowRows, flowTxs, flowReads, daily.obs, closingTx, surplus?.surplus, surplus?.surplusRaw, credit, closingReceipt],
  );
  // Set on mount, so the server's render and the first client render agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const surplusClaimed = surplus?.claimed != null;
  // What an ending left its owner divides the collateral that left: the figures wait for its read.
  const surplusOut = surplusPending || (receiptTx != null && receiptPending);
  const ready = now != null && daily.settled && flowReads != null && !surplusOut;
  const over = useCallback(
    (only: ReadonlySet<string>) =>
      now == null
        ? null
        : liquityFlowTimeline(mapped.events, {
            collSymbol: "ETH",
            debtSymbol: "LUSD",
            family: "v1",
            surplusClaimed,
            now,
            dailyColl: daily.obs,
            live: null,
            only,
          }),
    [mapped, surplusClaimed, now, daily.obs],
  );
  const timeline = useMemo(
    () =>
      !ready || mapped.events.length === 0
        ? null
        : liquityFlowTimeline(mapped.events, {
            collSymbol: "ETH",
            debtSymbol: "LUSD",
            family: "v1",
            // The Trove's liquidation level at the 110% minimum.
            priceView: { collateralType: "ETH" },
            surplusClaimed,
            now,
            dailyColl: daily.obs,
            live: open
              ? {
                  price: priceNow,
                  ...(priceNow != null && chain ? { block: chain.blockNumber } : {}),
                  ...(live
                    ? {
                        coll: live.coll,
                        debt: live.debt,
                        redistColl: live.pendingEthReward,
                        redistDebt: live.pendingLusdReward,
                      }
                    : {}),
                }
              : null,
          }),
    [ready, mapped, surplusClaimed, now, daily.obs, open, priceNow, chain, live],
  );
  const focusEvents = useMemo(() => liquityFocusEvents(mapped.events, "ETH", "LUSD", "v1"), [mapped]);
  // The receipts are read once the history is in hand, so a history that was
  // not read has none to wait for.
  const flowsRead: FlowsRead = !whole && flowHistory.read !== "done" ? flowHistory.read : ready ? "done" : "reading";
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), timeline, flowsRead);

  return {
    view,
    epoch,
    /** The life's place among the wallet's, oldest first. */
    life:
      epoch != null && summaries.length > 0
        ? { n: summaries.filter((s) => s.epoch < epoch).length + 1, of: summaries.length }
        : null,
    loading,
    tailFailed,
    positionsLeg,
    retry: useCallback(() => setTailTry((n) => n + 1), []),
    /** The live read, on an open life. */
    chain: open ? chain : null,
    /** The live read where the Trove is active. */
    live,
    chainSettled,
    priceNow,
    events: lifeEvents,
    historyWindow,
    whole,
    fetchAllHistory,
    closingTx,
    surplus,
    /** What the closing transaction credited the owner in wei, "0" where nothing;
     *  null where it was not read. */
    credit,
    /** What was left over, where the pool's read failed. */
    surplusUnread,
    claimRow,
    ownerOutcome,
    redemptions,
    endedBy,
    closeRead,
    flows: {
      timeline,
      over,
      read: flowsRead,
      mapped,
      dailyFailed: daily.failed,
      hasReceipts: flowReads != null,
      /** `mapped` once the whole history and its receipts are held. */
      held: lifeRows != null && flowReads != null && !surplusOut ? mapped : null,
      focus,
    },
    tl,
  };
}
