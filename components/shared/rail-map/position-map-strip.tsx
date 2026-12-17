"use client";

// The position map strip (ui-jobs 987, standard rows S280 and S281): on a
// position page, a shallow still of the family's one map, cropped hard to
// the position's group, the position's routes lit and the rest muted; a
// thumbnail on the position's station on a phone. One press opens the full
// map over the page focused on the group with the position lit
// (position-map-layer.tsx, `?map`); pop-ups, counts and zoom live there.
// The strip stays a link to the map page, for a new tab or no script. No
// panel and no tab. The protocol's sidebar runs at its left, as beside the
// timeline below it (section-sidebar.tsx). A family hands it its one map's
// view, what a selection lights, and the crop's groups and station
// (lib/shared/rail-map/strip.ts); a pooled account's strip shows its first
// band and says how many more the map holds.

import { Suspense, use, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-drawing";
import { useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { SectionSidebar } from "@/components/shared/section-sidebar";
import { SectionCollapseScript, useSectionCollapse } from "@/components/shared/section-collapse";
import { DiscChevron } from "@/components/shared/expand-chevron";
import { firstViewSplitQuery } from "@/lib/shared/ui-grammar";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";
import { railOneDrawIn, railOneStretch } from "@/lib/shared/rail-map/one-stretch";
import {
  RAIL_STRIP,
  railStripBands,
  railStripPhone,
  railStripPlace,
  railStripView,
  railStripWideAt,
  railStripJunction,
  railStripWhole,
  RAIL_STRIP_FRAME,
  type RailStripFocus,
} from "@/lib/shared/rail-map/strip";

/** Where a position page draws the strip: above its card, above Lifetime
 *  flows, or above the timeline. The one line to change to move it on every
 *  family's page. */
export type PositionMapStripSlot = "above-card" | "above-flows" | "above-timeline";
export const POSITION_MAP_STRIP_AT: PositionMapStripSlot = "above-flows";

/** The strip where the page's slot is the strip's place, else nothing.
 *  Each page puts one at each slot. */
export function PositionMapStripSlotAt({ at, strip }: { at: PositionMapStripSlot; strip?: ReactNode }) {
  return at === POSITION_MAP_STRIP_AT && strip ? <>{strip}</> : null;
}

/** The strip's heading, over the map and outside its link. */
const TITLE = "Position map";

/** The collapse store's key (lib/shared/flows-collapse-store.ts): one for
 *  the strip on every position page, so a reader who puts it away has it
 *  away everywhere. */
const COLLAPSE_KEY = "position-map";

/** The frame's ground: the panels' raised surface, as Lifetime flows and
 *  the timeline card have, or the page's canvas. One word to compare them. */
export type RailStripSurface = "raised" | "page";
export const RAIL_STRIP_SURFACE: RailStripSurface = "raised";

/** The frame: no line at rest, a neutral hairline while the reader is on it
 *  or the map's link has focus, on the chosen ground. The map runs to its
 *  edges; put away, the map fades to the ground and the frame keeps the
 *  heading's pill. */
const FRAME = `group/strip relative overflow-hidden rounded-2xl border border-transparent transition-colors duration-150 hover:border-[var(--edge-row-hover)] has-[[data-position-map-strip]:focus-visible]:border-[var(--edge-row-hover)] ${
  RAIL_STRIP_SURFACE === "raised" ? "bg-raised" : "bg-background"
}`;

/** The heading's pill, over the map's top left: the map's Key and Close
 *  pills (rail-one-map.tsx) with the title and its chevron. */
const PILL =
  "absolute bottom-2.5 left-2.5 z-10 md:bottom-auto md:top-2.5 flex items-center rounded-full border border-rb-200 bg-[var(--surface-overlay)] p-1 shadow-md dark:border-rb-800";
const PILL_BUTTON =
  "group/pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-[var(--rail-idle)] focus-visible:outline-2 focus-visible:outline-[var(--rail-loop)]";

/** The map's body: open, its full height; put away, it fades and closes to
 *  the pill's row (the store's pre-paint attribute drives it, so a strip put
 *  away on an earlier page never flashes open). */
const BODY =
  "grid grid-rows-[1fr] opacity-100 transition-[grid-template-rows,opacity] duration-300 ease-[ease] group-data-[flows-collapsed=1]/strip:grid-rows-[0fr] group-data-[flows-collapsed=1]/strip:opacity-0 motion-reduce:transition-none";

/** The strip's room while its answer reads, so the page does not jump:
 *  its heading's row and RAIL_STRIP's heights, phone then wide. */
function StripRoom() {
  return <div className="h-[138px] md:h-[186px]" aria-hidden="true" data-position-map-strip="reading" />;
}

/** A family's strip reads its answer apart from the page: `data` resolves
 *  to what it draws, or null where there is no map to show. */
export function PositionMapStripReading<T>({
  data,
  children,
}: {
  data: Promise<T | null>;
  children: (d: T) => ReactNode;
}) {
  return (
    <Suspense fallback={<StripRoom />}>
      <Resolved data={data}>{children}</Resolved>
    </Suspense>
  );
}

function Resolved<T>({ data, children }: { data: Promise<T | null>; children: (d: T) => ReactNode }) {
  const d = use(data);
  return d == null ? null : <>{children(d)}</>;
}

export function PositionMapStrip({
  view,
  focus,
  marked,
  lights,
  holder,
  href,
  label,
  linkLabel,
  maxBands = 1,
  anatomy,
  layer,
  fit = "crop",
  mapLink,
}: {
  /** The family's one map. */
  view: RailOneMapView;
  /** The position's groups and station. */
  focus: RailStripFocus;
  /** The position's parts, lit. */
  marked: readonly string[];
  lights?: (sel: string, part: string) => boolean;
  holder?: { address: string; protocol: string; protocolName: string };
  /** The full map, focused on the group with the position lit. */
  href: string;
  /** The map's name for a screen reader ("Liquity V2 rail map"). */
  label: string;
  /** The link's words: "Open the Liquity V2 map with this Trove lit". */
  linkLabel: string;
  /** The bands shown before "N more on the map" (a pooled account's). */
  maxBands?: number;
  anatomy: string;
  /** The full map over the page: drawn while `?map` holds it open, with
   *  its close; `preload` fetches its code ahead of a likely press. */
  layer?: { render: (close: () => void) => ReactNode; preload: () => void };
  /** `"whole"`: the view drawn whole on a wide screen, sized to the
   *  strip's width (a map of the position alone, Aave's one market,
   *  ui-jobs 1027), a phone's thumbnail as before; `"crop"`: the family's
   *  map cut to the position's group. */
  fit?: "crop" | "whole";
  /** A link under the map's bottom right, outside the strip's link:
   *  the protocol's map with no address on it. */
  mapLink?: { href: string; text: string };
}) {
  const link = useRef<HTMLAnchorElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const { open, show, hide } = useRailMapLayer(link, pill);
  // The strip's width, which sets the wide crop's zoom (`railStripWideAt`).
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = link.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const still = railStripView(view);
  const { shown, more } = railStripBands(view, focus.groups, maxBands);
  const bright = shown.map((b) => b.key);
  const onBand = RAIL_STRIP_FRAME === "band";
  const wide = onBand ? railStripWideAt(view, shown, width) : railStripJunction(view, "wide");
  const phone = onBand ? railStripPhone(view, focus.station, shown) : railStripJunction(view, "phone");
  const whole = fit === "whole" ? railStripWhole(view.size, width) : null;
  const W = whole ? whole.h : RAIL_STRIP.wide.h;
  // A phone keeps the thumbnail: the whole map at its width is too small to read.
  const P = RAIL_STRIP.phone.h;
  const preload = layer?.preload;
  const { collapsed, set: setCollapsed, sectionAttrs } = useSectionCollapse(COLLAPSE_KEY);
  const bodyId = `position-map-body-${useId().replace(/:/g, "")}`;
  return (
    <>
      <SectionSidebar section="map">
        <section className={FRAME} {...sectionAttrs} suppressHydrationWarning data-position-map-section="">
          <SectionCollapseScript collapseKey={COLLAPSE_KEY} />
          <div className={PILL}>
            <button
              ref={pill}
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-expanded={!collapsed}
              aria-controls={bodyId}
              aria-label={collapsed ? `Show ${TITLE}` : `Hide ${TITLE}`}
              className={PILL_BUTTON}
              data-flows-toggle=""
            >
              <span data-flows-title="">{TITLE}</span>
              <DiscChevron
                isOpen={!collapsed}
                className="group-hover/pill:text-foreground group-focus-visible/pill:text-foreground"
              />
            </button>
          </div>
          <div id={bodyId} className={`${BODY} min-h-[56px]`} inert={collapsed} data-position-map-body="">
            <div className="min-h-0 overflow-hidden">
              <a
                ref={link}
                href={href}
                onClick={(e) => {
                  if (!layer || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  show();
                }}
                onPointerEnter={preload}
                onFocus={preload}
                onTouchStart={preload}
                aria-label={more > 0 ? `${linkLabel}; ${more} more on the map` : linkLabel}
                className="group relative block cursor-pointer overflow-hidden rounded-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rail-loop)]"
                data-position-map-strip=""
                data-anatomy={anatomy}
                data-prov-exempt="a still of the map with no figures; its counts stay on the full map"
              >
                <RailOneStill
                  view={still}
                  crops={
                    whole
                      ? {
                          phone: { ...phone, place: railStripPlace(view.size, phone, P), h: P },
                          wide: { ...whole.crop, place: railStripPlace(view.size, whole.crop, W), h: W },
                        }
                      : {
                          phone: { ...phone, place: railStripPlace(view.size, phone, P), h: P },
                          wide: { ...wide, place: railStripPlace(view.size, wide, W), h: W },
                        }
                  }
                  marked={marked}
                  lights={lights}
                  holder={holder}
                  label={label}
                  bright={bright}
                />
                {more > 0 && (
                  <span
                    className="pointer-events-none absolute bottom-2 right-3 rounded-full bg-[var(--surface-overlay)] px-2 py-0.5 text-xs text-rb-500 shadow-sm group-hover:text-foreground"
                    data-position-map-strip-more={more}
                  >
                    {more} more on the map
                  </span>
                )}
              </a>
              {mapLink && (
                <a
                  href={mapLink.href}
                  className="absolute bottom-2.5 right-3 z-10 rounded-full bg-[var(--surface-overlay)] px-3 py-1 text-sm font-semibold text-foreground shadow-sm hover:underline focus-visible:outline-2 focus-visible:outline-[var(--rail-loop)]"
                  data-position-map-protocol-link=""
                >
                  {mapLink.text} →
                </a>
              )}
            </div>
          </div>
        </section>
      </SectionSidebar>
      {open && layer?.render(hide)}
    </>
  );
}

/** The framed still's largest zoom, near the Aave market map's on a
 *  position page. */
const FRAMED_Z_MAX = 1.4;
/** A phone's width before the slot is measured. */
const FRAMED_PHONE_GUESS = 360;
/** The most the rows spread apart at the widest column, where the zoom
 *  below `FRAMED_Z_MAX` leaves the drawing short. */
const FRAMED_STRETCH_MAX = 1.6;
/** The most the rows spread apart to hold the widest column's height in a
 *  narrower one. */
const FRAMED_HOLD_MAX = 4;
/** The least height the drawing holds beside the panel, in px: a map whose
 *  frame is wide for its height spreads its rows to it (Miles, 17 Dec 2026,
 *  "the map on the position page could be taller"). */
const FRAMED_MIN_H = 320;
/** The map column's width at the widest page, in px (the position column
 *  less the row's gap, three parts of five): the height the drawing holds
 *  beside the panel is the one it has here. */
const FRAMED_FULL_W = 710;
/** The room on screen between the protocol's bar and the position's band,
 *  as between the bar and the card on the full page. */
const FRAMED_BAR_GAP = 8;

/** A position's band of the family's one map, framed for the first view's
 *  map row (ui-jobs 1028, 1033): `frame` (the family's box round the
 *  position) fills the slot's width up to `FRAMED_Z_MAX`, its left edge
 *  (the address's bar) on the slot's. With `stretch`, beside the panel
 *  (`FIRST_VIEW.mapSplit`) it holds the height it has at the widest
 *  column (`FRAMED_FULL_W`) and a narrower slot spreads its rows apart
 *  (`railOneStretch`; Miles, 15 Dec 2026); stacked, it scales whole. Its
 *  labels keep the size they have at the widest column at every width
 *  (`textZ`; Miles, 17 Dec 2026: "the map should not scale its text").
 *  The band is drawn in to `FRAMED_BAR_GAP` right of the protocol's bar
 *  (`railOneDrawIn`), its zone and the drawing's top and foot are the
 *  bars' (Miles, 15 Dec 2026), and a wider slot shows more of the map at
 *  the right. */
export function PositionMapFramedStill({
  view: framed,
  frame,
  band: bandKey,
  stretch = false,
  marked,
  lightsOf,
  holder,
  label,
  onHeight,
  pick,
}: {
  /** The family's one map cut to the position's band. */
  view: RailOneMapView;
  frame: { x: number; y: number; w: number; h: number };
  /** The position's band: its zone, lit, and `data-first-view-one-map`. */
  band: string;
  stretch?: boolean;
  marked: readonly string[];
  /** What a selection lights, over the view as drawn. */
  lightsOf: (view: RailOneMapView) => (sel: string, part: string) => boolean;
  holder?: { address: string; protocol: string; protocolName: string };
  label: string;
  /** The drawing's height beside the panel (`FIRST_VIEW.mapSplit`), null stacked. */
  onHeight?: (h: number | null) => void;
  pick?: { sel: string | null; choose: (sel: string | null) => void; inert?: readonly string[] };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [beside, setBeside] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    const mq = window.matchMedia(firstViewSplitQuery());
    const onMq = () => setBeside(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", onMq);
    };
  }, []);
  const zOf = (w: number) => Math.min(FRAMED_Z_MAX, Math.max(0, w - RAIL_STRIP.wide.pad) / frame.w);
  // The bars' height unstretched, which a stretch scales by `ky`.
  const barH = (framed.wall?.box ?? framed.hub.bar)?.h ?? frame.h;
  const zFull = zOf(FRAMED_FULL_W);
  const holdH = Math.max(
    FRAMED_MIN_H,
    barH * zFull * Math.min(FRAMED_STRETCH_MAX, FRAMED_Z_MAX / Math.max(zFull, 1e-6)),
  );
  const ky =
    stretch && beside && width != null
      ? Math.min(FRAMED_HOLD_MAX, Math.max(1, holdH / Math.max(barH * zOf(width), 1e-6)))
      : 1;
  const z = zOf(width ?? 760);
  const { view, bars } = useMemo(() => {
    const stretched = railOneStretch(framed, frame.y, ky);
    const band = stretched.bands.find((b) => b.key === bandKey);
    const bar = stretched.wall?.box ?? stretched.hub.bar;
    const px = stretched.wall?.px ?? stretched.hub.bar?.px;
    const bars = bar ? { y: bar.y, h: bar.h } : null;
    if (!band || !bar || z <= 0) return { view: stretched, bars };
    // A bar narrowed to `px` moves left by what the address's bar gives up
    // (the drawing's `Wall`): its right edge is its left less its width,
    // plus twice the narrowed width.
    const W = px ? Math.min(bar.w, px / z) : bar.w;
    const right = stretched.wall ? bar.x - bar.w + 2 * W : bar.x + W;
    const drawn = railOneDrawIn(stretched, band.box.x, band.box.x - right - FRAMED_BAR_GAP / z);
    return {
      view: {
        ...drawn,
        // The view is cut to the one band: every zone is its.
        zones: drawn.zones.map((zn) => ({ ...zn, box: { ...zn.box, y: bar.y, h: bar.h } })),
      },
      bars,
    };
  }, [framed, frame.y, ky, z, bandKey]);
  const lights = useMemo(() => lightsOf(view), [lightsOf, view]);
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
    <div ref={box} data-first-view-one-map={bandKey}>
      <RailOneStill
        view={view}
        crops={{ phone: fit(width ?? FRAMED_PHONE_GUESS), wide }}
        marked={marked}
        lights={lights}
        holder={holder}
        label={label}
        bright={[bandKey]}
        textZ={zFull}
        {...(pick ? { pick } : {})}
      />
    </div>
  );
}
