"use client";

// One wallet's position in one Pendle market on the shared position page
// (components/shared/position-page/position-page.tsx): Pendle's parts, from
// the wallet's one answer. The list is the wallet's router events in the
// market; what the routers did not log is a row over it
// (pendle-note-rows.tsx).

import { copiedCards } from "@/components/shared/event-copy-context";
import { useMemo } from "react";
import { Store } from "lucide-react";
import { DetailMenu } from "@/components/shared/position-card";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { PositionReadProvider } from "@/components/shared/position-read";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { PendleEventCard } from "@/components/protocol/pendle/pendle-event-card";
import { PendleFirstView } from "@/components/protocol/pendle/pendle-first-view";
import { pendleExplanation, pendleFlowsContent } from "@/components/protocol/pendle/pendle-flows-explanation";
import { pendleNoteRows } from "@/components/protocol/pendle/pendle-note-rows";
import { usePendleReadAfter } from "@/components/protocol/pendle/read-after";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { eventId } from "@/lib/pendle/event-label";
import { pendleActivities, pendleExplorer, pendleMoved } from "@/lib/pendle/explorer";
import { pendleFlows } from "@/lib/pendle/flow-timeline";
import { marketName } from "@/lib/pendle/format";
import { pendleExportEvents, tellPendleEvent } from "@/lib/pendle/export-events";
import { pendleNotesMarkdown } from "@/lib/pendle/note-heads";
import { pendleMarketHref, pendleWalletHref } from "@/lib/pendle/routes";
import { positionClosed } from "@/lib/pendle/rules";
import type { PendleWalletPositions } from "@/lib/pendle/types";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

/** `market` is one of `data.positions`. */
export function PendlePositionPage({ data, market }: { data: PendleWalletPositions; market: string }) {
  const { wallet, block, timestamp, tokens: meta } = data;
  const p = useMemo(() => data.positions.find((x) => x.tokens.market.address === market)!, [data, market]);
  const t = p.tokens;
  const rows = useMemo(() => data.timeline.filter((r) => r.market === market), [data.timeline, market]);
  const byId = useMemo(() => new Map(rows.map((r) => [eventId(r), r])), [rows]);
  const activity = useMemo(() => pendleActivities(rows, wallet), [rows, wallet]);
  const tl = useTimelineEvents(activity, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `pendle-${market}-${wallet}`,
    protocolKey: "pendle",
  });
  const flows = useMemo(() => pendleFlows(p, rows, data), [p, rows, data]);
  const after = usePendleReadAfter(flows);
  const focus = useFlowFocusValue(useFlowFocusRoot(flows.focus), flows.timeline, "done");

  const closed = positionClosed(p);
  const expired = p.maturity.expired === true;
  const noun = POSITION_NOUN.pendle;
  const words = { market: marketName(t), noun, id: wallet };
  const tell = tellPendleEvent((e) => byId.get(e.id), { tokens: t, meta });
  const identityText = () => positionTitle("Pendle", words);
  const name = positionName(words).text;
  const menu = (
    <DetailMenu
      pill={{ noun }}
      menu={{
        leading: () => (
          <FirstViewMenuRows
            noun={noun}
            status={
              closed
                ? { key: "closed", word: "Closed", tone: "muted" }
                : expired
                  ? { key: "matured", word: "Matured", tone: "muted" }
                  : { key: "open", word: "Open", tone: "live" }
            }
            wallet={wallet}
            id={null}
            pagePath={`${pendleWalletHref(wallet)}/${market}`}
            identityText={identityText}
            name={name}
          >
            <ToolsMenuItem
              icon={<Store size={16} />}
              title="Open the market"
              subtitle={marketName(t)}
              href={pendleMarketHref(market)}
              item="pendle-market"
            />
          </FirstViewMenuRows>
        ),
        exports: positionExports({
          title: identityText(),
          status: closed ? "Closed" : expired ? "Matured" : "Open",
          wallet,
          tl,
          csvFilename: `pendle-${market}-${wallet}.csv`,
          moved: (e) => pendleMoved(byId.get(e.id)!, t, meta),
          uncounted: data.truncated ? "newer" : null,
          listNote: "The list holds router events only.",
          tables: () => pendleNotesMarkdown(p, data),
          told: (notes) => pendleExportEvents(tl.sortedEvents, tl.eventNumberOf, tell, notes),
        }),
      }}
      identityText={identityText}
      name={name}
    />
  );

  const notes = pendleNoteRows(p, data);
  const timeline: PositionTimeline = {
    tl,
    closed,
    notice: notes,
    liveWindow: { none: "A Pendle position has no rate-change cooldown.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    persistKeyPrefix: `pendle:${market}`,
    eventPage: (slot) => pendleExplorer.eventPage({ ...slot, row: byId.get(slot.event.id)!, wallet, tokens: t, meta }),
    emptyLabel: "No router event names this wallet in this market.",
    renderCard: copiedCards({ tell, position: identityText }, (event, at) => {
      const row = byId.get(event.id);
      return row ? (
        <PendleEventCard
          row={row}
          tokens={t}
          meta={meta}
          side="wallet"
          isLast={at.isLast ?? false}
          eventNumber={at.eventNumber}
        />
      ) : null;
    }),
  };
  return (
    // Focus (ui-jobs 557): the market is in focus when its PT, YT, SY, yield token or LP is.
    <PositionReadProvider focus={{ source: t }} read={{ kind: "chain", block, at: timestamp }}>
      <div className="contents" data-pendle-position={market} data-pendle-block={block}>
        <PositionPage
          heading={
            <DetailTopRow
              session="pendle"
              fallbackHref={pendleWalletHref(wallet)}
              wallet={wallet}
              owner={{ wallet, filterProtocol: null, position: { market: marketName(t), noun } }}
              assets={[]}
              tools={false}
              showPrices={false}
              showStamp={false}
            />
          }
          overview={
            <PendleFirstView p={p} wallet={wallet} block={block} timestamp={timestamp} rows={rows} menu={menu} />
          }
          // With no event there is no list to stand over.
          notice={rows.length === 0 ? notes : null}
          focus={flows.timeline ? focus : null}
          map={{ none: "Not a lending or CDP explorer, so no rail map.", standard: "S280" }}
          activity={{ off: "The market's changes have no tab yet.", standard: "S87" }}
          flows={{
            read: "done",
            timeline: flows.timeline,
            undrawn: flows.timeline ? undefined : `No chart is drawn. ${flows.undrawn.map((u) => u.why).join(" ")}`,
            over: () => undefined,
            after,
            // With no chart, its place says why.
            explanation: pendleExplanation(p, { block, meta, undrawn: flows.timeline ? flows.undrawn : [] }),
            inText: "all",
            liveOut: false,
            learnMore: pendleFlowsContent(p),
            againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
          }}
          around={null}
          timeline={timeline}
        />
      </div>
    </PositionReadProvider>
  );
}
