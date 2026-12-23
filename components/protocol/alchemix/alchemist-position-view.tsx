"use client";

// One Alchemist position. The client half — the page above it is a server
// component that has already read the position, its event history and its
// current figures.
//
// FIVE RULES THIS VIEW KEEPS. Each is a way an Alchemix position's figures can
// be read as saying something they do not.
//
// 1. THE CARD'S FIGURES ARE ONE READING AT ONE BLOCK. Earmarked debt accrues
//    inside the Alchemist on every block, so a figure is true at the block it
//    was read at and at no other. The card's figures come from the current
//    reading, one call at one block, and never from a stored row. Nothing here
//    carries a figure forward, interpolates between readings, or adds
//    earmarked to a debt figure from another block.
//
// 2. EVERY AMOUNT IS DRAWN FROM ONE GUARD ON ITS BLOCK. An amount whose block
//    is missing renders as not settled rather than as a bare number: the
//    number would look stated and would not be. The card names the block once,
//    in its header, and each figure's receipt carries it.
//
// 3. THE EVENTS-ONLY DEBT IS STATED ONLY WHERE IT DIFFERS. The wire calls it
//    `derivedLowerBound`, and a redemption can clear debt with no event of the
//    position's to show it, so the sum of the position's own events can sit
//    above the debt read now. The Debt figure carries it as a subline where
//    the two differ, with what the timeline's redemptions cleared where that
//    accounts for the gap, and says nothing where they agree.
//
// 4. THE POSITION IS A FREELY TRANSFERABLE ERC721. Ownership can change
//    without the position closing, so the holder shown is the holder now
//    ("held now by"), and the card's "?" says what that means.
//
// 5. A V2 HISTORY IS SHOWN, NEVER ADDED. Where the holder closed a V2 account
//    on this synthetic, its rows join the timeline marked V2, so a wallet
//    that migrated reads as one story, and the version filter shows or hides
//    them. They ride their own context arm, and every figure on this page
//    (Lifetime flows, the tenure line, the card) is reduced over the V3 rows
//    alone: a V2 debt and this position's debt are one obligation at two
//    points in time (rails-ops reference/alchemix-v2-frozen-record.md).
//
// THE CARD BODY IS FIGURES AND LABELLED ROWS. Deposit and Debt are the
// headlines, the rest are the panel's rows (rails-ops TO-DO-position-card
// 322, 323). This position's figures, explained, are the Explanation pane
// (alchemix-position-explanation.tsx); what is true of every position is its
// "?" (`alchemixPositionContent`) (rails-ops standards/detail-page-anatomy.md,
// "The disclosure ladder").
//
// THE CHROME IS THE HOUSE'S. The page is the roster's detail anatomy: the top
// row, the position card, Lifetime flows, the timeline. The card is the shared
// `PositionCard`, drawn from the slots this view builds, with no frame, type
// scale or palette of the family's.

