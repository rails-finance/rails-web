"use client";

// The Trove's own map on the Trove page's first view (ui-jobs 1028): Liquity
// V2's one map cut to the Trove's branch and then to a fixed frame round the
// Trove (`liquityTroveFrame`), filling the slot's width. Beside the panel
// (from lg) the map keeps its full-width height and a narrower slot spreads
// its rows apart (`railOneStretch`); stacked, it scales whole. The side panel
// is the Trove's activity as a small timeline: all of it while the Trove's
// interchange is chosen (the default), a pressed line's alone otherwise
// (Miles, 14 Dec 2026). The round button opens the Trove's expanded view
// over the page: this segment beside its whole branch.

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { HOVER_ROW, INLINE_LINK } from "@/lib/shared/ui-grammar";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-drawing";
import { PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RAIL_STRIP, railStripPlace } from "@/lib/shared/rail-map/strip";
import { railOneDrawIn, railOneStretch } from "@/lib/shared/rail-map/one-stretch";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityOneMapState, liquityOneMapView, liquityTroveFrame } from "@/lib/liquity-v2/rail-one-map";
import { liquityOneLights } from "@/lib/liquity-v2/rail-one-lights";
import type { LiquityTroveOne } from "@/lib/liquity-v2/trove-map-strip";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";
import { formatDate, formatDateShortYear } from "@/lib/date";
import { SmallSpineScale, SPINE_SMALL_GRID } from "@/components/shared/activity-timeline";
import { SPINE_COLORS, SpineColumn, type SpineColumnProps } from "@/components/shared/spine-column";
import { SpineRowContext, type SpineRowSlot } from "@/components/shared/mobile-spine";
import { liquityLineName, liquityTroveSegment } from "@/lib/liquity-v2/trove-event-lines";
import { ArrowDown } from "lucide-react";
import { RailMapLayer, useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { FirstViewMapRow } from "@/components/shared/first-view/map-row";
import { TROVE_MAP_WORDS } from "@/components/trove/TroveFirstView";

/** The frame's largest zoom, near the Aave market map's on a position page. */
const Z_MAX = 1.4;
/** A phone's width before the slot is measured. */
const PHONE_GUESS = 360;
/** The most the rows spread apart beside the panel; past it the slanted
 *  lines run too steep. */
const STRETCH_MAX = 1.6;
/** The room on screen between the protocol's bar and the branch's box, as
 *  between the bar and the card on the full page. */
const BAR_GAP = 8;
/** Tailwind's lg, where the panel moves beside the map. */
const BESIDE = "(min-width: 64rem)";

/** One of the Trove's events for the side panel: its lines on the map
 *  (`liquityEventLines`, none where it is not mapped), and its label,
 *  amounts and date as the timeline draws them. Newest first. */
export interface TroveLineEvent {
  id: string;
  lines: readonly string[];
  label: string;
  /** Its spine column, as the timeline's card draws it (`liquitySpine`). */
  spine: SpineColumnProps;
  /** As the timeline's events carry it (`lib/date`'s formatters read it). */
  timestamp: number;
}

/** The panel's rows beside the map: as many of the first `ROWS_MAX` as the
 *  map's height holds, measured as drawn (`MiniTimeline`), never fewer than
 *  `ROWS_MIN`; stacked, `ROWS_STACKED`. */
const ROWS_MIN = 3;
const ROWS_MAX = 12;
const ROWS_STACKED = 5;

export function LiquityTroveOneMap({
  data,
  events,
  detailHref,
}: {
  data: Promise<LiquityTroveOne | null>;
  events: readonly TroveLineEvent[];
  /** The Trove's whole activity and lifetime flows (`?view=detail`). */
  detailHref: string;
}) {
  return (
    <PositionMapStripReading data={data}>
      {(d) => <Drawn one={d} events={events} detailHref={detailHref} />}
    </PositionMapStripReading>
  );
}

function Drawn({
  one,
  events,
  detailHref,
}: {
  one: LiquityTroveOne;
  events: readonly TroveLineEvent[];
  detailHref: string;
}) {
  // Null: the Trove's interchange, chosen by default (a press on it comes
  // back here), its whole activity listed. A pressed line lists its own.
  const [sel, setSel] = useState<string | null>(null);
  const station = `station:troves:${one.branch}`;
  const line = sel;
  const seg = useTroveSegment(one);
  // The map's height beside the panel (null stacked): the panel lists as
  // many rows as it holds.
  const [mapH, setMapH] = useState<number | null>(null);
  const all = line ? events.filter((e) => e.lines.includes(line)) : events;
  const rows = useMemo(() => all.slice(0, mapH == null ? ROWS_STACKED : ROWS_MAX), [all, mapH]);
  // Beside the map the list fills its height, first row to last.
  const room = mapH;
  // The list's heading names the chosen line; the button under it opens
  // the full timeline filtered to it, or the whole of it.
  const lineName = line ? liquityLineName(line) : null;
  const heading = line ? (lineName ? `${lineName} events` : "Events on this line") : "Trove events";
  const toFull = lineName ? `${lineName} events in the full activity timeline` : "The full activity timeline";
  // Every line the chosen part's events moved on is lit, the rows past the
  // list's room included: the Trove's whole activity on its own.
  const lit = useMemo(() => [...new Set(all.flatMap((e) => e.lines))], [all]);
  // The round button opens the expanded view over the page (`?map`, the
  // position map layer's history and focus rules); focus returns to it.
  const button = useRef<HTMLAnchorElement>(null);
  const { open, show, hide } = useRailMapLayer(button);
  return (
    <>
      <FirstViewMapRow
        mapHref={one.href}
        words={TROVE_MAP_WORDS}
        expand={{ ref: button, onExpand: show }}
        chosenHeading={heading}
        chosen={
          // The full timeline's button comes on hover over the list, as
          // the heading tools do, and stays shown on a touch screen (Miles,
          // 15 Dec 2026); the dates end on the info bar's content edge.
          <div className={`relative flex h-full flex-col lg:pr-4 ${HOVER_ROW}`} data-first-view-lines="">
            {rows.length === 0 ? (
              <p className="text-sm leading-6 text-rb-500" data-first-view-line-none="">
                {line ? "No activity on this line for this Trove." : "No activity read for this Trove."}
              </p>
            ) : (
              <MiniTimeline key={`${line}:${room}`} rows={rows} room={room} />
            )}
            {line === "holder" && one.others && <OtherProtocols others={one.others} />}
            {/* The full timeline, filtered to the chosen line (`?line=`),
                where the list holds any of it; stacked, centred under the
                list (Miles, 14 Dec 2026); beside the map, 8px under the
                list's foot, clear of the last row's date. */}
            {rows.length > 0 && (
              <Link
                href={line && lineName ? `${detailHref}&line=${encodeURIComponent(line)}` : detailHref}
                aria-label={toFull}
                title={toFull}
                data-hover-tool=""
                className="mt-4 flex size-12 shrink-0 items-center justify-center self-center rounded-full bg-black text-white ring-1 ring-rb-700 hover:bg-rb-900 focus-ring lg:absolute lg:-bottom-14 lg:right-4 lg:mt-0 lg:before:absolute lg:before:inset-x-0 lg:before:-top-2 lg:before:h-2 lg:before:content-['']"
                data-first-view-detail=""
              >
                <ArrowDown className="size-6" strokeWidth={2.5} aria-hidden="true" />
              </Link>
            )}
          </div>
        }
        drawing={
          <TroveSegment
            one={one}
            seg={seg}
            stretch
            marked={lit}
            onHeight={setMapH}
            pick={{ sel, choose: (s) => setSel(s === station ? null : s) }}
          />
        }
      />
      {open && (
        <RailMapLayer label={`${LIQUITY_V2_RAIL.words.mapLabel}: this Trove`} onClose={hide}>
          <TroveExpanded one={one} onClose={hide} />
        </RailMapLayer>
      )}
    </>
  );
}

/** The Trove's segment: Liquity V2's one map cut to the Trove's branch and
 *  then to the frame round the Trove. */
function useTroveSegment(one: LiquityTroveOne) {
  const cfg = useMemo(
    () => ({
      ...LIQUITY_V2_RAIL_CONFIG,
      branches: LIQUITY_V2_RAIL_CONFIG.branches.filter((b) => b.key === one.branch),
    }),
    [one.branch],
  );
  return useMemo(() => {
    const { view, box } = liquityTroveFrame(
      liquityOneMapView(cfg, liquityOneMapState(cfg, one.model, one.unserved), { bar: true, trove: true }),
      one.branch,
    );
    return { framed: liquityTroveSegment(view, one.branch), frame: box };
  }, [cfg, one.model, one.unserved, one.branch]);
}

type TroveSegmentCut = ReturnType<typeof useTroveSegment>;

/** The segment drawn to its slot's width. With `stretch`, beside the panel
 *  (from lg) it keeps its full-width height and a narrower slot spreads its
 *  rows apart (`railOneStretch`); otherwise, and stacked, it scales whole. */
function TroveSegment({
  one,
  seg,
  stretch = false,
  marked,
  onHeight,
  pick,
}: {
  one: LiquityTroveOne;
  seg: TroveSegmentCut;
  stretch?: boolean;
  /** The parts lit while nothing is pressed; unset, the Trove's. */
  marked?: readonly string[];
  /** The drawing's height beside the panel (from lg), null stacked. */
  onHeight?: (h: number | null) => void;
  pick?: { sel: string | null; choose: (sel: string | null) => void };
}) {
  const { framed, frame } = seg;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [beside, setBeside] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    const mq = window.matchMedia(BESIDE);
    const onMq = () => setBeside(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", onMq);
    };
  }, []);
  // The frame fills the slot's width up to `Z_MAX`, its left edge (the
  // address's bar) on the slot's (Miles, 14 Dec 2026), a pad at its right.
  // Stacked, its height follows in proportion; beside the panel it keeps
  // the height `Z_MAX` gives, the rows spread apart by up to `STRETCH_MAX`.
  // A wider slot shows more of the map right of the frame.
  const zOf = (w: number) => Math.min(Z_MAX, Math.max(0, w - RAIL_STRIP.wide.pad) / frame.w);
  const ky = stretch && beside && width != null ? Math.min(STRETCH_MAX, Z_MAX / Math.max(zOf(width), 1e-6)) : 1;
  // The branch drawn in to `BAR_GAP` right of the protocol's bar at this
  // zoom (Miles, 14 Dec 2026), as a card sits beside its bar on the full
  // page; a wider slot shows more of the map at the right.
  const z = zOf(width ?? 760);
  // The branch's zone and the drawing's top and bottom are the bars'
  // (Miles, 15 Dec 2026): the lines leaving the frame end at their foot.
  const { view, bars } = useMemo(() => {
    const stretched = railOneStretch(framed, frame.y, ky);
    const band = stretched.bands.find((b) => b.key === one.branch);
    const bar = stretched.wall?.box ?? stretched.hub.bar;
    const px = stretched.wall?.px ?? stretched.hub.bar?.px;
    const bars = bar ? { y: bar.y, h: bar.h } : null;
    if (!band || !bar || z <= 0) return { view: stretched, bars };
    // A bar narrowed to `px` moves left by what the address's bar gives up
    // (the drawing's `Wall`): its right edge is its left less its width,
    // plus twice the narrowed width.
    const W = px ? Math.min(bar.w, px / z) : bar.w;
    const right = stretched.wall ? bar.x - bar.w + 2 * W : bar.x + W;
    const drawn = railOneDrawIn(stretched, band.box.x, band.box.x - right - BAR_GAP / z);
    return {
      view: {
        ...drawn,
        // The segment is cut to the one branch: every zone is its.
        zones: drawn.zones.map((zn) => ({ ...zn, box: { ...zn.box, y: bar.y, h: bar.h } })),
      },
      bars,
    };
  }, [framed, frame.y, ky, z, one.branch]);
  const lights = useMemo(() => liquityOneLights(view), [view]);
  const fit = (w: number) => {
    const z = zOf(w);
    const top = bars?.y ?? frame.y;
    const fh = bars?.h ?? frame.h * ky;
    const crop = {
      at: [frame.x + (z > 0 ? w / (2 * z) : frame.w / 2), top + fh / 2] as [number, number],
      z,
    };
    const h = Math.ceil(fh * z);
    return { ...crop, place: railStripPlace(view.size, crop, h), h };
  };
  const wide = fit(width ?? 760);
  const besideH = beside && width != null ? wide.h : null;
  useEffect(() => onHeight?.(besideH), [onHeight, besideH]);
  return (
    <div ref={box} data-first-view-one-map={one.branch}>
      <RailOneStill
        view={view}
        crops={{ phone: fit(width ?? PHONE_GUESS), wide }}
        marked={marked ?? one.marked}
        lights={lights}
        holder={{ address: one.owner, protocol: "liquity", protocolName: LIQUITY_V2_RAIL_CONFIG.protocol }}
        label={LIQUITY_V2_RAIL.words.mapLabel}
        bright={[one.branch]}
        {...(pick ? { pick: { ...pick, inert: ["lane:gas-comp"] } } : {})}
      />
    </div>
  );
}

