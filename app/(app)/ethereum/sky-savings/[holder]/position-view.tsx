"use client";

// Sky Savings position — the three sections (standards/detail-page-anatomy.md):
// the card, Lifetime flows (the date scrubber), the timeline.
// Every figure is at the sealed block the api names; the server half has
// already refused the page when the gate did not pass.

import { withChanges } from "@/lib/shared/flows-changes";
import { skyFlowChanges } from "@/lib/sky-savings/flows-changes";
import { useMemo } from "react";
import { useParams } from "next/navigation";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RiskFigure, RiskFooterStrip } from "@/components/shared/risk-footer-strip";
import { BlockRef } from "@/components/shared/block-ref";
import { CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { SkySavingsActivityHeader } from "@/components/protocol/sky-savings/sky-savings-activity-header";
import type { SkyPreviousEvent } from "@/lib/sky-savings/explainer-clauses";
import { SkySavingsPositionCard } from "@/components/protocol/sky-savings/sky-savings-position-card";
import { SkySavingsPositionExplanation } from "@/components/protocol/sky-savings/sky-savings-position-explanation";
import { SkySavingsEventCard, type SkySavingsEvent } from "@/components/protocol/sky-savings/sky-savings-event-card";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { isSkySavingsEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { vaultTermsNotes, type MarketNote } from "@/lib/shared/market-note";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { SKY_CHAIN_ID, SUSDS, USDS } from "@/lib/sky-savings/constants";
import { pctString, rayNumber, toutAt, usdcPerUsdsAt } from "@/lib/sky-savings/math";
import { skySavingsExplorer } from "@/lib/sky-savings/explorer";
import { skyFlowTimeline, skyLifetimeTotals } from "@/lib/sky-savings/flows";
import { skyFlowsExplanation } from "@/lib/sky-savings/flows-explanation";
import { skyFlowsContent } from "@/lib/sky-savings/learn-more";
import { chiProv, pageBlockProv, psmPriceProv, rateChangeFromProv, rateChangeProv } from "@/lib/sky-savings/provenance";
import { SKY_T1 } from "@/lib/sky-savings/event-label";
import { SkySavingsFirstView } from "@/components/protocol/sky-savings/sky-savings-first-view";
import { DetailMenu } from "@/components/shared/position-card";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { WalletToolsInShare } from "@/components/shared/wallet-menu";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { skyPositionHref } from "@/lib/sky-savings/constants";
import { SKY_FIRST_VIEW } from "@/lib/sky-savings/first-view-words";
import type { SkyAsOf, SkyFlowDay, SkyGate, SkyPosition, SkyRateChange, SkyRates } from "@/lib/sky-savings/types";
import { FIRST_VIEW } from "@/lib/shared/ui-grammar";

export default function SkySavingsPositionView({
  position,
  asOf,
  gate,
  events,
  totalEvents,
  rateNotes,
  days,
  rates,
  firstAt,
  todayDay,
  firstView,
}: {
  position: SkyPosition;
  asOf: SkyAsOf;
  gate: SkyGate;
  events: BaseActivityEvent[];
  totalEvents: number;
  rateNotes: SkyRateChange[];
  days: SkyFlowDay[] | null;
  rates: SkyRates | null;
  firstAt: number | null;
  /** Today's UTC day, from the server, so both renders agree. */
  todayDay: number;
  /** `?view=first`: the position first view (ui-jobs 1033), its ↓ to the
   *  full page at `detailHref`. */
  firstView?: { detailHref: string };
}) {
  const open = position.status === "open";
  // The event route draws the sub-nav and the event's card in page mode with
  // the shared column; the summary, the price strip and Lifetime flows stay off it.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  // The head's Block receipt (ui-jobs 660, the CoW head's shape).
  const registry = useReceiptRegistry();
  const skyEvents = useMemo(() => events.filter(isSkySavingsEvent) as SkySavingsEvent[], [events]);
  const tl = useTimelineEvents(skyEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `sky-savings-${position.holder}`,
    protocolKey: "sky-savings",
    olderCount: Math.max(0, totalEvents - skyEvents.length),
  });

  // Each row's previous event, for the interest earned between the two: the
  // next row down in the newest-first list, null under the first event of a
  // whole history, undefined under the oldest row of a longer one.
  // With it, the Savings Rate changes in the stretch between the two.
  const previousOf = useMemo(() => {
    const rows = [...skyEvents].sort((a, b) => b.blockNumber - a.blockNumber);
    const whole = rows.length >= totalEvents;
    const changes = [...(rates?.ssr ?? rateNotes)].sort((a, b) => a.blockNumber - b.blockNumber);
    const m = new Map<string, SkyPreviousEvent | null | undefined>();
    rows.forEach((e, i) => {
      const p = rows[i + 1];
      if (!p) return m.set(e.id, whole ? null : undefined);
      const between = changes.filter((r) => r.blockNumber > p.blockNumber && r.blockNumber <= e.blockNumber);
      m.set(e.id, {
        ctx: p.context.data,
        timestamp: p.timestamp,
        blockNumber: p.blockNumber,
        rateChanges: between.length
          ? {
              count: between.length,
              from: between[0].previousAnnualRate,
              to: between[between.length - 1].annualRate,
            }
          : undefined,
      });
    });
    return m;
  }, [skyEvents, totalEvents, rates, rateNotes]);

  // Savings Rate changes inside the holder's span, placed between the rows by
  // block, and those after its last event (from the rate history), which have
  // no row to sit beside and stand in the timeline's head slot. A change
  // applies to every holder at once, so it is a note, counted in nothing.
  const newestBlock = useMemo(() => skyEvents.reduce((m, e) => Math.max(m, e.blockNumber), 0), [skyEvents]);
  const history = rates?.ssr ?? rateNotes;
  const toNotes = useMemo(
    () => (list: SkyRateChange[]) =>
      vaultTermsNotes(
        list.map((r) => ({
          kind: "savings-rate",
          blockNumber: r.blockNumber,
          timestamp: r.timestamp,
          txHash: r.txHash,
          fields: { ssr: r.ssr, annualRate: r.annualRate, previousAnnualRate: r.previousAnnualRate },
        })),
        { address: SUSDS.address, shareSymbol: SUSDS.symbol, protocolId: "sky-savings" },
        (n) => {
          const to = pctString(n.fields.annualRate);
          const from = pctString(n.fields.previousAnnualRate);
          const previous = history
            .filter((r) => r.blockNumber < n.blockNumber)
            .reduce<
              SkyRateChange | undefined
            >((best, r) => (!best || r.blockNumber > best.blockNumber ? r : best), undefined);
          return {
            headline: `${from} → ${to}`,
            quantity: "Savings Rate",
            title: "Savings Rate change",
            tip: `Savings Rate ${from} → ${to}`,
            statement: `Sky governance set the Savings Rate to ${to} a year, from ${from}, for every sUSDS holder`,
            prov: rateChangeProv(n.blockNumber, n.txHash, n.fields.ssr, to),
            rate: {
              from: Number(n.fields.previousAnnualRate) * 100,
              to: Number(n.fields.annualRate) * 100,
              fromProv: rateChangeFromProv(n, previous, from),
              t1: SKY_T1.rateNote,
            },
          };
        },
      ),
    [history],
  );
  const notes: MarketNote[] = useMemo(
    () => toNotes(rateNotes.filter((r) => r.blockNumber <= newestBlock)),
    [toNotes, rateNotes, newestBlock],
  );
  const trailingNotes: MarketNote[] = useMemo(() => {
    if (!open || newestBlock === 0) return [];
    const after = (rates?.ssr ?? rateNotes).filter((r) => r.blockNumber > newestBlock && r.blockNumber <= asOf.block);
    return toNotes([...after].sort((a, b) => b.blockNumber - a.blockNumber));
  }, [open, rates, newestBlock, asOf.block, rateNotes, toNotes]);

  const totals = useMemo(() => (days ? skyLifetimeTotals(days) : null), [days]);
  const flowTimeline = useMemo(
    () =>
      days && rates ? withChanges(skyFlowTimeline(days, rates, position, asOf, todayDay), skyFlowChanges(rates)) : null,
    [days, rates, position, asOf, todayDay],
  );

  const usdc = rates ? usdcPerUsdsAt(rates.psm.series, asOf.block) : null;
  const priceAssets: LatestPriceAsset[] = [
    {
      symbol: SUSDS.symbol,
      address: SUSDS.address,
      price: asOf.chi ? rayNumber(asOf.chi) : undefined,
      unit: USDS.symbol,
      label: "One sUSDS in USDS, the share price at the page's block",
      info: asOf.chi ? chiProv(asOf) : undefined,
    },
    ...(usdc != null
      ? [
          {
            symbol: USDS.symbol,
            address: USDS.address,
            price: usdc,
            unit: "USDC",
            label: "One USDS in USDC, the PSM exit rate",
            info: psmPriceProv(asOf.block, usdc.toFixed(6), toutAt(rates?.psm.series, asOf.block)),
          },
        ]
      : []),
  ];

  const checked = (
    <RiskFooterStrip>
      <RiskFigure>Checked against the contract at block {gate.block.toLocaleString("en-US")}</RiskFigure>
    </RiskFooterStrip>
  );

  if (firstView && !onEventPage) {
    const noun = POSITION_NOUN["sky-savings"];
    const identityText = () => positionTitle("Sky Savings", { noun, id: position.holder });
    const name = positionName({ noun, id: position.holder }).text;
    // The ⋯ after the market (Miles, 15 Dec 2026, the Trove's shape).
    const menu = (
      <DetailMenu
        pill={{ noun }}
        menu={{
          leading: () => (
            <FirstViewMenuRows
              noun={noun}
              status={
                open
                  ? { key: "open", word: SKY_FIRST_VIEW.statusOpen, tone: "live" }
                  : { key: "closed", word: SKY_FIRST_VIEW.statusClosed, tone: "muted" }
              }
              wallet={position.holder}
              id={null}
              pagePath={skyPositionHref(position.holder)}
              identityText={identityText}
              name={name}
            />
          ),
          exports: { off: "No exports on this card yet.", standard: "S57" },
        }}
        identityText={identityText}
        name={name}
      />
    );
    return (
      // On a touch screen the ⋯ carries the address's copy and save.
      <WalletToolsInShare.Provider value={true}>
        <div className={FIRST_VIEW.page}>
          <DetailTopRow
            session="sky-savings"
            wallet={position.holder}
            owner={{ wallet: position.holder }}
            assets={priceAssets}
            priceReason={ORACLE_USD_REASON["sky-savings"]}
            tools={false}
            showPrices={false}
            showStamp={false}
          />
          {/* The heading 36px nearer the wallet's, as the Trove's. */}
          <div className={FIRST_VIEW.pull}>
            <SkySavingsFirstView
              position={position}
              asOf={asOf}
              gate={gate}
              events={[...skyEvents].sort((a, b) => b.blockNumber - a.blockNumber)}
              priceAssets={priceAssets}
              priceReason={ORACLE_USD_REASON["sky-savings"]}
              menu={menu}
              detailHref={firstView.detailHref}
            />
          </div>
        </div>
        <ProvInspectorLayer />
      </WalletToolsInShare.Provider>
    );
  }

  return (
    <div className="py-8 space-y-6">
      <DetailTopRow
        session="sky-savings"
        wallet={position.holder}
        owner={{ wallet: position.holder }}
        assets={priceAssets}
        priceReason={ORACLE_USD_REASON["sky-savings"]}
        // The card's ⋮ carries the menu; an event page draws no Tools.
        tools={false}
      />

      {!onEventPage && (
        <ProvReceiptsScope registry={registry}>
          <p className="text-xs text-rb-500" data-sky-asof={asOf.block}>
            Sky Savings · sUSDS on Ethereum · block{" "}
            <Prov info={pageBlockProv(asOf.block)} value={String(asOf.block)}>
              <BlockRef block={asOf.block} chainId={SKY_CHAIN_ID} />
            </Prov>
          </p>
        </ProvReceiptsScope>
      )}

      {!onEventPage && (
        <SkySavingsPositionCard
          p={position}
          asOf={asOf}
          surface="detail"
          foot={checked}
          explanation={
            <SkySavingsPositionExplanation position={position} asOf={asOf} totals={totals} firstAt={firstAt} />
          }
        />
      )}

      {!onEventPage && (
        <LifetimeFlowsPanel
          againstHolding={{
            off: "No against-holding line is stated for this position yet.",
            standard: "S86",
          }}
          read={flowTimeline || (days && rates) ? "done" : "failed"}
          explanation={skyFlowsExplanation(position, totals)}
          learnMore={skyFlowsContent()}
          scrubber={flowTimeline ? <LifetimeFlowsScrubber timeline={flowTimeline} /> : null}
        />
      )}

      <ChainTruthTimeline
        liveWindow={{ none: "Sky Savings has no rate-change cooldown.", standard: "S106" }}
        loadOlder={{ off: "No read of the events past the cut is offered here yet.", standard: "S109" }}
        persistKeyPrefix="sky-savings"
        eventPage={(slot) => skySavingsExplorer.eventPage({ ...slot, holder: position.holder })}
        closed={!open}
        tl={tl}
        notes={notes}
        liveNotes={trailingNotes.length ? trailingNotes : undefined}
        notice={
          totalEvents > skyEvents.length ? (
            <p className="text-xs text-rb-500">
              This list holds the newest {skyEvents.length.toLocaleString("en-US")} of{" "}
              {totalEvents.toLocaleString("en-US")} events. The card and Lifetime flows cover all{" "}
              {totalEvents.toLocaleString("en-US")}.
            </p>
          ) : undefined
        }
        displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
        toolbarLeading={
          <SkySavingsActivityHeader
            first={position.activity.firstTimestamp ?? firstAt}
            last={position.activity.lastTimestamp ?? null}
            events={skyEvents}
            complete={totalEvents <= skyEvents.length}
            closed={!open}
          />
        }
        emptyLabel="No sUSDS event names this address."
        renderCard={(event, meta) =>
          isSkySavingsEvent(event) ? (
            <SkySavingsEventCard
              event={event}
              eventNumber={meta.eventNumber}
              isLast={meta.isLast}
              previous={previousOf.get(event.id)}
            />
          ) : null
        }
      />
      <ProvInspectorLayer />
    </div>
  );
}
