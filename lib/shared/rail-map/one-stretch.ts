// A one map's view spread taller (ui-jobs 1028, Miles 14 Dec 2026): every
// place on it moved away from the row `y0` by `ky`, so a position page's
// map keeps its height while a narrower slot zooms it out. Only places
// move; the drawing keeps its glyphs, text and line widths, and a slanted
// stretch's chevrons turn to follow it. `ky` of 1 returns the view as it is.

import type { RailOneChevron, RailOneMapView } from "./one-map";
import type { Pt } from "./types";

export function railOneStretch(view: RailOneMapView, y0: number, ky: number): RailOneMapView {
  if (ky === 1) return view;
  const y = (v: number) => y0 + (v - y0) * ky;
  const p = (q: Pt): Pt => [q[0], y(q[1])];
  const o = <T extends Pt | undefined>(q: T): T => (q ? p(q) : q) as T;
  const box = <B extends { y: number; h: number }>(b: B): B => ({ ...b, y: y(b.y), h: b.h * ky });
  const chev = (c: RailOneChevron): RailOneChevron => {
    const a = (c.angle * Math.PI) / 180;
    const turned = Math.round((Math.atan2(Math.sin(a) * ky, Math.cos(a)) * 180) / Math.PI);
    return { ...c, at: p(c.at), angle: ((turned % 360) + 360) % 360 };
  };
  const at = <X extends { at: Pt }>(x: X): X => ({ ...x, at: p(x.at) });
  const { hub, wall } = view;
  return {
    ...view,
    size: { w: view.size.w, h: y(view.size.h) },
    zones: view.zones.map((z) => ({
      ...z,
      box: box(z.box),
      ...(z.title ? { title: at(z.title) } : {}),
      ...(z.note ? { note: at(z.note) } : {}),
    })),
    bands: view.bands.map((b) => ({ ...b, box: box(b.box), head: p(b.head) })),
    hub: {
      ...hub,
      at: p(hub.at),
      circles: hub.circles.map(at),
      stem: p(hub.stem),
      annex: o(hub.annex),
      label: p(hub.label),
      ...(hub.bar ? { bar: box(hub.bar) } : {}),
    },
    ...(wall ? { wall: { ...wall, box: box(wall.box), segments: wall.segments?.map(box) } } : {}),
    stations: view.stations.map((s) => ({
      ...s,
      at: p(s.at),
      stops: s.stops?.map(p),
      labelAt: o(s.labelAt),
      noteAt: o(s.noteAt),
      ...(s.name ? { name: at(s.name) } : {}),
    })),
    tracks: view.tracks.map((t) => ({
      ...t,
      points: t.points.map(p),
      pill: o(t.pill),
      junction: o(t.junction),
      ...(t.name ? { name: at(t.name) } : {}),
      ...(t.caption ? { caption: at(t.caption) } : {}),
      strandNames: t.strandNames?.map((n) => ({ ...n, at: o(n.at) })),
      chevrons: t.chevrons?.map(chev),
    })),
    lanes: view.lanes.map((l) => ({
      ...l,
      points: l.points.map(p),
      labelAt: p(l.labelAt),
      bridges: l.bridges?.map(p),
      hitAt: o(l.hitAt),
      chevrons: l.chevrons?.map(chev),
    })),
    parties: view.parties.map(at),
    rates: view.rates.map(at),
    counts: view.counts.map(at),
    icons: view.icons?.map(at),
    texts: view.texts.map(at),
    triggers: view.triggers?.map(at),
  };
}

/** A one map's view with everything from `x0` rightward moved left by `dx`
 *  (ui-jobs 1028, Miles 14 Dec 2026): the Trove page's segment draws its
 *  branch close to the protocol's bar. Places left of `x0` keep theirs, so
 *  a line from a bar shortens, and a box from `x0` keeps its right edge.
 *  `dx` of 0 or less returns the view as it is. */
export function railOneDrawIn(view: RailOneMapView, x0: number, dx: number): RailOneMapView {
  if (dx <= 0) return view;
  const x = (v: number) => (v >= x0 ? v - dx : v);
  const p = (q: Pt): Pt => [x(q[0]), q[1]];
  const o = <T extends Pt | undefined>(q: T): T => (q ? p(q) : q) as T;
  // A box keeps its right edge, widening to meet the places drawn in.
  const box = <B extends { x: number; w: number }>(b: B): B => (b.x >= x0 ? { ...b, x: b.x - dx, w: b.w + dx } : b);
  const at = <X extends { at: Pt }>(v: X): X => ({ ...v, at: p(v.at) });
  return {
    ...view,
    zones: view.zones.map((z) => ({
      ...z,
      box: box(z.box),
      ...(z.title ? { title: at(z.title) } : {}),
      ...(z.note ? { note: at(z.note) } : {}),
    })),
    bands: view.bands.map((b) => ({ ...b, box: box(b.box), head: p(b.head) })),
    stations: view.stations.map((s) => ({
      ...s,
      at: p(s.at),
      stops: s.stops?.map(p),
      labelAt: o(s.labelAt),
      noteAt: o(s.noteAt),
      ...(s.name ? { name: at(s.name) } : {}),
    })),
    tracks: view.tracks.map((t) => ({
      ...t,
      points: t.points.map(p),
      pill: o(t.pill),
      junction: o(t.junction),
      ...(t.name ? { name: at(t.name) } : {}),
      ...(t.caption ? { caption: at(t.caption) } : {}),
      strandNames: t.strandNames?.map((n) => ({ ...n, at: o(n.at) })),
      chevrons: t.chevrons?.map(at),
    })),
    lanes: view.lanes.map((l) => ({
      ...l,
      points: l.points.map(p),
      labelAt: p(l.labelAt),
      bridges: l.bridges?.map(p),
      hitAt: o(l.hitAt),
      chevrons: l.chevrons?.map(at),
    })),
    parties: view.parties.map(at),
    rates: view.rates.map(at),
    counts: view.counts.map(at),
    icons: view.icons?.map(at),
    texts: view.texts.map(at),
    triggers: view.triggers?.map(at),
  };
}
