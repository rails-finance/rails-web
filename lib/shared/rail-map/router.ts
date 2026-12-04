// A family's router on the rail map (ui-jobs 955; Polaris's Swap router):
// parked in its corner of a view (RailView.router.parked), or, on the map of
// one transaction that went through it, on the path. Diverted, a trunk runs
// from the loop to its capsule and one leg runs from the capsule to each
// route it reached, where that route meets its station.
//
// The placement rule: the capsule's middle sits at the height halfway
// between the legs' ends (a row above, where they share one height, so a
// leg bends clear of the route's line), held inside the loop's middle
// 85% and the view, and moved in steps of 6 (up first for one station's
// row above, else down and up in turn) until its trunk's junction
// clears every junction and interchange on the loop's right side and the
// capsule clears every station. Its left end sits a trunk's length right of
// the loop at that height. A leg to a station right of the capsule leaves
// its right end, turns at a separate vertical (the farthest end turning
// first) and runs level into the station; a leg to a station above or below
// the capsule leaves its top or bottom, the farthest end leftmost. Pure; it
// imports the layout geometry and types.

import { railPillWidth, railStubsOf, railTextWidth } from "./layout";
import type { Pt, RailRouterLeg, RailView } from "./types";

/** The capsule's height, and its words' size. */
export const RAIL_ROUTER_H = 28;
const TEXT_SIZE = 12;
/** The two-arrow icon's size and the room around the words. */
export const RAIL_ROUTER_ICON = 14;
const PAD = 12;
/** The trunk from the loop to the capsule, with its marker (ui-jobs 960). */
const TRUNK = 72;
/** A leg's verticals sit this far apart; the first this far from the capsule. */
const LEG_STEP = 14;
const LEG_OUT = 24;
/** A station right of the capsule by less than this takes its leg from the
 *  capsule's top or bottom. */
const SIDE_MIN = 60;
const STEP = 6;

/** The capsule's width for its name and count. */
export const railRouterWidth = (name: string, count: number | null = null): number =>
  PAD + RAIL_ROUTER_ICON + 8 + railTextWidth(name, TEXT_SIZE) + railRouterPillRoom(count) + PAD;

/** The room the parked capsule gives its count's pill after its name
 *  (ui-jobs 961), none where the address never used it. */
const railRouterPillRoom = (count: number | null): number =>
  count ? RAIL_ROUTER_PILL_GAP + railPillWidth(count.toLocaleString("en-US")) : 0;

/** The gap between the capsule's name and its count's pill. */
const RAIL_ROUTER_PILL_GAP = 6;

export interface RailRouterPlaced {
  /** The capsule's middle and width. */
  at: Pt;
  w: number;
  trunk: { points: Pt[]; junction: Pt; pill: Pt };
  legs: {
    route: string;
    points: Pt[];
    label: { text: string; at: Pt; anchor: "start" | "end" } | null;
    /** Its marker (ui-jobs 960): the middle of its last stretch, and that
     *  stretch's way toward the station. */
    mark: { at: Pt; dir: Pt };
  }[];
}

type Box = { x0: number; x1: number; y0: number; y1: number };
const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The loop's right edge at height y, or null above or below it. */
function loopRight(view: Pick<RailView, "loop">, y: number): number | null {
  const [cx, cy] = view.loop.c;
  const d = view.loop.r ** 2 - (y - cy) ** 2;
  return d < 0 ? null : Math.round((cx + Math.sqrt(d)) * 10) / 10;
}

/** The heights on the loop's right side a trunk's junction keeps clear of:
 *  each junction there and each bundle's interchange, with room. */
function loopBusy(view: Pick<RailView, "loop" | "tracks" | "bundles" | "stub" | "stubs">): [number, number][] {
  const cx = view.loop.c[0];
  const out: [number, number][] = [];
  for (const t of view.tracks) if (t.junction && t.junction[0] > cx) out.push([t.junction[1] - 16, t.junction[1] + 16]);
  for (const s of railStubsOf(view)) if (s.junction) out.push([s.junction[1] - 16, s.junction[1] + 16]);
  for (const b of view.bundles)
    out.push([b.interchange.at[1] - b.interchange.h / 2 - 12, b.interchange.at[1] + b.interchange.h / 2 + 12]);
  return out;
}

const stationBox = (s: RailView["stations"][number]): Box => {
  const [hw, hh] = s.shape === "pill" ? [(s.w ?? 100) / 2 + 4, 18] : [12, 12];
  return { x0: s.at[0] - hw, x1: s.at[0] + hw, y0: s.at[1] - hh, y1: s.at[1] + hh };
};

