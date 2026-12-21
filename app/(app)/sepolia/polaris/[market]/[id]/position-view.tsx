"use client";

// Polaris CDP detail — chain-state-first, the 3-section anatomy (card →
// economics → timeline). The route is TWO segments because a CDP id is only
// unique within its market.
//
// THE CHAIN OVERLAY IS THE PRIMARY TRUTH here (the 0006 carve-out): the card,
// the ratio, the rate, the pending legs and the collateral's USD all read the
// cdpManager's own getters and the protocol's own price feed at the latest
// Sepolia block via /api/chain/polaris/position. The indexed backend
// contributes the history, the peaks, the counts and — for a burned NFT —
// which terminal state it reached; while the index has no answer for this CDP
// its surfaces state PENDING plainly rather than fabricate.
//
// Units are native everywhere; the one dollar figure is the protocol's own
// feed, and the header line says "Sepolia testnet" once.

import { shownComposedPrice } from "@/lib/shared/shown-usd";
import { SectionSidebar } from "@/components/shared/section-sidebar";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useEffect, useMemo, useRef, useState } from "react";
import { readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { useParams } from "next/navigation";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isPolarisEvent } from "@/lib/shared/types/event-shape";
import { previousEventById } from "@/lib/shared/event-order";
import { fetchPolarisPositionSummary } from "@/lib/api/fetch-polaris-positions";
import { polarisSummaryFromEvents } from "@/lib/polaris/summary-from-events";
import { fetchPolarisTimeline } from "@/lib/api/fetch-polaris-timeline";
import { fetchPolarisChainPosition, type PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
import type { PolarisPositionSummary } from "@/lib/sources/api/polaris-positions";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { PolarisEventCard } from "@/components/protocol/polaris/polaris-event-card";
import {
  PolarisPositionCard,
  polarisOwnerWrap,
  viewFromChain,
  mergeChainAndSummary,
  viewFromSummary,
  type PolarisPositionView as PolarisView,
} from "@/components/protocol/polaris/polaris-position-card";
import { PolarisPositionExplanation } from "@/components/protocol/polaris/polaris-position-explanation";
import { polarisLifetime } from "@/lib/polaris/economics";
import { polarisSinceLastTouch } from "@/lib/polaris/since-last-touch";
import { isAgainstHoldingNone, polarisAgainstHolding } from "@/lib/polaris/against-holding";
import { polarisPsmGapNotes } from "@/lib/polaris/psm-gap";
import { polarisHoldersAt, polarisTouchRuns } from "@/lib/polaris/touch-runs";
import { PolarisSinceLastTouchRow } from "@/components/protocol/polaris/polaris-since-last-touch";
import { polarisPsmOutcome } from "@/lib/polaris/economics-explanation";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { PolarisFlowsNote, polarisFlowsContent } from "@/components/protocol/polaris/polaris-flows-note";
import { usePolarisFlows } from "@/hooks/usePolarisFlows";
import { PETH, POLARIS_MARKET_CONFIG, POLARIS_TESTNET_CLOSED, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { formatDate } from "@/lib/date";
import { closingPricesAt, DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import {
  TimelineActivityHeader,
  CHAIN_TRUTH_DISPLAY_ITEMS,
  PETH_ACCOUNT_LINKS_ITEM,
} from "@/components/shared/timeline-toolbar";
import { polarisExports } from "@/components/protocol/polaris/polaris-export-menu";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { rateStepNotesFor, liveRateStepNote, type MarketNote } from "@/lib/shared/market-note";
import { curvePriceAtBlockProv, liveCurvePriceProv, liveMedianiserProv } from "@/lib/polaris/live-provenance";
import { POLARIS_XAU_FALLBACK } from "@/lib/polaris/price-notes";
import { usePolarisUiState } from "@/hooks/usePolarisUiState";
import { polarisExplorer } from "@/lib/polaris/explorer";
import { polarisOwnerMenuItems } from "@/components/protocol/polaris/polaris-owner-menu";
import { polarisTrail } from "@/components/protocol/polaris/polaris-trail";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the cards and panels it composes (DetailTopRow, PolarisPositionCard, LifetimeFlowsPanel, SectionSidebar and the timeline's cards), which hold the receipts scopes; only a date sits outside them";

/** What the ETH/USD row is, and why it is in the menu. */
const ETH_USD_LABEL = "ETH/USD: the protocol's medianiser";

/** The card's "Peak" peaks, with the liquidation's own state
 *  counted: the index takes its peaks over each touch's resulting figures, and
 *  a liquidation's resulting figures are zero — the collateral and debt it
 *  seized and cleared, after the pending legs settled, are the CDP's last and
 *  often its largest state. */
function withLiquidationPeaks(v: PolarisView, events: BaseActivityEvent[]): PolarisView {
  let coll = v.peakColl;
  let debt = v.peakDebt;
  let surplus = 0;
  let surplusInfo: PolarisView["surplusInfo"];
  let found = false;
  for (const e of events) {
    if (!isPolarisEvent(e) || e.context.data.eventType !== "liquidate") continue;
    found = true;
    coll = Math.max(coll, Number(e.context.data.collLiquidated ?? 0) || 0);
    debt = Math.max(debt, Number(e.context.data.debtLiquidated ?? 0) || 0);
    surplus += Number(e.context.data.collSurplus ?? 0) || 0;
    surplusInfo = { ctx: e.context.data.surplus, txHash: e.txHash, blockNumber: e.blockNumber };
  }
  return found ? { ...v, peakColl: coll, peakDebt: debt, peaksCountLiquidation: true, surplus, surplusInfo } : v;
}

interface PolarisPositionViewProps {
  market: PolarisMarket;
  cdpId: string;
  initialSummary: PolarisPositionSummary | null;
  /** The index lane's history. `null` means the server could not read it, and
   *  the effect below reads it exactly as this page always did — the index
   *  surfaces stay PENDING until it lands. An EMPTY array is a real answer. */
  initialEvents: BaseActivityEvent[] | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the history is seeded, `initialSummary`
   *  is its reduction, and the mount reads the positions leg alone. */
  initialPositionsFailed?: boolean;
}

/** The preset and "Mark pETH account links" (ui-jobs 872). */
const POLARIS_POSITION_DISPLAY_ITEMS = [...CHAIN_TRUTH_DISPLAY_ITEMS, PETH_ACCOUNT_LINKS_ITEM];

export default function PolarisPositionView({
  market,
  cdpId,
  initialSummary,
  initialEvents,
  initialPositionsFailed = false,
}: PolarisPositionViewProps) {
  // The index legs still to read: the unseeded ones, then the ones a read
  // failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The listing row once a client read of it answers (null: answered with no
  // row), so a retry that reads the history alone still prefers it.
  const rowRef = useRef<PolarisPositionSummary | null | undefined>(undefined);
  // The history the summary reduces when no row names the CDP: the seeded one
  // until a client read replaces it.
  const eventsRef = useRef<BaseActivityEvent[]>(initialEvents ?? []);
  const [chain, setChain] = useState<PolarisChainResponse | null>(null);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  const [chainSettled, setChainSettled] = useState(false);
  const [summary, setSummary] = useState<PolarisPositionSummary | null>(initialSummary);
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  const [indexPending, setIndexPending] = useState(initialEvents == null);
  // The client read of the index lane failed too (the server's had already):
  // the history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  const stable = POLARIS_MARKET_CONFIG[market].stable.symbol;
  // The event route draws the sub-nav and the timeline alone: the card in page
  // mode beside the shared side column (ui-jobs 236, 307).
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;

  // Whether the reader left the card's Explanation pane open on THIS CDP.
  // Per CDP, not per explorer: a reader studying one position wants its
  // narration back, and does not want it forced open on every CDP they then
  // glance at. The page is keyed on `${market}:${id}` (page.tsx), so a client
  // navigation remounts this and the hook re-reads for the new CDP.
  const { explanationOpen, setExplanationOpen } = usePolarisUiState(`${market}-${cdpId}`);

  // The chain lane — the CDP's own getters at head, the page's primary truth.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchPolarisChainPosition({ market, cdpId });
        if (!cancelled) {
          if (!data.chainStale) setChain(data);
          setChainSettled(true);
        }
      } catch {
        if (!cancelled) setChainSettled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [market, cdpId]);

  // The index lane — history + what head state cannot say. A failure leaves
  // these surfaces in their explicit PENDING state, never fabricated. Each leg
  // the server did not seed is read on its own; a retry (`tailTry`) reads the
  // legs that failed. A failed row read is not a failed index: the summary
  // falls back to the history's reduction, as it always has, and the row is
  // read again with the next retry.
  useEffect(() => {
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    setTailFailed(false);
    (async () => {
      const got = await readTailLegs(need.current, {
        positions: () => fetchPolarisPositionSummary(market, cdpId),
        timeline: () => fetchPolarisTimeline(market, cdpId),
      });
      if (cancelled) return;
      need.current = got.failed;
      // Kept even beside a failed history, so the retry that reads the
      // history alone still has it.
      if (got.positions !== undefined) rowRef.current = got.positions;
      if (got.failed.positions) console.error("polaris detail row read failed:", ...got.errors);
      if (got.failed.timeline) {
        console.error("polaris detail index fetch failed:", ...got.errors);
        setIndexPending(true);
        setTailFailed(true);
        return;
      }
      if (got.timeline) {
        eventsRef.current = got.timeline.events ?? [];
        setEvents(eventsRef.current);
        setIndexPending(false);
      }
      // The listing row when it names this CDP; the timeline's own reduction
      // otherwise (lib/polaris/summary-from-events.ts).
      setSummary(rowRef.current ?? polarisSummaryFromEvents(market, cdpId, eventsRef.current));
    })();
    return () => {
      cancelled = true;
    };
  }, [market, cdpId, tailTry]);

  // Chain-first view, index-merged when it lands; index-only while RPC is down.
  const view = useMemo<PolarisView | null>(() => {
    if (chain) {
      const v = viewFromChain(chain);
      return summary ? withLiquidationPeaks(mergeChainAndSummary(v, summary), events) : v;
    }
    // `!chainSettled` is the index lane's `pending` flag — the same one the
    // listing passes while its market-board read is in flight. Without it the
    // three slots only the overlay can fill (the ratio, the collateral's USD
    // footnote, the rate line) rendered a DASH for the second the read takes
    // and then flipped to a figure, which states "there is none" and then
    // corrects itself. With it they hold a pulse, and settle to the dash if
    // the overlay never answers.
    return summary ? withLiquidationPeaks(viewFromSummary(summary, undefined, !chainSettled), events) : null;
  }, [chain, summary, chainSettled, events]);

  // An open CDP on the closed testnet whose head read did not answer.
  const headUnanswered =
    POLARIS_TESTNET_CLOSED.state === "closed" && chainSettled && chain == null && view?.status === "open";

  const polarisEvents = useMemo(() => events.filter(isPolarisEvent), [events]);
  // A transfer row is a cdp NFT Transfer between two wallets; the mint and
  // burn ride the open and close (ui-jobs 702).
  const polarisChangedHands = useMemo(
    () => polarisEvents.some((e) => e.context.data.eventType === "transfer"),
    [polarisEvents],
  );
  // Each card's previous event, a transfer passed over: it moves no figure.
  const previousById = useMemo(
    () => previousEventById(polarisEvents, (e) => e.context.data.eventType !== "transfer"),
    [polarisEvents],
  );

  // The CDP's summed ledger over its whole life — the closed/liquidated
  // explanation's lifetime bullet and the PSM outcome strip both read it,
  // computed once here from the same event list.
  const lifetime = useMemo(() => (polarisEvents.length > 0 ? polarisLifetime(polarisEvents) : null), [polarisEvents]);

  // The live window between the CDP's last touch and the head block, split
  // into the feed's effect and the protocol's — null wherever that split is
  // not a fact (see lib/polaris/since-last-touch.ts), and then nothing draws.
  const sinceTouch = useMemo(
    () => (chain && polarisEvents.length > 0 ? polarisSinceLastTouch(chain, polarisEvents) : null),
    [chain, polarisEvents],
  );

  // "Against holding pETH": the index's lifetime legs with the head read's
  // figures and feed (lib/polaris/against-holding.ts); pending while either
  // read is in flight, and no row where the index did not answer.
  const againstHolding = useMemo(
    () =>
      tailFailed
        ? null
        : !chainSettled || indexPending
          ? ("pending" as const)
          : polarisAgainstHolding(polarisEvents, chain),
    [chain, chainSettled, indexPending, tailFailed, polarisEvents],
  );

  // The holder at each event, and the touch runs that read it (ui-jobs 404).
  const ownerAtOpen = summary?.ownerAtOpen;
  const holders = useMemo(() => polarisHoldersAt(polarisEvents, ownerAtOpen), [polarisEvents, ownerAtOpen]);
  const touchRuns = useMemo(() => polarisTouchRuns((id) => holders.get(id)), [holders]);

  const tl = useTimelineEvents(polarisEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `polaris-${market}-${cdpId}`,
    protocolKey: "polaris",
  });

  // Market notes: the stretches between two of this CDP's own touches where
  // the market's primary rate moved at least a percentage point
  // (lib/shared/market-note.ts). Both ends are this CDP's own rows — the
  // rate is already on them — so this needs nothing the timeline doesn't
  // already hold.
  // With them, the PSM's trades in each closed gap between touches, one row
  // per touch that wrote a share (lib/polaris/psm-gap.ts, ui-jobs 402).
  const notes: MarketNote[] = useMemo(
    () => [
      ...rateStepNotesFor(tl.sortedEvents, {
        key: market,
        stableSymbol: stable,
        cdpManager: POLARIS_MARKET_CONFIG[market].cdpManager,
      }),
      ...polarisPsmGapNotes(tl.sortedEvents, cdpId),
    ],
    [tl.sortedEvents, market, stable, cdpId],
  );

  // The live note: the market's primary rate read at the chain head, against
  // this CDP's last touch that carries one. Open positions only, and
  // only once the chain overlay has answered (an index-only `view` while the
  // overlay is still settling is not enough).
  const positionOpen = view?.status === "open";
  const liveNotes: MarketNote[] = useMemo(() => {
    if (!chain || chain.chainStale || !chain.isOpen || !chain.price) return [];
    const rateNote = liveRateStepNote(
      tl.sortedEvents,
      { key: market, stableSymbol: stable, cdpManager: POLARIS_MARKET_CONFIG[market].cdpManager },
      { rate: chain.primaryRate, block: chain.blockNumber, timestamp: chain.blockTimestamp || undefined },
    );
    return rateNote ? [rateNote] : [];
  }, [chain, tl.sortedEvents, market, stable]);

  // The top row's price dropdown — what the protocol's own feed says about
  // the two assets THIS page is denominated in, at the block the overlay was
  // read at: pETH in ETH (bondingCurve.currentPrice(), the native rate — the
  // curve mints and burns pETH against ETH directly, no USD leg involved),
  // pETH in USD (that same curve rate × the ETH/USD medianiser — the second
  // factor of the identity previewPrice() itself computes), and the market's
  // stable at its own face — USDp targets the dollar, GOLDp a troy ounce of
  // gold, so its face IS the XAU/USD medianiser's own price. Two pills share
  // the pETH symbol, so the ETH one carries its own `unit`/`label` to stay a
  // distinct key and a distinct tooltip. Empty while the overlay is in
  // flight, and empty if it never answers: the strip states a price or
  // nothing.
  const stripAssets: LatestPriceAsset[] = useMemo(() => {
    if (!chain || chain.chainStale || !chain.price) return [];
    const cfg = POLARIS_MARKET_CONFIG[market];
    const out: LatestPriceAsset[] = [
      {
        symbol: PETH.symbol,
        address: PETH.address,
        price: chain.price.curve,
        unit: "ETH",
        label: `${PETH.symbol}, bonding curve, native`,
        // "2.84 ETH" alone read as a gas price: the trigger names the token.
        triggerLabel: PETH.symbol,
        info: liveCurvePriceProv(false, chain.blockNumber),
      },
      // The card's composed row: each factor as shown (ui-jobs 743).
      {
        symbol: PETH.symbol,
        address: PETH.address,
        price: shownComposedPrice(chain.price.curve, chain.price.ethUsd),
      },
    ];
    if (chain.price.ethUsd > 0)
      out.push({
        symbol: "ETH",
        price: chain.price.ethUsd,
        // The ETH price as the ETH/USD medianiser's fallback, as GOLDp's below (ui-jobs 921).
        label: chain.price.ethState === "fallback" ? "ETH/USD: the medianiser's last accepted price" : ETH_USD_LABEL,
        info: liveMedianiserProv("eth", false, chain.blockNumber, chain.price.ethState),
      });
    const stableUsd = market === "usdp" ? 1 : chain.price.xauUsd;
    if (stableUsd != null)
      out.push({
        symbol: stable,
        address: cfg.stable.address,
        price: stableUsd,
        // The gold price as the XAU/USD medianiser's fallback (ui-jobs 921).
        ...(market === "goldp" && chain.price.xauState === "fallback"
          ? {
              label: `${stable}/USD: ${POLARIS_XAU_FALLBACK}`,
              info: liveMedianiserProv("xau", false, chain.blockNumber, "fallback"),
            }
          : {}),
      });
    return out;
  }, [chain, market, stable]);

  // A closed CDP's prices: the same legs, read at the closing row's block by
  // the oracle-at-block lane. A row the lane has not priced leaves the
  // dropdown out.
  const closing = useMemo(() => {
    if (!view || view.status === "open") return undefined;
    const cfg = POLARIS_MARKET_CONFIG[market];
    return closingPricesAt(polarisEvents, (row) => {
      const p = row.context.data.priceAtBlock;
      if (!p || p.curve == null || !(p.curve > 0)) return undefined;
      const out: LatestPriceAsset[] = [
        {
          symbol: PETH.symbol,
          address: PETH.address,
          price: p.curve,
          unit: "ETH",
          label: `${PETH.symbol}, bonding curve, native`,
          triggerLabel: PETH.symbol,
          info: curvePriceAtBlockProv(row.blockNumber),
        },
      ];
      if (p.ethUsd != null && p.ethUsd > 0) {
        out.push({ symbol: PETH.symbol, address: PETH.address, price: p.curve * p.ethUsd });
        out.push({ symbol: "ETH", price: p.ethUsd, label: ETH_USD_LABEL });
      }
      const stableUsd = market === "usdp" ? 1 : p.xauUsd;
      if (stableUsd != null) out.push({ symbol: stable, address: cfg.stable.address, price: stableUsd });
      return out;
    });
  }, [view, market, stable, polarisEvents]);

  const loading = !chainSettled && view == null;

  // The Lifetime flows panel replays the CDP's whole history
  // (lib/polaris/flows.ts), the index's one read; today's figures are the live
  // read's entire collateral and debt, with the legs pending since the last
  // touch.
  const flows = usePolarisFlows({
    events: indexPending ? null : polarisEvents,
    chain,
    chainSettled,
    stable,
    open: view?.status === "open",
    holders,
  });
  const flowFocus = flows.read !== "failed" ? flows.focus : null;

  const exports = view
    ? polarisExports({
        view,
        chain,
        livePending: !chainSettled,
        events: polarisEvents,
        notes,
        liveNotes,
        csvFilename: `polaris-${market}-${cdpId}-activity.csv`,
      })
    : null;

  return (
    <FlowFocusContext.Provider value={flowFocus}>
      <div className="py-8 space-y-6">
        <DetailTopRow
          session="polaris"
          wallet={view?.owner ?? null}
          owner={{
            wallet: view?.owner ?? null,
            pending: loading,
            wrap: view ? polarisOwnerWrap(view) : undefined,
            menuItems: polarisOwnerMenuItems(view?.owner),
            trail: polarisTrail(view?.owner),
          }}
          assets={stripAssets}
          closed={view != null && view.status !== "open"}
          closing={closing}
          // The card's ⋮ carries the menu; an event page draws no Tools.
          tools={false}
        />

        {loading ? (
          <DetailBodySkeleton />
        ) : view == null ? (
          <div className="text-sm text-rb-500">
            Nothing readable for this position: the market has no position with this number, or the chain read is
            unavailable.
          </div>
        ) : (
          <>
            {/* The closed testnet (ui-jobs 621): a head read that failed is
                expected, and the card stands on the index's last state. */}
            {!onEventPage && headUnanswered && view.lastActivityAt != null && (
              <p className="text-[13px] leading-relaxed text-rb-500" data-chain-unanswered="">
                The chain did not answer on this read, so the card shows the position as last indexed, at its last
                transaction on {formatDate(view.lastActivityAt)}.
              </p>
            )}
            {!onEventPage && (
              <>
                <PolarisPositionCard
                  v={view}
                  lifetime={lifetime}
                  againstHolding={againstHolding}
                  exports={exports ?? undefined}
                  explanationDefaultOpen={explanationOpen}
                  onExplanationToggle={setExplanationOpen}
                  explanation={
                    chain ? (
                      <PolarisPositionExplanation
                        chain={chain}
                        stableSymbol={stable}
                        terminal={summary && summary.status !== "open" ? summary.status : null}
                        lifetime={lifetime}
                        transferCount={summary?.transferCount}
                        againstHolding={
                          againstHolding && againstHolding !== "pending" && !isAgainstHoldingNone(againstHolding)
                            ? againstHolding
                            : null
                        }
                      />
                    ) : undefined
                  }
                />

                {/* Lifetime flows: the bars and the line over the CDP's replay
              (lib/polaris/flows.ts), in the market's stablecoin, in place of
              the tower (TO-DO-ui-jobs 206). */}
                <LifetimeFlowsPanel
                  againstHolding={{ off: "No against-holding line is stated for this position yet.", standard: "S86" }}
                  scrubber={flows.timeline ? <LifetimeFlowsScrubber timeline={flows.timeline} /> : null}
                  read={flows.read}
                  explanation={
                    <div className="space-y-2 text-sm text-rb-500">
                      <PolarisFlowsNote facts={flows.facts} stable={stable} />
                    </div>
                  }
                  learnMore={polarisFlowsContent(stable)}
                  outcome={lifetime ? polarisPsmOutcome(lifetime, stable, chain?.price?.pethInDebt) : undefined}
                />
              </>
            )}

            {tailFailed && polarisEvents.length === 0 ? (
              <IndexNotice onRetry={() => setTailTry((n) => n + 1)} />
            ) : indexPending && polarisEvents.length === 0 ? (
              <SectionSidebar section="timeline">
                <div className="rounded-2xl bg-raised px-5 py-4 text-sm text-rb-500">
                  Event history pending: the indexed backend for this explorer has not answered for this position.
                  Everything above is read from the market&rsquo;s contracts at the latest Sepolia block.
                </div>
              </SectionSidebar>
            ) : (
              // Runs: two or more touches in a row, one sender, as one row (ui-jobs 404).
              <ChainTruthTimeline
                loadOlder={{ off: "No read of the events past the cut is offered here yet.", standard: "S109" }}
                runs={touchRuns}
                persistKeyPrefix="polaris"
                closed={view.status !== "open"}
                tl={tl}
                notes={notes}
                liveNotes={liveNotes}
                liveNotesPending={positionOpen && !chainSettled}
                // The window between this CDP's last touch and now, as the
                // timeline's head row — where every other window between two
                // touches is already told. Undefined wherever the split is not
                // a fact (a closed CDP, an overlay that has not answered), and
                // the slot draws nothing.
                liveWindow={
                  sinceTouch
                    ? () => (
                        <PolarisSinceLastTouchRow window={sinceTouch} market={market} cdpId={cdpId} stable={stable} />
                      )
                    : undefined
                }
                eventPage={(slot) =>
                  polarisExplorer.eventPage({
                    ...slot,
                    market,
                    cdpId,
                    holder: summary?.owner ?? view.owner,
                    lastHolder: view.status !== "open" && polarisChangedHands,
                  })
                }
                displayItems={POLARIS_POSITION_DISPLAY_ITEMS}
                toolbarLeading={<TimelineActivityHeader events={polarisEvents} closed={view.status !== "open"} />}
                renderCard={(event, meta) =>
                  isPolarisEvent(event) ? (
                    <PolarisEventCard
                      event={event}
                      eventNumber={meta.eventNumber}
                      isLast={meta.isLast}
                      previousEvent={previousById.get(event.id)}
                      holder={holders.get(event.id)}
                    />
                  ) : null
                }
              />
            )}
            <ProvInspectorLayer />
          </>
        )}
      </div>
    </FlowFocusContext.Provider>
  );
}