/** The Trove's expanded view (ui-jobs 1028, Miles 14 Dec 2026): the whole
 *  of the Trove's branch over the page, its sheets saying what each line
 *  does, and Key; the activity stays on the page. */
function TroveExpanded({ one, onClose }: { one: LiquityTroveOne; onClose: () => void }) {
  // Liquity's other branches, each a stub opening the address's map there.
  const stubs = useMemo(
    () =>
      LIQUITY_V2_RAIL_CONFIG.branches
        .filter((b) => b.key !== one.branch)
        .map((b) => {
          const [path, query = ""] = one.href.split("?");
          const q = new URLSearchParams(query);
          q.set("focus", b.key);
          q.delete("trove");
          return { key: b.key, name: `${b.symbol} branch`, href: `${path}?${q}`, linkText: "View on the map" };
        }),
    [one.branch, one.href],
  );
  return (
    <LiquityOneMap
      model={one.model}
      address={one.owner}
      unserved={one.unserved}
      branches={[one.branch]}
      stubs={stubs}
      closeHref={one.href}
      focus={one.branch}
      marked={one.marked}
      bright={[one.branch]}
      onClose={onClose}
    />
  );
}

/** The side panel's events as a small timeline (Miles, 14 Dec 2026): each
 *  row's nodes are the timeline card's spine column (`SpineColumn`, bare,
 *  at the small scale),
 *  on a line down the rows, then the label and the date. Its sides are
 *  cut to the amounts they hold (`[data-first-view-mini-timeline]`,
 *  app/globals.css), so the label has the room. */
