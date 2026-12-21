// The names in a station's column (rails-ops standards/rail-map-shapes.md
// section 3; Miles, 19 Dec 2026): names on the same side of a station share
// one centre line, so the names west of the wheel stand centred on one
// upright axis and the names east of it on another; a name leaves its
// column only where its stretch is too short to hold it there, and then
// sits centred on what its stretch allows. Each name keeps its row over its
// line; where centring would bring it onto another label or mark, it moves
// along its line by the least that clears, checked as the drawing draws
// them at every zoom the line words show at. Pure, and imports nothing
// through `@/`.

import type { Pt } from "../types";
import type {
  RailOneBand,
  RailOneIcon,
  RailOneLane,
  RailOneParty,
  RailOneStation,
  RailOneText,
  RailOneTrack,
} from "../one-map";
import { RAIL_MAP_GRAMMAR as G } from "../../rail-map-grammar";

type Anchor = "start" | "middle" | "end";

/** A line's name in a station's column. */
export interface RailShapeColumnName {
  /** The station (or wheel) and side it stands beside, as one key. */
  column: string;
  text: string;
  bold: boolean;
  /** The part it names: a mark of that part is its own line. */
  select: string;
  /** Where on its stretch it may start and must end. */
  lo: number;
  hi: number;
  /** The label it moves: a text, or a lane's name; it starts at its `at`. */
  of: RailOneText | RailOneLane;
  /** Icons on its line just past it, which move with it. */
  icons?: RailOneIcon[];
}

/** A name's place: its start (where it stood) or its centre. */
type Place = { anchor: "start" | "middle"; x: number };

const atOf = (o: RailOneText | RailOneLane): Pt => ("labelAt" in o ? o.labelAt : o.at);

/** The marks and labels a column's names must clear. */
export interface RailShapeColumnScene {
  stations: RailOneStation[];
  /** The stations drawn as a wheel: their centre and hole's radius. */
  wheels: { select: string; c: Pt; half: number }[];
  tracks: RailOneTrack[];
  lanes: RailOneLane[];
  texts: RailOneText[];
  icons: RailOneIcon[];
  parties: RailOneParty[];
  bands: RailOneBand[];
}

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const S = G.station;
/** The zooms the line words show at, from the near zoom to the cap. */
const ZOOMS = (() => {
  const zs = [G.zoom.near + 0.001, G.zoom.open, G.zoom.max];
  for (let z = Math.ceil(G.zoom.near * 10) / 10; z < G.zoom.max; z += 0.1) zs.push(Math.round(z * 100) / 100);
  return [...new Set(zs)].filter((z) => z > G.zoom.near).sort((a, b) => a - b);
})();
const size = (t: { base: number; floor: number; cap: number }, z: number) =>
  Math.min(t.cap, Math.max(t.floor, t.base * z)) / z;

