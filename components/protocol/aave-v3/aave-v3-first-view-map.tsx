"use client";

// The Aave V3 account's map on the position page's first view: the window
// of the account's market on Aave V3's pooled lending shape map
// (`aaveShapeFacts`, lib/shared/rail-map/shapes/), cut out at the open zoom by
// `RailShapeWindowStill` (rails-ops standards/rail-map-shapes.md section 3,
// the cut-outs). The side panel is the account's activity as a small
// timeline: all of it while the account's wheel is chosen (the default), a
// pressed line's alone otherwise (`aaveEventLines`). The round button opens
// the account's map over the page, as the strip does.

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import { PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RailShapeWindowStill } from "@/components/shared/rail-map/rail-shape-window";
import { railShapeLayout } from "@/lib/shared/rail-map/shapes";
import { aaveEventLines, aaveLineHas, aaveLineName } from "@/lib/aave-v3/first-view-lines";
import { RailMapLayer, RailMapLayerWaiting, useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { FirstViewMapRow, firstViewPanelRoom } from "@/components/shared/first-view/map-row";
import { FirstViewEvents, firstViewRows, type FirstViewLineEvent } from "@/components/shared/first-view/events";
import { aaveAccountStripLit } from "@/components/protocol/aave-v3/aave-account-map-strip";
import { aaveV3MapWords } from "@/components/protocol/aave-v3/aave-v3-first-view";
import type { SpineColumnProps } from "@/components/shared/spine-column";
import { aaveV3T1Caption } from "@/components/protocol/aave-v3/aave-v3-ct-event-header";
import { AAVE_MAP_LIT_PARAM, aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import type { AaveAccountStrip } from "@/lib/aave-v3/account-map-strip-load";
import { positionWords } from "@/lib/aave-v3/event-templates";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AaveV3Context } from "@/lib/shared/types/protocols/aave-v3";

// check:prov reads this.
const PROV_EXEMPT =
  "the Aave V3 first view's map row: the map's counts and the side panel's spine amounts, whose receipts stay on the full map and the timeline's cards";

type AaveV3Event = BaseActivityEvent & { context: { protocol: "aave-v3"; data: AaveV3Context } };

// The full map's code, fetched on the button's press.
const loadLayer = () => import("@/components/protocol/aave-v3/aave-account-map-layer");
const Layer = dynamic(loadLayer, { ssr: false, loading: () => <RailMapLayerWaiting /> });

/** The row's spine: the reserve on the flank its balance moved by, as the
 *  timeline's card draws a supply, withdrawal, borrow or repay; a
 *  liquidation's warning node. A minimal spine: a swap, a transfer and a
 *  third party's act draw as their reserve's move, without the card's
 *  badges. */
function eventSpine(e: AaveV3Event): SpineColumnProps {
  const ctx = e.context.data;
  if (ctx.eventType === "liquidation" || ctx.eventType === "bad_debt_written_off")
    return { icon: "warning", warningTone: "critical", isLast: false };
  const value = Math.abs(Number(ctx.amount ?? "0")) || 0;
  if (value === 0 || !ctx.reserveSymbol) return { isLast: false };
  const right = ctx.eventType === "supply" || ctx.eventType === "repay" || ctx.eventType === "transfer_in";
  return {
    tokens: [
      {
        symbol: ctx.reserveSymbol,
        address: soleFlowAddress(e.flows, ctx.reserveSymbol),
        direction: right ? "right" : "left",
        value,
        side: ctx.eventType === "borrow" || ctx.eventType === "repay" ? "debt" : "collateral",
      },
    ],
    isLast: false,
  };
}

/** The account's events for the side panel, newest first. `collateral`: the
 *  market's reserves its supply backs borrowing with now, lowercase. */
export function aaveV3LineEvents(
  events: readonly AaveV3Event[],
  market: string,
  collateral: ReadonlySet<string> = new Set(),
): FirstViewLineEvent[] {
  return events
    .slice()
    .sort((a, b) => b.blockNumber - a.blockNumber)
    .map((e) => ({
      id: e.id,
      lines: aaveEventLines(e.context.data, market, e.wallet, collateral),
      label: aaveV3T1Caption(e.context.data, false, MAINNET_CHAIN_ID, e.wallet),
      spine: eventSpine(e),
      timestamp: e.timestamp,
    }));
}

export function AaveV3FirstViewMap({
  data,
  events,
  wallet,
  market,
  held,
  detailHref,
}: {
  data: Promise<AaveAccountStrip | null>;
  /** The account's events in the market: their lines read once the strip
   *  says which reserves are collateral (`aaveV3LineEvents`). */
  events: readonly AaveV3Event[];
  wallet: string;
  market: string;
  /** The reserves' addresses the position holds now, lower-cased. */
  held: readonly string[] | null;
  /** The full page: the whole timeline. */
  detailHref: string;
}) {
  return (
    <PositionMapStripReading data={data}>
      {(d) => <Drawn strip={d} events={events} wallet={wallet} market={market} held={held} detailHref={detailHref} />}
    </PositionMapStripReading>
  );
}

function Drawn({
  strip,
  events: raw,
  wallet,
  market,
  held,
  detailHref,
}: {
  strip: AaveAccountStrip;
  events: readonly AaveV3Event[];
  wallet: string;
  market: string;
  held: readonly string[] | null;
  detailHref: string;
}) {
  const layout = useMemo(() => railShapeLayout(strip.facts), [strip.facts]);
  const events = useMemo(() => {
    const m = market.toLowerCase();
    const backing = new Set(strip.collateral.filter((c) => c.market.toLowerCase() === m).map((c) => c.address));
    return aaveV3LineEvents(raw, market, backing);
  }, [raw, market, strip.collateral]);
  const words = aaveV3MapWords(market);
  // Null: the account's wheel, chosen by default (a press on it or on its
  // holdings comes back here), its whole activity listed. A pressed line
  // lists its events.
  const [sel, setSel] = useState<string | null>(null);
  const wheel = `station:account:${market}`;
  const ownStations = useMemo(
    () => new Set([wheel, `station:supply:${market}`, `station:debt:${market}`]),
    [wheel, market],
  );
  // The protocol's bar stands for all of it: the whole activity listed.
  const line = sel === "protocol" ? null : sel;
  const [mapH, setMapH] = useState<number | null>(null);
  const all = useMemo(() => (line ? events.filter((e) => aaveLineHas(e.lines, line)) : events), [events, line]);
  const room = firstViewPanelRoom(mapH);
  const rows = useMemo(() => firstViewRows(all, room), [all, room]);
  const lineName = line ? aaveLineName(line) : null;
  // A line with nothing on it says so by the name its heading takes.
  const lineNone = lineName
    ? positionWords("first_view_line_none", { line: lineName })
    : positionWords("first_view_line_none_unnamed");
  const heading = line
    ? lineName
      ? positionWords("first_view_line_events", { line: lineName })
      : positionWords("first_view_line_unnamed")
    : positionWords("first_view_events");
  // Every line the listed part's events moved on is lit, the rows past the
  // list's room included; with nothing pressed the account's wheel too.
  const lit = useMemo(
    () => [...new Set([...(line ? [] : [wheel]), ...all.flatMap((e) => e.lines)])],
    [all, line, wheel],
  );
  // The full map's link lights the market where the account used it, as
  // the strip's does.
  const marked = useMemo(
    () => aaveAccountStripLit(strip.still, strip.used, market, held),
    [strip.still, strip.used, market, held],
  );
  const q = new URLSearchParams({ focus: market });
  if (marked.length > 0) q.set(AAVE_MAP_LIT_PARAM, market);
  if (strip.fixture) q.set("fixture", strip.fixture);
  const href = `${aaveV3MapHref(wallet)}?${q}`;
  const button = useRef<HTMLAnchorElement>(null);
  const { open, show, hide } = useRailMapLayer(button);
  const dep = strip.deployment;
  const mapLabel = positionWords("first_view_map_label", { protocol: dep.name });
  return (
    <>
      <FirstViewMapRow
        mapHref={href}
        words={words}
        expand={{ ref: button, onExpand: show }}
        chosenHeading={heading}
        chosen={
          <FirstViewEvents
            rows={rows}
            room={room}
            listKey={`${line}:${room}`}
            empty={line ? lineNone : positionWords("first_view_events_none")}
            from={line ? events : undefined}
            whole={all}
            detail={{ href: detailHref, label: positionWords("first_view_full_timeline") }}
          />
        }
        drawing={
          <RailShapeWindowStill
            layout={layout}
            id={`account:${market}`}
            marked={lit}
            holder={{ address: wallet, protocol: dep.id, protocolName: dep.name }}
            label={mapLabel}
            onHeight={setMapH}
            pick={{ sel, choose: (s) => setSel(s && ownStations.has(s) ? null : s) }}
          />
        }
      />
      {open && (
        <RailMapLayer label={mapLabel} onClose={hide}>
          <Layer
            wallet={wallet}
            fixture={strip.fixture}
            groups={[market]}
            lit={marked.length > 0}
            closeHref={href}
            onClose={hide}
          />
        </RailMapLayer>
      )}
    </>
  );
}