/** The router diverted onto one transaction's path in `view`: its capsule,
 *  trunk and a leg to each route in `legs` the view draws. Null where the
 *  view has no router or none of the legs' routes. */
export function railRouterPlace(view: RailView, legs: readonly RailRouterLeg[], name: string): RailRouterPlaced | null {
  const spot = view.router;
  if (!spot) return null;
  const ends = legs.flatMap((l) => {
    const e = spot.entries[l.route];
    return e ? [{ leg: l, ...e }] : [];
  });
  if (ends.length === 0) return null;
  const w = railRouterWidth(name);
  const h = RAIL_ROUTER_H;
  const ys = ends.map((e) => e.at[1]);
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  const want = hi - lo < 1 ? lo - 46 : (lo + hi) / 2;
  const [, cy] = view.loop.c;
  const span = view.loop.r * 0.85;
  const top = Math.max(cy - span, h, 24);
  const bottom = Math.min(cy + span, view.size.h - h, view.size.h - 24);
  const clamp = (y: number) => Math.round(Math.min(bottom, Math.max(top, y)));
  const busy = loopBusy(view);
  const boxes = view.stations.map(stationBox);
  const fits = (y: number): number | null => {
    const jx = loopRight(view, y);
    if (jx == null) return null;
    if (busy.some(([a, b]) => y >= a && y <= b)) return null;
    const x0 = jx + TRUNK;
    const box = { x0: x0 - 6, x1: x0 + w + 6, y0: y - h / 2 - 6, y1: y + h / 2 + 6 };
    if (box.x1 > view.size.w || boxes.some((b) => hit(box, b))) return null;
    return jx;
  };
  const y0 = clamp(want);
  let ry = y0;
  let jx = fits(y0);
  // A row above its one station looks up first, then down; else it
  // looks down and up in turn.
  const tries =
    hi - lo < 1
      ? [
          ...Array.from({ length: 60 }, (_, k) => y0 - (k + 1) * STEP),
          ...Array.from({ length: 60 }, (_, k) => y0 + (k + 1) * STEP),
        ]
      : Array.from({ length: 120 }, (_, k) => y0 + (k % 2 === 0 ? 1 : -1) * (Math.floor(k / 2) + 1) * STEP);
  for (const y of tries) {
    if (jx != null) break;
    if (y < top || y > bottom) continue;
    const got = fits(y);
    if (got != null) {
      ry = y;
      jx = got;
    }
  }
  jx ??= loopRight(view, ry) ?? view.loop.c[0] + view.loop.r;
  const capL = jx + TRUNK;
  const capR = capL + w;
  const out: RailRouterPlaced = {
    at: [capL + w / 2, ry],
    w,
    trunk: {
      points: [
        [jx, ry],
        [capL, ry],
      ],
      junction: [jx, ry],
      pill: [jx + TRUNK / 2, ry],
    },
    legs: [],
  };

  // The words a leg's label keeps clear of: the capsule and its marker, each
  // station and its name, the names left under the sheet (every route's but
  // the legs'), captions, flows' labels and the labels placed before it.
  const via = new Set(ends.map((e) => e.leg.route));
  const textBox = (text: string, [x, y]: Pt, anchor: "start" | "middle" | "end" = "start", size = TEXT_SIZE): Box => {
    const tw = railTextWidth(text, size);
    const x0 = anchor === "end" ? x - tw : anchor === "middle" ? x - tw / 2 : x;
    return { x0: x0 - 3, x1: x0 + tw + 3, y0: y - size * 0.8 - 2, y1: y + size * 0.25 + 2 };
  };
  const taken: Box[] = [
    { x0: capL, x1: capR, y0: ry - h / 2, y1: ry + h / 2 },
    // The trunk's marker and its count above it.
    { x0: jx + TRUNK / 2 - 12, x1: jx + TRUNK / 2 + 12, y0: ry - 26, y1: ry + 10 },
    ...boxes,
    ...view.stations.flatMap((s) => (s.labelAt ? [textBox(s.label, s.labelAt, s.anchor ?? "start", 13)] : [])),
    ...view.tracks.flatMap((t) => [
      ...(t.name && !via.has(t.route)
        ? [textBox(t.name.text, t.name.at, t.name.anchor ?? "start", t.name.anchor === "end" ? 12 : 13)]
        : []),
      ...(t.caption ? [textBox(t.caption.text, t.caption.at)] : []),
    ]),
    ...view.lanes.map((l) => textBox(l.label, l.labelAt, l.anchor ?? "start")),
  ];
  /** The first spot, from `want`, where the label clears what is taken:
   *  above its line, then below it, moving away from the station in steps. */
  const settle = (lab: NonNullable<RailRouterPlaced["legs"][number]["label"]>, ty: number) => {
    const away = lab.anchor === "end" ? -1 : 1;
    for (let k = 0; k < 60; k++)
      for (const y of [lab.at[1], ty + 18]) {
        const at: Pt = [lab.at[0] + away * k * STEP, y];
        const b = textBox(lab.text, at, lab.anchor);
        if (b.x0 < 0 || b.x1 > view.size.w) continue;
        if (taken.some((o) => hit(b, o))) continue;
        taken.push(b);
        return { ...lab, at };
      }
    taken.push(textBox(lab.text, lab.at, lab.anchor));
    return lab;
  };

  // Which side each leg leaves from.
  const side = ends.filter((e) => e.at[0] >= capR + (e.from === "left" ? SIDE_MIN : 30));
  const vertical = ends.filter((e) => !side.includes(e));
  const label = (text: string, from: number, to: number, y: number) => {
    if (!text) return null;
    const tw = railTextWidth(text, TEXT_SIZE);
    return to - from >= tw + 24
      ? { text, at: [from + 12, y - 14] as Pt, anchor: "start" as const }
      : { text, at: [to - 10, y - 14] as Pt, anchor: "end" as const };
  };
  // Right of the capsule: one vertical each, the farthest end first.
  const ups = side.filter((e) => e.from === "left" && e.at[1] < ry - 1).sort((a, b) => a.at[1] - b.at[1]);
  const downs = side.filter((e) => e.from === "left" && e.at[1] > ry + 1).sort((a, b) => b.at[1] - a.at[1]);
  const xvOf = new Map<(typeof ends)[number], number>();
  for (const group of [ups, downs]) group.forEach((e, i) => xvOf.set(e, capR + LEG_OUT + i * LEG_STEP));
  // Above or below the capsule: leaving its top or bottom, the farthest end leftmost.
  for (const dir of [-1, 1] as const) {
    const group = vertical
      .filter((e) => (dir < 0 ? e.at[1] < ry : e.at[1] >= ry))
      .sort((a, b) => dir * (b.at[1] - a.at[1]));
    const base = Math.min(capR - 14, ...group.map((e) => e.at[0] - 24));
    group.forEach((e, i) => xvOf.set(e, Math.max(capL + 14, base - (group.length - 1 - i) * LEG_STEP)));
  }
  // Each leg's points first, so every marker is taken before a label settles.
  const placed = ends.map((e) => {
    const [tx, ty] = e.at;
    const text = e.leg.label ?? e.leg.words;
    let points: Pt[];
    let lab: RailRouterPlaced["legs"][number]["label"];
    if (side.includes(e) && e.from === "below") {
      points = [
        [capR, ry],
        [tx, ry],
        [tx, ty],
      ];
      lab = text ? { text, at: [tx - 10, ty + 34], anchor: "end" } : null;
    } else if (side.includes(e)) {
      const xv = xvOf.get(e);
      points = xv == null ? [[capR, ry], e.at] : [[capR, ry], [xv, ry], [xv, ty], e.at];
      lab = label(text, xv ?? capR, tx, ty);
    } else {
      const xv = xvOf.get(e)!;
      const edge = ty < ry ? ry - h / 2 : ry + h / 2;
      points = e.from === "below" ? [[xv, edge], [xv, ty + 30], [tx, ty + 30], e.at] : [[xv, edge], [xv, ty], e.at];
      lab = label(text, xv, tx, ty);
    }
    const [a, b] = [points[points.length - 2], points[points.length - 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Its middle past the bend the stretch starts on.
    const dir: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const bend = points.length > 2 ? Math.min(14, len / 2) : 0;
    const mark = {
      at: [
        Math.round(((a[0] + dir[0] * bend + b[0]) / 2) * 10) / 10,
        Math.round(((a[1] + dir[1] * bend + b[1]) / 2) * 10) / 10,
      ] as Pt,
      dir,
    };
    taken.push({ x0: mark.at[0] - 10, x1: mark.at[0] + 10, y0: mark.at[1] - 9, y1: mark.at[1] + 10 });
    return { e, points, lab, mark, ty };
  });
  for (const { e, points, lab, mark, ty } of placed)
    out.legs.push({ route: e.leg.route, points, label: lab && settle(lab, ty), mark });
  return out;
}
