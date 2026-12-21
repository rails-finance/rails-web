"use client";

// The Aave V3 account's map on the position page's first view: the account
// strip's still, Aave V3's one map cut to the account's
// market (lib/aave-v3/account-map-strip-load.ts), drawn to the slot by the
// shared `PositionMapFramedStill`. The side panel is the account's activity
// as a small timeline: all of it by default, a pressed line's alone. The
// round button opens the account's map over the page, as the strip does.

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import { PositionMapFramedStill, PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RailMapLayer, RailMapLayerWaiting, useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { FirstViewMapRow, firstViewPanelRoom } from "@/components/shared/first-view/map-row";
import { FirstViewEvents, firstViewRows, type FirstViewLineEvent } from "@/components/shared/first-view/events";
import { aaveAccountStripLit } from "@/components/protocol/aave-v3/aave-account-map-strip";
import { aaveV3MapWords } from "@/components/protocol/aave-v3/aave-v3-first-view";
import type { SpineColumnProps } from "@/components/shared/spine-column";
import { aaveV3T1Caption } from "@/components/protocol/aave-v3/aave-v3-ct-event-header";
import { aaveOneLights } from "@/lib/aave-v3/rail-one-lights";
import { railOneWheel } from "@/lib/shared/rail-map/one-map-wheel";
import { RAIL_ONE_STATION, type RailOneMapView } from "@/lib/shared/rail-map/one-map";
import type { Pt } from "@/lib/shared/rail-map/types";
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

/** The lines of the market's map an event moved on: Supply for a supply or
 *  a withdrawal, Borrow for a borrow or a repay, both for a liquidation. */
function eventLines(e: AaveV3Event, market: string): string[] {
  const t = e.context.data.eventType;
  const supply = `route:supply:${market}`;
  const borrow = `route:borrow:${market}`;
  if (t === "supply" || t === "withdraw") return [supply];
  if (t === "borrow" || t === "repay") return [borrow];
  if (t === "liquidation") return [supply, borrow];
  if (t === "transfer_in" || t === "transfer_out") return [`route:atoken:${market}`];
  return [];
}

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

/** The market as the first view draws it (Miles, 15 Dec 2026): its
 *  Position, the protocol's focal point, a wheel as the Trove's interchange
 *  is, and the repay with aTokens' U moved left to stand as clear of the
 *  wheel's rim as it stood of the station's circles. */
function aaveFirstViewSegment(still: RailOneMapView, market: string): RailOneMapView {
  const select = `station:market:${market}`;
  const stops = still.stations.find((s) => s.select === select)?.stops;
  const view = railOneWheel(still, select);
  if (!stops || stops.length < 2) return view;
  const { r, ring } = RAIL_ONE_STATION;
  // The wheel's rim past its hole, less a circle's edge past its stop.
  const d = Math.abs(stops[stops.length - 1][1] - stops[0][1]) / 2 + 2 * ring + r - (r + ring / 2);
  const isU = (p: { select: string; group: string | null }) =>
    p.group === market && p.select.startsWith("route:atoken:");
  const left = (p: Pt): Pt => [p[0] - d, p[1]];
  return {
    ...view,
    tracks: view.tracks.map((t) =>
      isU(t) ? { ...t, points: t.points.map(left), ...(t.pill ? { pill: left(t.pill) } : {}) } : t,
    ),
    icons: view.icons?.map((i) => (isU(i) ? { ...i, at: left(i.at) } : i)),
    counts: view.counts.map((c) => (isU(c) ? { ...c, at: left(c.at) } : c)),
  };
}

/** The account's events for the side panel, newest first. */
export function aaveV3LineEvents(events: readonly AaveV3Event[], market: string): FirstViewLineEvent[] {
  return events
    .slice()
    .sort((a, b) => b.blockNumber - a.blockNumber)
    .map((e) => ({
      id: e.id,
      lines: eventLines(e, market),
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
  events: readonly FirstViewLineEvent[];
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
  events,
  wallet,
  market,
  held,
  detailHref,
}: {
  strip: AaveAccountStrip;
  events: readonly FirstViewLineEvent[];
  wallet: string;
  market: string;
  held: readonly string[] | null;
  detailHref: string;
}) {
  const view = useMemo(() => aaveFirstViewSegment(strip.still, market), [strip.still, market]);
  const words = aaveV3MapWords(market);
  // Null: the account's whole activity listed. A pressed line lists its own.
  const [sel, setSel] = useState<string | null>(null);
  const line = sel && /^route:(supply|borrow|atoken):/.test(sel) ? sel : null;
  const [mapH, setMapH] = useState<number | null>(null);
  const all = useMemo(() => (line ? events.filter((e) => e.lines.includes(line)) : events), [events, line]);
  const room = firstViewPanelRoom(mapH);
  const rows = useMemo(() => firstViewRows(all, room), [all, room]);
  const lineWord = line?.startsWith("route:supply:")
    ? positionWords("first_view_supply_events")
    : line?.startsWith("route:borrow:")
      ? positionWords("first_view_borrow_events")
      : null;
  const heading = lineWord ?? positionWords("first_view_events");
  const lineNone = line?.startsWith("route:supply:")
    ? positionWords("first_view_supply_none")
    : line?.startsWith("route:borrow:")
      ? positionWords("first_view_borrow_none")
      : positionWords("first_view_line_none");
  const marked = useMemo(() => aaveAccountStripLit(view, strip.used, market, held), [view, strip.used, market, held]);
  // The market's band, framed from the address's bar to the map's right
  // edge.
  const frame = useMemo(() => {
    const band = view.bands.find((b) => b.key === market);
    const bar = view.hub.bar;
    if (!band || !bar) return { x: 0, y: 0, w: view.size.w, h: view.size.h };
    const x = bar.x;
    return { x, y: band.box.y, w: band.box.x + band.box.w - x, h: band.box.h };
  }, [view, market]);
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
          <PositionMapFramedStill
            view={view}
            frame={frame}
            band={market}
            stretch
            marked={marked}
            lightsOf={aaveOneLights}
            holder={{ address: wallet, protocol: dep.id, protocolName: dep.name }}
            label={mapLabel}
            onHeight={setMapH}
            pick={{ sel, choose: setSel }}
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
