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

import { Suspense, use, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-drawing";
import { useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { RAIL_LAYER_ON } from "@/lib/shared/rail-map/layer";
import { SectionSidebar } from "@/components/shared/section-sidebar";
import { SectionCollapseScript, useSectionCollapse } from "@/components/shared/section-collapse";
import { DiscChevron } from "@/components/shared/expand-chevron";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";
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
  // A strip whose press opens the layer, while the layer is off
  // (`RAIL_LAYER_ON`): a picture with no press and no Tab stop.
  const pictured = layer != null && !RAIL_LAYER_ON;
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
                {...(pictured ? { role: "img" } : { href })}
                onClick={(e) => {
                  if (!layer || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  show();
                }}
                {...(pictured ? {} : { onPointerEnter: preload, onFocus: preload, onTouchStart: preload })}
                aria-label={more > 0 ? `${linkLabel}; ${more} more on the map` : linkLabel}
                className={`group relative block overflow-hidden rounded-2xl ${pictured ? "" : "cursor-pointer "}focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rail-loop)]`}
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
