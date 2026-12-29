"use client";

// A Liquity V1 Stability Pool deposit or LQTY stake on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): its parts, from what the page has read
// (hooks/usePoolReads.ts).

import { copiedCards } from "@/components/shared/event-copy-context";
import { useMemo, type ReactNode } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { ChainTruthTimelineProps } from "@/components/shared/chain-truth-timeline";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { SheetSide } from "@/components/shared/event-sheet";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { FlowsStoreContext, useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { DetailMenu } from "@/components/shared/position-card";
import { PositionPage } from "@/components/shared/position-page/position-page";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import type { usePoolReads } from "@/hooks/usePoolReads";
import type { TokenFlows } from "@/lib/liquity-v1/one-token-flows";
import { big, priceUnits, units } from "@/lib/liquity-v1/sp-math";
import { spFeedProv } from "@/lib/liquity-v1/sp-provenance";
import type { AfterRead } from "@/lib/shared/after-event";
import { NATIVE } from "@/lib/shared/asset-roster";
import type { MovedAmount } from "@/lib/shared/moved-amount";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { boundaryFromLimit } from "@/lib/shared/timeline-boundary";
import type { TimelineSizeDim } from "@/lib/shared/timeline-size";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const NO_FOCUS: never[] = [];

interface PoolRow {
  event_key: string;
  tx_hash: string;
}

export interface LiquityV1PoolPositionPageProps<Row extends PoolRow>
  extends Pick<ChainTruthTimelineProps, "liveWindow" | "eventPage" | "renderCard"> {
  wallet: string;
  noun: string;
  /** The page's path, and its listing's. */
  path: string;
  listing: string;
  /** The timeline's settings key. */
  storeKey: "liquity-v1-sp" | "liquity-v1-st";
  words: {
    market: string;
    statusOpen: string;
    statusClosed: string;
    empty: string;
    unanswered: string;
    chart: readonly string[];
  };
  reads: Pick<
    ReturnType<typeof usePoolReads<Row, { status: "open" | "closed" }, unknown, unknown>>,
    | "row"
    | "open"
    | "total"
    | "waiting"
    | "whole"
    | "readWhole"
    | "listed"
    | "lifePending"
    | "lifeFailed"
    | "flowsReady"
  >;
  events: BaseActivityEvent[];
  /** A row as the timeline's event. */
  eventOf: (row: Row) => BaseActivityEvent;
  /** What an event moved, for the exports. */
  moved: (row: Row) => MovedAmount[];
  size: TimelineSizeDim[];
  flows: TokenFlows | null;
  /** The same flows over these events alone. */
  flowsOver: (rows: Row[]) => TokenFlows | null;
  /** The balance after an event, and the side of its sheet that states it. */
  after: (id: string) => { raw: string; side: SheetSide } | null;
  learnMore: LearnMoreContent;
  overview: (menu: ReactNode) => ReactNode;
}

/** ETH at Liquity V1's PriceFeed, for the info bar. */
export const ethPriceAssets = (chain: { priceRaw: string | null; priceStale: boolean } | null): LatestPriceAsset[] => {
  const price = chain ? priceUnits(chain.priceRaw) : null;
  return price != null && chain
    ? [
        {
          symbol: "ETH",
          address: NATIVE,
          price,
          label: "ETH at the Liquity V1 PriceFeed",
          triggerLabel: "ETH",
          info: spFeedProv(chain.priceStale),
        },
      ]
    : [];
};

export function LiquityV1PoolPositionPage<Row extends PoolRow>({
  wallet,
  noun,
  path,
  listing,
  storeKey,
  words: w,
  reads,
  events,
  eventOf,
  moved,
  size,
  flows,
  flowsOver,
  after,
  learnMore,
  overview,
  ...cards
}: LiquityV1PoolPositionPageProps<Row>) {
  const { row, open, total, whole, readWhole, listed, lifePending } = reads;
  const olderCount = Math.max(0, total - listed.length);
  const rowById = useMemo(() => new Map(listed.map((r) => [r.event_key, r])), [listed]);
  const flowFocus = useFlowFocusValue(useFlowFocusRoot(flows?.focus ?? NO_FOCUS), flows?.timeline ?? null);
  const tl = useTimelineEvents(events, {
    storageKey: `${storeKey}-${wallet}`,
    protocolKey: storeKey,
    olderCount,
    size,
  });
  const boundary = useMemo(() => {
    const oldest = tl.sortedEvents[0];
    if (olderCount === 0 || !oldest || lifePending) return null;
    return boundaryFromLimit({
      total,
      listed: listed.length,
      cutBlock: oldest.blockNumber,
      cutAt: oldest.timestamp,
      state: null,
    });
  }, [olderCount, total, listed.length, tl.sortedEvents, lifePending]);
  // The event's sheet states the balance after it, so the chart asks for nothing.
  const unit = flows?.timeline.unit;
  const readAfter = useMemo<ReadAfter>(
    () => ({
      held: () => true,
      useRead: (event) =>
        useMemo((): AfterRead | null => {
          if (!event || !unit) return null;
          const at = after(event.id);
          if (!at?.side.totalAmount?.info)
            return { status: "none", why: "this event does not state the position after it" };
          const amount = units(big(at.raw));
          const usd = amount * 10 ** unit.scale;
          return {
            status: "ready",
            sides: {
              collateral: {
                usd,
                prov: at.side.totalAmount.info,
                assets: amount > 0 ? [{ symbol: unit.symbol, amount, usd }] : [],
              },
            },
          };
        }, [event]),
    }),
    [unit, after],
  );

  const heading = (
    <DetailTopRow
      session="liquity-v1"
      wallet={wallet}
      owner={{ wallet, position: { market: w.market, noun } }}
      fallbackHref={listing}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );
  if (!row)
    return (
      <div className="space-y-6 py-8">
        {heading}
        {reads.waiting ? <PositionLoading /> : <p className="text-sm text-rb-500">{w.unanswered}</p>}
      </div>
    );

  const name = { market: w.market, noun, id: wallet };
  const identityText = () => positionTitle("Liquity V1", name);
  const menu = (
    <DetailMenu
      pill={{ noun }}
      menu={{
        leading: () => (
          <FirstViewMenuRows
            noun={noun}
            status={
              open
                ? { key: "open", word: w.statusOpen, tone: "live" }
                : { key: "closed", word: w.statusClosed, tone: "muted" }
            }
            wallet={wallet}
            id={null}
            pagePath={path}
            identityText={identityText}
            name={positionName(name).text}
          />
        ),
        exports: {
          ...positionExports({
            title: identityText(),
            status: open ? w.statusOpen : w.statusClosed,
            wallet,
            tl,
            csvFilename: `${storeKey}-${wallet}.csv`,
            moved: (e) => moved(rowById.get(e.id)!),
            whole: readWhole
              ? async () => {
                  const rows = await readWhole();
                  const byId = new Map(rows.map((r) => [r.event_key, r]));
                  return {
                    events: rows.map(eventOf),
                    missing: Math.max(0, total - rows.length),
                    moved: (e) => moved(byId.get(e.id)!),
                  };
                }
              : undefined,
          }),
          reading: lifePending,
        },
      }}
      identityText={identityText}
      name={positionName(name).text}
    />
  );
  return (
    <FlowsStoreContext.Provider value={flowFocus.store}>
      <PositionPage
        heading={heading}
        overview={overview(menu)}
        notice={null}
        focus={flows ? flowFocus : null}
        map={{ off: "Liquity V1 has no map.", standard: "S280" }}
        activity={{ none: "Redemptions do not reach this position, so it has no tab of them.", standard: "S87" }}
        flows={{
          read: reads.flowsReady ? "done" : reads.lifeFailed ? "failed" : "reading",
          timeline: flows?.timeline ?? null,
          over: (only) => flowsOver((whole ?? []).filter((r) => only.has(r.event_key)))?.timeline ?? null,
          after: readAfter,
          explanation: (
            <div className="space-y-2 text-sm text-rb-500">
              {w.chart.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          ),
          learnMore,
          againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
        }}
        around={null}
        timeline={{
          ...cards,
          renderCard: copiedCards({ position: identityText }, cards.renderCard),
          tl,
          closed: !open,
          boundary,
          loadOlder: lifePending ? { state: "loading", load: () => {} } : undefined,
          persistKeyPrefix: storeKey,
          emptyLabel: w.empty,
        }}
      />
    </FlowsStoreContext.Provider>
  );
}