import { useMemo, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { PositionCard, type PositionCardSlots } from "@/components/shared/position-card";
import { TimelineActivityHeader, CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { ProvReceiptsScope, useReceiptRegistry, Prov } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";
import { isAlchemistEvent, isAlchemixV2Event } from "@/lib/shared/types/event-shape";
import { AlchemixV2EventCard, type AlchemixV2Event } from "@/components/protocol/alchemix/v2-event-card";
import { lineProtocolFeeStep, v2PositionPath } from "@/lib/alchemix/lines";
import { protocolFeeNow } from "@/lib/alchemix/protocol-fee";
import { AlchemixEventCard } from "@/components/protocol/alchemix/alchemix-event-card";
import { AlchemixFlowsNote } from "@/components/protocol/alchemix/alchemix-flows-note";
import { withRiders } from "@/lib/alchemix/riding-transfers";
import {
  AlchemixLineEventBlocksContext,
  AlchemixLineRatiosContext,
  AlchemixReadingsBeforeContext,
  AlchemixReadingsInOrderContext,
  AlchemixUnderlyingContext,
  collateralTakenRaw,
} from "@/lib/alchemix/readings-before";
import { redemptionNet, shareFallToLiquidation } from "@/lib/alchemix/redemption-net";
import { sumRedemptionNets } from "@/lib/alchemix/redemption-net-sum";
import {
  AlchemixPositionExplanation,
  hasAlchemixPositionExplanation,
  type AlchemixCloseFacts,
  type AlchemixPositionExplanationProps,
  type AlchemixRedemptionTotals,
} from "@/components/protocol/alchemix/alchemix-position-explanation";
import { selfLiquidationSplit } from "@/lib/alchemix/self-liquidation";
import { formatDate } from "@/lib/date";
import { ALCHEMIX_LIFETIME_FLOWS } from "@/lib/alchemix/learn-more";
import { eventsAloneDebtProv, lineLiquidationsProv, redemptionNetTotalProv } from "@/lib/alchemix/event-provenance";
import { alchemixV2PositionName } from "@/lib/alchemix/naming";
import { alchemixExplorer } from "@/lib/alchemix/explorer";
import { formatCompactTitled } from "@/lib/shared/format-compact";

import { useAlchemistPosition, type AlchemistPositionProps } from "@/hooks/useAlchemistPosition";

const block = (n: number) => n.toLocaleString("en-US");

export function AlchemistPositionView(props: AlchemistPositionProps) {
  const { deployment, lineKey, position, lineEventWindow, v2History = null } = props;
  const registry = useReceiptRegistry();
  // The event route (rails-ops TO-DO-ui-jobs 236): the sub-nav and the event's
  // card in page mode, nothing else.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const chainId = deployment.chainId;
  const tokenId = props.tokenId;
  const {
    coords,
    mytSymbol,
    sym,
    live,
    underlyingDecimals,
    underlyingUnit,
    alchemistEvents,
    siblingsByTx,
    beforeByBlock,
    readingList,
    lineBlocks,
    lineRatios,
    drawnEvents,
    ridersByTx,
    timelineRuns,
    timelineEvents,
    v2Events,
    olderCount,
    tl,
    boundary,
    flows,
    flowUnder,
    priceAssets,
    priceReason,
    cardSlots,
  } = useAlchemistPosition(props);

  const redemptionTotals = useMemo<AlchemixRedemptionTotals & { clearedRaw: string; takenRaw: string | null }>(() => {
    let count = 0;
    let stated = 0;
    let cleared = BigInt(0);
    let taken = BigInt(0);
    let takenStated = 0;
    for (const e of alchemistEvents) {
      if (e.context.data.eventType !== "redemption") continue;
      count++;
      const c = e.context.data.debtClearedFromReadings;
      if (c?.status !== "stated" || c.amountRaw == null) continue;
      stated++;
      cleared += BigInt(c.amountRaw);
      const t = collateralTakenRaw(e, beforeByBlock.get(e.blockNumber) ?? null);
      if (t != null) {
        takenStated++;
        taken += BigInt(t);
      }
    }
    return {
      count,
      stated,
      cleared: Number(cleared) / 1e18,
      clearedRaw: cleared.toString(),
      taken: takenStated === stated ? Number(taken) / 1e18 : null,
      takenRaw: takenStated === stated ? taken.toString() : null,
    };
  }, [alchemistEvents, beforeByBlock]);
  const redemptionNetTotal = useMemo(
    () =>
      sumRedemptionNets(
        alchemistEvents
          .filter((e) => e.context.data.eventType === "redemption")
          .map((e) =>
            redemptionNet(
              e,
              beforeByBlock.get(e.blockNumber) ?? null,
              underlyingUnit?.decimals ?? null,
              lineProtocolFeeStep(chainId, lineKey, e.blockNumber)?.bps ?? null,
              lineProtocolFeeStep(chainId, lineKey, e.blockNumber)?.read ?? null,
            ),
          ),
      ),
    [alchemistEvents, beforeByBlock, underlyingUnit, chainId, lineKey],
  );
  // "21 events in 11 transactions": the count line names the cards' unit
  // beside the logs it counts. Said where every transaction is a card of its
  // own; a V2 row is its own transaction.
  const countDetail = useMemo(() => {
    const txs = new Set(timelineEvents.map((e) => e.txHash)).size;
    return txs > 0 && txs < timelineEvents.length
      ? ` in ${txs.toLocaleString("en-US")} ${txs === 1 ? "transaction" : "transactions"}`
      : undefined;
  }, [timelineEvents]);

  // Gas over the position's own transactions, each counted once. Line rows
  // are the Transmuter's transactions, not this holder's.
  const lifetimeGas = useMemo(() => {
    const seen = new Set<string>();
    let eth = 0;
    for (const e of alchemistEvents) {
      if (e.context.data.scope !== "position" || !e.gas || seen.has(e.txHash)) continue;
      seen.add(e.txHash);
      eth += e.gas.gasCostEth || 0;
    }
    // A transaction whose position rows are custody transfers alone moves no
    // flow: the Lifetime totals do not count it, so the gas line names it.
    let custody = 0;
    for (const tx of seen) {
      const rows = alchemistEvents.filter((e) => e.txHash === tx && e.context.data.scope === "position");
      if (rows.every((e) => e.context.data.eventType === "transfer")) custody++;
    }
    return seen.size > 0 ? { transactions: seen.size, custody, eth } : null;
  }, [alchemistEvents]);

  // A closed position's close: its last transaction of its own, and the split
  // where that transaction was a self-liquidation.
  const closeFacts = useMemo<AlchemixCloseFacts | null>(() => {
    if (position.status !== "closed" || olderCount > 0) return null;
    const own = alchemistEvents.filter((e) => e.context.data.scope === "position");
    if (own.length === 0) return null;
    const last = own.reduce((a, b) => (b.blockNumber > a.blockNumber ? b : a));
    const self = own.find((e) => e.txHash === last.txHash && e.context.data.eventType === "self_liquidated");
    return {
      blockNumber: last.blockNumber,
      timestamp: last.timestamp,
      split: self
        ? selfLiquidationSplit(
            self,
            siblingsByTx.get(self.txHash) ?? [self],
            beforeByBlock.get(self.blockNumber) ?? null,
          )
        : null,
    };
  }, [position.status, olderCount, alchemistEvents, siblingsByTx, beforeByBlock]);

  // The window, narrowed to the one case it says something the timeline does
  // not: an ENDED position whose line has run on past it. Both blocks must be
  // in hand and the frontier must be the later of the two, or there is nothing
  // to state.
  const endedWindow = useMemo(() => {
    const w = lineEventWindow;
    if (!w?.positionEnded || w.endedAtBlock == null || w.lineFrontierBlock == null) return null;
    if (w.lineFrontierBlock <= w.endedAtBlock) return null;
    const at = alchemistEvents.find((e) => e.blockNumber === w.endedAtBlock)?.timestamp ?? null;
    return { endedAtBlock: w.endedAtBlock, endedAt: at };
  }, [lineEventWindow, alchemistEvents]);

  const dlb = position.figures.derivedLowerBound;
  // Rule 3. The events-only debt beside the debt read now, where the two
  // differ; and what the timeline's redemptions cleared, where every one of
  // them states its figure and the sum accounts for the gap to a thousandth
  // of a unit.
  const eventsAlone = (() => {
    const read = live?.debt;
    if (!dlb || !live || !read) return null;
    const gap = Number(dlb.debtRaw) / 1e18 - read.formatted;
    if (Math.abs(gap) < 1e-3) return null;
    const clearedAccounts =
      olderCount === 0 &&
      redemptionTotals.count > 0 &&
      redemptionTotals.stated === redemptionTotals.count &&
      Math.abs(gap - redemptionTotals.cleared) < 1e-3;
    return { read, asOfBlock: live.asOfBlock, clearedAccounts };
  })();

  // The events-only debt and what the redemptions cleared, for the pane's
  // History: each said only where it is true.
  const debtFromEvents: ReactNode =
    eventsAlone && dlb ? (
      <>
        This position&rsquo;s own events leave{" "}
        <Prov
          info={eventsAloneDebtProv(sym, dlb.debtRaw, dlb.reducedToBlock, dlb.validToBlock, coords)}
          value={String(Number(dlb.debtRaw) / 1e18)}
          symbol={sym}
        >
          <span className="tabular-nums">
            {formatCompactTitled(Number(dlb.debtRaw) / 1e18).display} {sym}
          </span>
        </Prov>{" "}
        of debt.
        {eventsAlone.clearedAccounts ? (
          <> Redemptions cleared the rest.</>
        ) : (
          <> A redemption clears debt with no event of the position&rsquo;s, so this sum sits above the debt now.</>
        )}
      </>
    ) : null;
  const v2Names =
    v2History && v2History.links.length > 0 ? (
      <>
        {v2History.links.map((l, i) => (
          <span key={`${l.lineKey}:${l.account}`}>
            {i > 0 ? ", " : ""}
            <Link href={v2PositionPath(deployment, l.lineKey, l.account)} className="link">
              {alchemixV2PositionName(l.syntheticSymbol ?? sym, l.account)}
            </Link>
          </span>
        ))}
      </>
    ) : null;

  // The card's Explanation pane. A pane with nothing to say draws no (i).
  const explanationProps: AlchemixPositionExplanationProps | null = live
    ? {
        live,
        syntheticSymbol: sym,
        mytSymbol,
        redemptions: redemptionTotals,
        net:
          underlyingUnit && olderCount === 0
            ? {
                total: redemptionNetTotal,
                underlyingSymbol: underlyingUnit.symbol,
                prov:
                  redemptionNetTotal.netRaw != null
                    ? redemptionNetTotalProv(
                        redemptionNetTotal.netRaw,
                        redemptionNetTotal.counted,
                        underlyingUnit.symbol,
                        coords,
                        redemptionNetTotal.fee,
                      )
                    : null,
              }
            : null,
        vaultHref: live.collateral.mytAddress
          ? explorerUrl(chainId as ChainId, "address", live.collateral.mytAddress)
          : null,
        debtFromEvents,
        // The fee now, for what clearing the earmarked debt would take.
        feeBps: protocolFeeNow(chainId, lineKey)?.bps ?? null,
        lineLiquidations: live.health?.lineLiquidations
          ? {
              ...live.health.lineLiquidations,
              prov: lineLiquidationsProv(
                live.health.lineLiquidations.count,
                live.health.lineLiquidations.throughBlock,
                coords,
              ),
            }
          : null,
        v2: v2History && v2History.links.length > 0 ? { names: v2Names, joined: v2History.joined } : null,
        fall: live.health
          ? shareFallToLiquidation(live.health.collateralizationRaw, live.health.collateralizationLowerBoundRaw)
          : null,
        close: closeFacts,
      }
    : null;

  const card: PositionCardSlots = {
    ...cardSlots,
    explainer: {
      body:
        explanationProps && hasAlchemixPositionExplanation(explanationProps) ? (
          <AlchemixPositionExplanation {...explanationProps} />
        ) : null,
    },
  };

  return (
    <FlowFocusContext.Provider value={flows.focus}>
      <ProvReceiptsScope registry={registry}>
        <div className="space-y-6 py-8">
          <DetailTopRow
            closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
            session={deployment.session}
            wallet={position.owner}
            // The holder, and its V2 account beside it (the Explanation pane says
            // what that is), on the wallet row above the card (ui-jobs 228).
            owner={{
              wallet: position.owner,
              chain: chainId,
              extra:
                v2History && v2History.links.length > 0
                  ? v2History.links.map((l) => (
                      <Link
                        key={`${l.lineKey}:${l.account}`}
                        href={v2PositionPath(deployment, l.lineKey, l.account)}
                        className="link"
                        title={alchemixV2PositionName(l.syntheticSymbol ?? sym, l.account)}
                      >
                        V2 history
                      </Link>
                    ))
                  : null,
            }}
            assets={priceAssets}
            priceReason={priceReason}
            closed={position.status === "closed"}
            // The card's ⋮ carries the menu; an event page draws no Tools.
            tools={false}
          />

          {/* ── The position card: the current figures, one reading, one block ── */}
          {!onEventPage && <PositionCard slots={card} />}

          {/* ── Lifetime flows: the bars, the value line and the price chart over
          the position's replay (lib/alchemix/flows.ts), in the asset under the
          vault ─────────────────────────────────────────────────────────── */}
          {!onEventPage && (
            <LifetimeFlowsPanel
              againstHolding={{
                off: "No against-holding line is stated for this position yet.",
                standard: "S86",
              }}
              scrubber={flows.timeline ? <LifetimeFlowsScrubber timeline={flows.timeline} /> : null}
              read={flows.read}
              explanation={
                <div className="space-y-2 text-sm text-rb-500">
                  <AlchemixFlowsNote
                    facts={flows.facts}
                    underlyingSymbol={flowUnder?.symbol ?? "the underlying"}
                    mytSymbol={mytSymbol}
                    syntheticSymbol={sym}
                    gas={lifetimeGas}
                    v2Joined={v2Events.length > 0}
                  />
                </div>
              }
              learnMore={ALCHEMIX_LIFETIME_FLOWS}
            />
          )}

          {/* ── The timeline ───────────────────────────────────────────────── */}
          <AlchemixReadingsBeforeContext.Provider value={beforeByBlock}>
            <AlchemixReadingsInOrderContext.Provider value={readingList}>
              <AlchemixLineEventBlocksContext.Provider value={lineBlocks}>
                <AlchemixLineRatiosContext.Provider value={lineRatios}>
                  <AlchemixUnderlyingContext.Provider value={underlyingUnit}>
                    <ChainTruthTimeline
                      liveWindow={{
                        off: "No live row is built for this family's head yet.",
                        standard: "S106",
                      }}
                      loadOlder={{
                        off: "No read of the events past the cut is offered here yet.",
                        standard: "S109",
                      }}
                      persistKeyPrefix="alchemix-v3"
                      eventPage={(slot) =>
                        alchemixExplorer.eventPage({
                          ...slot,
                          deployment,
                          kind: "alchemist",
                          lineName: position.lineDisplayName,
                          syntheticSymbol: sym,
                          id: tokenId,
                          owner: position.owner,
                          rows: alchemistEvents,
                        })
                      }
                      closed={position.status === "closed"}
                      tl={tl}
                      runs={timelineRuns}
                      boundary={boundary}
                      displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
                      emptyLabel="No events recorded for this position"
                      toolbarLeading={
                        <TimelineActivityHeader
                          events={drawnEvents}
                          closed={position.status === "closed"}
                          tenurePending={olderCount > 0}
                        />
                      }
                      // The count is this position's own logs plus every line
                      // redemption's: a transaction that moved more than one thing
                      // (an opening, a deposit with a mint, a close) is two logs
                      // or more but one card, so the line names the transactions
                      // too ("21 events in 11 transactions").
                      countTooltip="Counts logs: a transaction that moved more than one thing (an opening, a deposit with a mint, a close) is one card holding each of its logs."
                      countDetail={countDetail}
                      notice={
                        endedWindow ? (
                          <div className="space-y-1">
                            {/* Why a closed position's timeline stops carrying the line's
                    events while the line goes on having them. Open positions
                    get nothing: their window ends at the frontier, so the
                    sentence would restate the timeline. */}
                            {endedWindow ? (
                              <p className="px-1 text-[11px] leading-relaxed text-rb-500">
                                This position closed
                                {endedWindow.endedAt != null ? (
                                  <> on {formatDate(endedWindow.endedAt)}</>
                                ) : null} (block {block(endedWindow.endedAtBlock)}). Nothing on the market can change it
                                after that, so the timeline ends there.
                              </p>
                            ) : null}
                          </div>
                        ) : undefined
                      }
                      renderCard={(event, meta) => {
                        if (isAlchemixV2Event(event)) {
                          return (
                            <AlchemixV2EventCard
                              event={event as AlchemixV2Event}
                              showVersion
                              isLast={meta.isLast}
                              eventNumber={meta.eventNumber}
                            />
                          );
                        }
                        if (!isAlchemistEvent(event)) return null;
                        return (
                          <AlchemixEventCard
                            legs={withRiders([event], ridersByTx)}
                            mytSymbol={mytSymbol}
                            underlyingDecimals={underlyingDecimals}
                            siblings={siblingsByTx.get(event.txHash) ?? [event]}
                            isLast={meta.isLast}
                            eventNumber={meta.eventNumber}
                          />
                        );
                      }}
                    />
                  </AlchemixUnderlyingContext.Provider>
                </AlchemixLineRatiosContext.Provider>
              </AlchemixLineEventBlocksContext.Provider>
            </AlchemixReadingsInOrderContext.Provider>
          </AlchemixReadingsBeforeContext.Provider>
        </div>
        <ProvInspectorLayer />
      </ProvReceiptsScope>
    </FlowFocusContext.Provider>
  );
}
