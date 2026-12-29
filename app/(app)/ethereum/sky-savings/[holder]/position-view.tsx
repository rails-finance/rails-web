"use client";

// Sky Savings position on the shared position page
// (components/protocol/sky-savings/position-page.tsx).
// Every figure is at the sealed block the api names; the server half has
// already refused the page when the gate did not pass.

import { withChanges } from "@/lib/shared/flows-changes";
import { skyFlowChanges } from "@/lib/sky-savings/flows-changes";
import { useCallback, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { SkyPreviousEvent } from "@/lib/sky-savings/explainer-clauses";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { isSkySavingsEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { vaultTermsNotes, type MarketNote } from "@/lib/shared/market-note";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { SUSDS, USDS } from "@/lib/sky-savings/constants";
import { pctString, rayNumber, toutAt, usdcPerUsdsAt } from "@/lib/sky-savings/math";
import { skyDaysFromEvents, skyFlowTimeline, skyLifetimeTotals } from "@/lib/sky-savings/flows";
import { chiProv, psmPriceProv, rateChangeFromProv, rateChangeProv } from "@/lib/sky-savings/provenance";
import { SKY_T1 } from "@/lib/sky-savings/event-label";
import type { SkySavingsEvent } from "@/components/protocol/sky-savings/sky-savings-event-card";
import { SkySavingsPositionPage } from "@/components/protocol/sky-savings/position-page";
import { SkySavingsFirstView } from "@/components/protocol/sky-savings/sky-savings-first-view";
import { DetailMenu } from "@/components/shared/position-card";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionExports } from "@/lib/shared/position-exports";
import { skyExportEvents, tellSkyEvent } from "@/lib/sky-savings/export-events";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { skyAdds } from "@/lib/sky-savings/explorer";
import { skyPositionHref } from "@/lib/sky-savings/constants";
import { SKY_FIRST_VIEW } from "@/lib/sky-savings/first-view-words";
import type { SkyAsOf, SkyFlowDay, SkyGate, SkyPosition, SkyRateChange, SkyRates } from "@/lib/sky-savings/types";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

export default function SkySavingsPositionView({
  position,
  asOf,
  gate,
  events,
  totalEvents,
  rateNotes,
  days,
  rates,
  todayDay,
}: {
  position: SkyPosition;
  asOf: SkyAsOf;
  gate: SkyGate;
  events: BaseActivityEvent[];
  totalEvents: number;
  rateNotes: SkyRateChange[];
  days: SkyFlowDay[] | null;
  rates: SkyRates | null;
  /** Today's UTC day, from the server, so both renders agree. */
  todayDay: number;
}) {
  const open = position.status === "open";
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
            says: "Sky governance changed the Savings Rate for every sUSDS holder at once.",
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
      days && rates
        ? withChanges(skyFlowTimeline(days, rates, position, asOf, todayDay, skyEvents), skyFlowChanges(rates))
        : null,
    [days, rates, position, asOf, todayDay, skyEvents],
  );

  const over = useCallback(
    (only: ReadonlySet<string>) => {
      const left = skyEvents.filter((e) => only.has(e.id));
      const rows = skyDaysFromEvents(left, left.length);
      return rows && rates ? skyFlowTimeline(rows, rates, position, asOf, todayDay, skyEvents) : null;
    },
    [skyEvents, rates, position, asOf, todayDay],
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
        exports: positionExports({
          title: identityText(),
          status: open ? SKY_FIRST_VIEW.statusOpen : SKY_FIRST_VIEW.statusClosed,
          wallet: position.holder,
          tl,
          csvFilename: `sky-savings-${position.holder}.csv`,
          adds: skyAdds,
          told: (notes) => skyExportEvents(tl.sortedEvents, tl.eventNumberOf, previousOf, notes),
        }),
      }}
      identityText={identityText}
      name={name}
    />
  );
  return (
    <SkySavingsPositionPage
      copies={{ tell: tellSkyEvent(previousOf), position: identityText }}
      position={position}
      heading={
        <DetailTopRow
          session="sky-savings"
          wallet={position.holder}
          owner={{ wallet: position.holder, position: { market: SUSDS.symbol } }}
          assets={priceAssets}
          priceReason={ORACLE_USD_REASON["sky-savings"]}
          tools={false}
          showPrices={false}
          showStamp={false}
        />
      }
      overview={
        <SkySavingsFirstView
          position={position}
          asOf={asOf}
          gate={gate}
          checkedInMore={flowTimeline != null}
          priceAssets={priceAssets}
          priceReason={ORACLE_USD_REASON["sky-savings"]}
          menu={menu}
        />
      }
      previousOf={previousOf}
      totals={totals}
      checkedBlock={gate.block}
      flowTimeline={flowTimeline}
      over={over}
      flowsRead={days != null && rates != null}
      tl={tl}
      notes={notes}
      liveNotes={trailingNotes.length ? trailingNotes : undefined}
      notice={
        totalEvents > skyEvents.length ? (
          <p className="text-xs text-rb-500">
            This list holds the newest {skyEvents.length.toLocaleString("en-US")} of{" "}
            {totalEvents.toLocaleString("en-US")} events. The overview and the charts cover all{" "}
            {totalEvents.toLocaleString("en-US")}.
          </p>
        ) : undefined
      }
    />
  );
}