function MiniTimeline({ rows, room }: { rows: readonly TroveLineEvent[]; room: number | null }) {
  // Beside the map, the rows are drawn once and measured before paint; the
  // ones past `room` are dropped. A new room or line remounts the list.
  const list = useRef<HTMLOListElement>(null);
  const [shown, setShown] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (room == null || !list.current) return;
    const items = [...list.current.querySelectorAll<HTMLElement>(":scope > li")];
    const n = items.filter((li) => li.offsetTop + li.offsetHeight <= room).length;
    setShown(Math.max(ROWS_MIN, n));
  }, [room]);
  return (
    // The chips draw no filter press: the list filters nothing.
    <SpineRowContext.Provider value={MINI_ROW}>
      <SmallSpineScale>
        <ol
          ref={list}
          className="relative flex flex-col justify-between"
          style={room != null ? { ...SPINE_SMALL_GRID, height: room } : SPINE_SMALL_GRID}
          data-first-view-mini-timeline=""
          data-prov-exempt="the timeline rows' spine amounts"
        >
          <span
            className="absolute bottom-6 left-[calc(3rem+23px)] top-6 w-px"
            style={{ backgroundColor: SPINE_COLORS.default }}
            aria-hidden="true"
          />
          {rows.slice(0, shown ?? rows.length).map((e) => (
            <li key={e.id} className="flex items-center gap-3" data-first-view-line-event={e.lines.join(" ")}>
              <span className="shrink-0 py-2">
                {/* The receipts stay on the timeline's cards. */}
                <SpineColumn {...e.spine} rateProv={undefined} bare tip={null} isLast={false} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-rb-400">{e.label}</span>
              <span className="shrink-0 text-xs tabular-nums text-rb-500" title={formatDate(e.timestamp)}>
                {formatDateShortYear(e.timestamp)}
              </span>
            </li>
          ))}
        </ol>
      </SmallSpineScale>
    </SpineRowContext.Provider>
  );
}

const MINI_ROW: SpineRowSlot = { target: true, byOwner: true };

/** The wallet bar's sheet on the Trove page (Miles, 14 Dec 2026): the
 *  owner's positions in the other protocols Rails tracks, each opening the
 *  wallet's positions there. */
function OtherProtocols({ others }: { others: NonNullable<LiquityTroveOne["others"]> }) {
  return (
    <div className="mt-4" data-one-other-protocols="">
      <h3 className="text-sm font-bold text-foreground">Other protocols</h3>
      {others.length === 0 ? (
        <p className="mt-1 text-sm leading-6 text-rb-500">No other positions Rails tracks.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm leading-6">
          {others.map((o) => (
            <li key={o.name}>
              {o.href ? (
                <Link href={o.href} className={INLINE_LINK}>
                  {o.name}
                </Link>
              ) : (
                o.name
              )}
              <span className="text-rb-500"> · {o.open > 0 ? `${o.open} open` : `${o.total} closed`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