/** A polyline through its rounded corners (the drawing's `railPathD`). */
function rounded(points: readonly Pt[], r: number): Pt[] {
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [p, c, n] = [points[i - 1], points[i], points[i + 1]];
    const lin = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const lout = Math.hypot(n[0] - c[0], n[1] - c[1]);
    if (!lin || !lout) continue;
    const k = Math.min(r, lin / 2, lout / 2);
    const a: Pt = [c[0] - ((c[0] - p[0]) / lin) * k, c[1] - ((c[1] - p[1]) / lin) * k];
    const b: Pt = [c[0] + ((n[0] - c[0]) / lout) * k, c[1] + ((n[1] - c[1]) / lout) * k];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      out.push([
        (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t ** 2 * b[0],
        (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t ** 2 * b[1],
      ]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** A polyline moved `off` to the right of its way (y down), mitred. */
function offsetLine(points: readonly Pt[], off: number): Pt[] {
  if (!off) return [...points];
  const nrm = (a: Pt, b: Pt): Pt => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return points.map((p, i) => {
    const n0 = i > 0 ? nrm(points[i - 1], p) : null;
    const n1 = i < points.length - 1 ? nrm(p, points[i + 1]) : null;
    const a = (n0 ?? n1)!;
    const b = (n1 ?? n0)!;
    const m = [a[0] + b[0], a[1] + b[1]];
    const d = m[0] * a[0] + m[1] * a[1] || 1;
    return [p[0] + (m[0] / d) * off, p[1] + (m[1] / d) * off] as Pt;
  });
}

const toBox = (b: Box, [x, y]: Pt) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
const boxGap = (a: Box, b: Box) =>
  Math.hypot(Math.max(a.x0 - b.x1, 0, b.x0 - a.x1), Math.max(a.y0 - b.y1, 0, b.y0 - a.y1));

/** The distance from a stretch to a box (0 where it crosses it). */
function segToBox(b: Box, p: Pt, q: Pt): number {
  const inside = (pt: Pt) => pt[0] >= b.x0 && pt[0] <= b.x1 && pt[1] >= b.y0 && pt[1] <= b.y1;
  if (inside(p) || inside(q)) return 0;
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  let [t0, t1] = [0, 1];
  const ok = [
    [-dx, p[0] - b.x0],
    [dx, b.x1 - p[0]],
    [-dy, p[1] - b.y0],
    [dy, b.y1 - p[1]],
  ].every(([u, v]) => {
    if (u === 0) return v >= 0;
    const r = v / u;
    if (u < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    return t0 <= t1;
  });
  if (ok) return 0;
  const toSeg = (c: Pt) => {
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / l2));
    return Math.hypot(c[0] - p[0] - t * dx, c[1] - p[1] - t * dy);
  };
  return Math.min(
    toBox(b, p),
    toBox(b, q),
    ...(
      [
        [b.x0, b.y0],
        [b.x1, b.y0],
        [b.x0, b.y1],
        [b.x1, b.y1],
      ] as Pt[]
    ).map(toSeg),
  );
}

/** An icon's box at a zoom's mark scale. */
function iconBox(i: RailOneIcon, km: number): Box {
  const [w, h] = i.small ? (i.art ? [12, 12] : [8, 8]) : i.more != null ? [26, 18] : [18, 18];
  return {
    x0: i.at[0] - (w * km) / 2,
    x1: i.at[0] + (w * km) / 2,
    y0: i.at[1] - (h * km) / 2,
    y1: i.at[1] + (h * km) / 2,
  };
}

/** Each name of `names` centred on its column's axis, moved along its line
 *  where centring would clash or overrun its stretch; in place. `em` a
 *  label's width in ems. */
export function railShapeCentreColumns(
  names: RailShapeColumnName[],
  scene: RailShapeColumnScene,
  em: (text: string, bold?: boolean) => number,
): void {
  if (!names.length) return;
  const caption = (z: number) => size(G.type.caption, z);
  const z0 = ZOOMS[0];
  /** The widest a name is drawn, and the window's estimate of it. */
  const width = (n: RailShapeColumnName) => Math.max(em(n.text, n.bold) * caption(z0), n.text.length * G.window.letter);
  const x0 = new Map(names.map((n) => [n, atOf(n.of)[0]]));
  /** How far its icons reach past its end where it stood. */
  const tail = (n: RailShapeColumnName) =>
    Math.max(
      0,
      ...(n.icons ?? []).map((i) => i.at[0] + G.crossing.icon / 2 - (x0.get(n)! + em(n.text, n.bold) * caption(z0))),
    );
  /** The centres its stretch allows. */
  const range = (n: RailShapeColumnName): [number, number] => {
    const w = width(n);
    return [n.lo + w / 2, n.hi - tail(n) - w / 2];
  };

  // Each column's axis: the middle of the span its names' stretches share.
  const axes = new Map<string, number>();
  for (const col of new Set(names.map((n) => n.column))) {
    const own = names.filter((n) => n.column === col);
    axes.set(col, (Math.max(...own.map((n) => n.lo)) + Math.min(...own.map((n) => n.hi - tail(n)))) / 2);
  }

  const place = new Map<RailShapeColumnName, Place>(names.map((n) => [n, { anchor: "start", x: x0.get(n)! }]));
  const mine = new Set<unknown>(names.map((n) => n.of));
  const boxAt = (n: RailShapeColumnName, p: Place, z: number): Box => {
    const f = caption(z);
    const w = em(n.text, n.bold) * f;
    const cy = atOf(n.of)[1];
    const left = p.anchor === "start" ? p.x : p.x - w / 2;
    return { x0: left, x1: left + w, y0: cy - f / 2, y1: cy + f / 2 };
  };
  /** How far its icons move with it from where it stood (they stand past
   *  its end at the near zoom). */
  const shift = (n: RailShapeColumnName, p: Place) =>
    p.anchor === "start" ? p.x - x0.get(n)! : p.x - (em(n.text, n.bold) * caption(z0)) / 2 - x0.get(n)!;
  const iconsAt = (n: RailShapeColumnName, p: Place, km: number) =>
    (n.icons ?? []).map((i) => iconBox({ ...i, at: [i.at[0] + shift(n, p), i.at[1]] }, km));

  // The other labels and every mark, by zoom.
  type Scene = { labels: Box[]; marks: { own: string[]; gap: (b: Box) => number }[] };
  const scenes = new Map<number, Scene>();
  const sceneAt = (z: number): Scene => {
    const hit = scenes.get(z);
    if (hit) return hit;
    const k = 1 / Math.sqrt(z);
    const km = Math.max(1, k);
    const marks: Scene["marks"] = [];
    const wheelSel = new Set(scene.wheels.map((w) => w.select));
    for (const w of scene.wheels) {
      const R = Math.max(w.half, S.r * km) + (2 * S.ring + S.r) * km;
      marks.push({ own: [w.select], gap: (b) => toBox(b, w.c) - R });
    }
    for (const s of scene.stations) {
      if (s.shape === "arrow" || wheelSel.has(s.select)) continue;
      const pts = s.stops ?? [s.at];
      for (const p of pts) marks.push({ own: [s.select], gap: (b) => toBox(b, p) - (S.r + S.ring / 2) * km });
      for (let i = 1; i < pts.length; i++)
        marks.push({ own: [s.select], gap: (b) => segToBox(b, pts[i - 1], pts[i]) - (S.link * km) / 2 });
    }
    const moving = new Set(names.flatMap((n) => n.icons ?? []));
    for (const i of scene.icons) {
      if (moving.has(i)) continue;
      const box = iconBox(i, km);
      marks.push({ own: [], gap: (b) => boxGap(box, b) });
    }
    for (const p of scene.parties.filter((x) => x.on)) {
      const h = (0.9 * Math.min(15, Math.max(10, 12 * z))) / z / 2;
      const box = { x0: p.at[0] - h, x1: p.at[0] + h, y0: p.at[1] - h, y1: p.at[1] + h };
      marks.push({ own: [`party:${p.id}`], gap: (b) => boxGap(box, b) });
    }
    const line = (own: string[], points: readonly Pt[], r: number, hw: number) => {
      const pts = rounded(points, r);
      marks.push({ own, gap: (b) => Math.min(...pts.slice(1).map((q, i) => segToBox(b, pts[i], q))) - hw });
    };
    for (const t of scene.tracks) {
      const own = [t.select, ...(t.of ? [t.of] : [])];
      if (t.strands) for (const s of t.strands) line(own, offsetLine(t.points, s.offset), 14, Math.max(4, 4 * k) / 2);
      else line(own, t.points, 14, (4 * km) / 2);
    }
    for (const l of scene.lanes) if (!l.hitOnly) line([l.select], l.points, 10, ((l.thin ? 2 : 5) * k) / 2);

    const labels: Box[] = [];
    const add = (text: string, x: number, cy: number, anchor: Anchor, f: number, bold = false, track = 0) => {
      const w = em(text, bold) * f + text.length * track * f;
      const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
      labels.push({ x0: left, x1: left + w, y0: cy - f / 2, y1: cy + f / 2 });
    };
    for (const s of scene.stations) {
      if (!s.label) continue;
      const f = size(G.type.name, z);
      if (s.name) {
        const foot = s.name.at[1] - S.edge * km - 3 / z;
        add(s.label, s.name.at[0], foot - (1.25 * f) / 2, s.name.align ?? "middle", f, true);
      } else add(s.label, (s.labelAt ?? s.at)[0], (s.labelAt ?? s.at)[1], s.anchor ?? "middle", f, true);
    }
    for (const b of scene.bands)
      if (!b.bare) add(b.title ?? b.symbol, b.head[0], b.head[1] + 12, "start", size(G.type.holder, z), true);
    for (const l of scene.lanes)
      if (l.label && !mine.has(l))
        add(l.label, l.labelAt[0], l.labelAt[1], l.anchor ?? "start", caption(z), !!l.labelInk);
    for (const t of scene.texts) {
      if (mine.has(t)) continue;
      const caps = t.kind === "caps";
      const f = caps ? size(G.type.caps, z) : caption(z);
      add(t.text, t.at[0], t.at[1], t.anchor ?? "middle", f, caps || !!t.ink, caps ? 0.05 : 0);
    }
    const out = { labels, marks };
    scenes.set(z, out);
    return out;
  };

  /** Whether name `n` at `p` clears every label and mark, and the other
   *  column names where they stand now. */
  const clear = (n: RailShapeColumnName, p: Place) => {
    for (const z of ZOOMS) {
      const { labels, marks } = sceneAt(z);
      const km = Math.max(1, 1 / Math.sqrt(z));
      const [gap, off] = [2 / z, 3 / z];
      const b = boxAt(n, p, z);
      const mineIcons = iconsAt(n, p, km);
      const apart = (a: Box, c: Box) =>
        a.x0 >= c.x1 + gap || c.x0 >= a.x1 + gap || a.y0 >= c.y1 + gap || c.y0 >= a.y1 + gap;
      for (const l of labels) {
        if (!apart(b, l)) return false;
        if (mineIcons.some((i) => boxGap(i, l) < off)) return false;
      }
      for (const o of names) {
        if (o === n) continue;
        const q = place.get(o)!;
        const ob = boxAt(o, q, z);
        if (!apart(b, ob)) return false;
        if (mineIcons.some((i) => boxGap(i, ob) < off)) return false;
        if (iconsAt(o, q, km).some((i) => boxGap(i, b) < off)) return false;
      }
      for (const m of marks) if (m.gap(b) < (m.own.includes(n.select) ? 0 : off) + 0.01) return false;
    }
    return true;
  };

  // Each name at its axis, inside its stretch (at its start where the
  // stretch is too short to hold it); then each that clashes moved the
  // least along its line that clears, else back where it stood.
  const want = new Map<RailShapeColumnName, number>();
  for (const n of names) {
    const [a, z] = range(n);
    want.set(n, a > z ? a : Math.min(z, Math.max(a, axes.get(n.column)!)));
    place.set(n, { anchor: "middle", x: want.get(n)! });
  }
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const n of names) {
      if (clear(n, place.get(n)!)) continue;
      moved = true;
      const [a, z] = range(n);
      const t = want.get(n)!;
      let found: number | null = null;
      for (let d = 0.5; d <= 320 && found == null; d += 0.5)
        for (const cx of [t - d, t + d])
          if (cx >= Math.min(a, t) && cx <= Math.max(z, t) && clear(n, { anchor: "middle", x: cx })) {
            found = cx;
            break;
          }
      place.set(n, found != null ? { anchor: "middle", x: found } : { anchor: "start", x: x0.get(n)! });
    }
    if (!moved) break;
  }
  for (const n of names) {
    const p = place.get(n)!;
    if (p.anchor === "start") continue;
    const d = shift(n, p);
    for (const i of n.icons ?? []) i.at = [i.at[0] + d, i.at[1]];
    const y = atOf(n.of)[1];
    if ("labelAt" in n.of) {
      n.of.labelAt = [p.x, y];
      n.of.anchor = "middle";
    } else {
      n.of.at = [p.x, y];
      n.of.anchor = "middle";
    }
  }
}
