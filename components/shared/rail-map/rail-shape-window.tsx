"use client";

// A position's window on a shape's map (rails-ops standards/rail-map-shapes.md
// section 3, the cut-outs): the whole map drawn at the open zoom from its
// corner, and an HTML box cutting the window out of it. The SVG takes no
// translation, which drew the lines apart from their words in one browser.
// `RailShapePostcard` is the cut; `RailShapeWindowStill` is the position
// page's map in it, its window's lines pressed to choose one, scaled down
// whole where the slot is narrower than the window.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-drawing";
import { railOneLit, type RailOneMapView } from "@/lib/shared/rail-map/one-map";
import { RAIL_MAP_GRAMMAR } from "@/lib/shared/rail-map-grammar";
import type { RailShapeLayout } from "@/lib/shared/rail-map/shapes/frame";
import type { RailShapeWindow } from "@/lib/shared/rail-map/shapes/types";

/** The whole map at zoom `z`, from its corner: a still's crop. */
export const railShapeWhole = (size: { w: number; h: number }, z: number) => ({
  z,
  place: { w: Math.ceil(size.w * z), x: 0, y: 0 },
  h: Math.ceil(size.h * z),
});

/** The window `win` (else the layout's first) cut out of the map drawn at
 *  the open zoom by `children(z)`. Null for a layout with no window. */
export function RailShapePostcard({
  layout,
  win,
  children,
}: {
  layout: RailShapeLayout;
  win?: RailShapeWindow;
  children: (z: number) => ReactNode;
}) {
  const b = (win ?? layout.windows[0])?.box;
  if (!b) return null;
  const z = RAIL_MAP_GRAMMAR.zoom.open;
  const size = layout.view.size;
  return (
    <div className="relative overflow-hidden" style={{ width: Math.round(b.w * z), height: Math.round(b.h * z) }}>
      <div
        className="absolute"
        style={{ left: -b.x * z, top: -b.y * z, width: Math.ceil(size.w * z), height: Math.ceil(size.h * z) }}
      >
        {children(z)}
      </div>
    </div>
  );
}

/** The position page's map: window `id` of `layout`, its lines pressed to
 *  choose one (`pick`), `marked` lit while none is. A part outside the
 *  window takes no press. A slot narrower than the window shows it whole,
 *  scaled down. */
export function RailShapeWindowStill({
  layout,
  id,
  marked,
  holder,
  label,
  pick,
  onHeight,
}: {
  layout: RailShapeLayout;
  id: string;
  marked: readonly string[];
  holder?: { address: string; protocol: string; protocolName: string };
  label: string;
  pick?: { sel: string | null; choose: (sel: string | null) => void };
  /** The drawing's height on screen, as the slot shows it. */
  onHeight?: (h: number | null) => void;
}) {
  const win = layout.windows.find((w) => w.id === id);
  const view = layout.view;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const z = RAIL_MAP_GRAMMAR.zoom.open;
  const w = win ? Math.round(win.box.w * z) : 0;
  const h = win ? Math.round(win.box.h * z) : 0;
  const k = width != null && width < w ? width / w : 1;
  useEffect(() => onHeight?.(win ? Math.round(h * k) : null), [onHeight, win, h, k]);
  // The window's station lights nothing more: chosen, it stands for the
  // whole list.
  const lights = useMemo(() => lightsIn(view, win), [view, win]);
  // Only the window's parts press.
  const inert = useMemo(() => {
    if (!win) return [];
    const own = new Set([...win.lines, ...win.stations, "holder"]);
    return [...new Set([...view.lanes, ...view.tracks].map((l) => l.select))].filter((s) => !own.has(s));
  }, [view, win]);
  if (!win) return null;
  const crop = railShapeWhole(view.size, z);
  return (
    <div ref={box} className="w-full" data-shape-window={id} data-anatomy="O13.23">
      <div style={{ width: Math.round(w * k), height: Math.round(h * k) }}>
        <div style={k < 1 ? { transform: `scale(${k})`, transformOrigin: "0 0" } : undefined}>
          <RailShapePostcard layout={layout} win={win}>
            {() => (
              <RailOneStill
                view={view}
                crops={{ phone: crop, wide: crop }}
                marked={marked}
                lights={lights}
                holder={holder}
                label={label}
                bright={[win.band]}
                {...(pick ? { pick: { ...pick, inert } } : {})}
              />
            )}
          </RailShapePostcard>
        </div>
      </div>
    </div>
  );
}

/** What a selection lights besides itself (`railOneLit`), each set read
 *  once; a split route's rail its route's stretches either side, which
 *  both rails share; the window's own station nothing more. */
function lightsIn(view: RailOneMapView, win: RailShapeWindow | undefined): (sel: string, part: string) => boolean {
  const sets = new Map<string, Set<string>>();
  const own = new Set(win?.stations ?? []);
  const of = new Map(view.tracks.flatMap((t) => (t.of ? [[t.select, t.of] as const] : [])));
  return (sel, part) => {
    if (own.has(sel)) return false;
    if (of.get(sel) === part) return true;
    if (!sets.has(sel)) sets.set(sel, railOneLit(view, sel));
    return sets.get(sel)!.has(part);
  };
}
