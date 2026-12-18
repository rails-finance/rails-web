// A position's station drawn as a wheel (Miles, 14 and 15 Dec 2026): the
// focal point of a family's segment on the position page, the Trove's
// interchange on Liquity's and the market's Position on Aave V3's. The
// station draws as one hoop round its stops (`RailOneStation.wheel`), and
// every line ending on a stop is re-aimed at the hoop's centre, so the
// lines meet it as spokes. Pure, and imports nothing through `@/`.

import type { RailOneMapView } from "./one-map";
import type { Pt } from "./types";

/** The station `select` as a wheel, its lines its spokes. Each line's last
 *  stretch keeps its angle and now starts at the centre; the stretch after
 *  it meets it where the two cross. An upright stretch moves across whole,
 *  its name and chevrons with it. */
export function railOneWheel(view: RailOneMapView, select: string): RailOneMapView {
  const wheel = view.stations.find((s) => s.select === select);
  const stops = wheel?.stops;
  if (!wheel || !stops) return view;
  // The middle of the stops: on one row for the Trove, one column for Aave.
  const c: Pt = [(stops[0][0] + stops[stops.length - 1][0]) / 2, (stops[0][1] + stops[stops.length - 1][1]) / 2];
  const onStop = (p: Pt) => stops.some((q) => q[0] === p[0] && q[1] === p[1]);
  // The line from its wheel end, re-aimed; the shift of an upright stretch.
  const aim = (q: Pt[]): { q: Pt[]; dx: number; x?: number } => {
    const [s0, a, b] = q;
    const dx = c[0] - s0[0];
    const dy = c[1] - s0[1];
    const out = [c, ...q.slice(1)];
    if (!a) return { q: out, dx: 0 };
    // Level: it ends at the centre where the centre is on its row; off the
    // row, a 45° spoke runs from the centre down or up to it, under the
    // tyre, and the line keeps its row.
    if (a[1] === s0[1]) {
      const run = Math.abs(dy);
      if (dy === 0 || run >= Math.abs(a[0] - c[0])) return { q: out, dx: 0 };
      return { q: [c, [c[0] + Math.sign(a[0] - c[0]) * run, s0[1]], ...q.slice(1)], dx: 0 };
    }
    // Upright: it moves across to the centre's column.
    if (a[0] === s0[0]) {
      out[1] = [a[0] + dx, a[1]];
      return { q: out, dx, x: a[0] };
    }
    // 45°: from the centre at the same angle, lengthened down an upright
    // stretch after it, or along a level one.
    if (b && b[0] === a[0]) out[1] = [a[0], c[1] + Math.sign(a[1] - c[1]) * Math.abs(a[0] - c[0])];
    else if (b && b[1] === a[1]) out[1] = [c[0] + Math.sign(a[0] - s0[0]) * Math.abs(a[1] - c[1]), a[1]];
    else out[1] = [a[0] + dx, a[1] + dy];
    return { q: out, dx: 0 };
  };
  const spoke = <L extends { points: Pt[]; labelAt?: Pt; chevrons?: { at: Pt }[] }>(l: L): L => {
    const end = onStop(l.points[0]) ? 0 : onStop(l.points[l.points.length - 1]) ? l.points.length - 1 : -1;
    if (end < 0) return l;
    const fwd = end === 0;
    const { q, dx, x } = aim(fwd ? [...l.points] : [...l.points].reverse());
    const moved = (p: Pt): Pt => (x != null && p[0] === x ? [p[0] + dx, p[1]] : p);
    return {
      ...l,
      points: fwd ? q : q.reverse(),
      // An upright stretch's name and chevrons move with it.
      ...(l.labelAt && x != null && dx ? { labelAt: [l.labelAt[0] + dx, l.labelAt[1]] as Pt } : {}),
      ...(l.chevrons ? { chevrons: l.chevrons.map((ch) => ({ ...ch, at: moved(ch.at) })) } : {}),
    };
  };
  return {
    ...view,
    stations: view.stations.map((s) => (s.select === select ? { ...s, wheel: true as const } : s)),
    tracks: view.tracks.map(spoke),
    lanes: view.lanes.map(spoke),
  };
}
