// The position map strip (ui-jobs 987, standard rows S280 and S281): a
// shallow, hard-cropped still of a family's one map above a position page's
// Lifetime flows. This is the crop: which part of the one map the strip
// shows, at what zoom, on a wide screen and on a phone; the still's view,
// with the counts left to the full map; and the parts a group lights. Two
// framings: on the address's junction (the strip's) and on the position's
// band, kept for comparison (`RAIL_STRIP_FRAME`). Pure, and imports nothing
// through `@/`.

import type { Pt } from "./types";
import type { RailOneMapView } from "./one-map";

/** The strip's heights in px, and its zooms. Wide: the crop's bands fill
 *  the height less `pad` above and below, the zoom held between `zMin` and
 *  `zMax`. Phone: a thumbnail centred on the position's station at `z`. */
export const RAIL_STRIP = {
  wide: { h: 184, pad: 10, zMin: 0.45, zMax: 0.8, zFill: 1 },
  phone: { h: 136, z: 0.62 },
  /** The junction framing: its zoom, wide and on a phone; how far in from
   *  the strip's left the junction sits wide (a quarter, so the lines
   *  east of it show); and the "This address" block's height above the
   *  junction's top circle, in px at any zoom (its three lines). */
  junction: { zWide: 0.7, zPhone: 0.62, inWide: 0.25, label: 48 },
} as const;

/** How the strip frames the map: on the address's junction, with its
 *  "This address" block and facehash, the position's lines leaving it lit;
 *  or on the position's band, filling the strip's height. */
export type RailStripFrame = "junction" | "band";
export const RAIL_STRIP_FRAME: RailStripFrame = "junction";

/** Where the strip looks: the map point at the strip's middle, or `shift`
 *  of the strip's width left of it, and the zoom. */
export interface RailStripCrop {
  at: Pt;
  z: number;
  shift?: number;
}

/** The junction framing: the address's junction a quarter in from the
 *  left wide and in the middle on a phone, its "This address" block whole
 *  under the top edge and the bundle below it, the lines that leave it
 *  north running out of the top. */
export function railStripJunction(view: Pick<RailOneMapView, "hub">, on: "wide" | "phone"): RailStripCrop {
  const { zWide, zPhone, inWide, label } = RAIL_STRIP.junction;
  const z = on === "wide" ? zWide : zPhone;
  const h = RAIL_STRIP[on].h;
  const pad = RAIL_STRIP.wide.pad;
  const top = view.hub.label[1] - (label + pad) / z;
  return { at: [view.hub.at[0], top + h / 2 / z], z, ...(on === "wide" ? { shift: 0.5 - inWide } : {}) };
}

/** What a family's strip crops to: the bands of the position's groups, in
 *  the order the map stacks them, and the station a phone's thumbnail
 *  centres on. */
export interface RailStripFocus {
  groups: readonly string[];
  station: string | null;
}

/** The bands `groups` names, top to bottom, the first `max` of them shown
 *  and how many more there are. */
export function railStripBands(
  view: Pick<RailOneMapView, "bands">,
  groups: readonly string[],
  max = Infinity,
): { shown: RailOneMapView["bands"]; more: number } {
  const all = view.bands.filter((b) => groups.includes(b.key)).sort((a, b) => a.box.y - b.box.y);
  const shown = all.slice(0, Math.max(1, max));
  return { shown, more: all.length - shown.length };
}

/** The wide crop: the shown bands' box filling the strip's height, with
 *  the address's junction at its left (the hub's stem, as far as it goes);
 *  the hub alone where no band is shown. */
export function railStripWide(
  view: Pick<RailOneMapView, "bands" | "hub" | "size">,
  shown: RailOneMapView["bands"],
): RailStripCrop {
  const { h, pad, zMin, zMax } = RAIL_STRIP.wide;
  if (shown.length === 0) return { at: view.hub.at, z: zMin };
  const top = Math.min(...shown.map((b) => b.box.y));
  const bottom = Math.max(...shown.map((b) => b.box.y + b.box.h));
  const left = Math.min(view.hub.stem[0], ...shown.map((b) => b.box.x));
  const right = Math.max(...shown.map((b) => b.box.x + b.box.w));
  const z = Math.min(zMax, Math.max(zMin, (h - 2 * pad) / (bottom - top)));
  return { at: [(left + right) / 2, (top + bottom) / 2], z };
}

/** The wide crop at a strip `width` px across: where the map drawn at
 *  the height's zoom would leave the strip's sides empty, the zoom grows
 *  until the map's width fills it (to `zFill`), centred across the map,
 *  and the shown bands' top held at the strip's top so their heads show. */
export function railStripWideAt(
  view: Pick<RailOneMapView, "bands" | "hub" | "size">,
  shown: RailOneMapView["bands"],
  width: number | null,
): RailStripCrop {
  const base = railStripWide(view, shown);
  if (width == null || shown.length === 0) return base;
  const { h, pad, zFill } = RAIL_STRIP.wide;
  const z = Math.min(zFill, (width - 2 * pad) / view.size.w);
  if (z <= base.z) return base;
  const top = Math.min(...shown.map((b) => b.box.y));
  return { at: [view.size.w / 2, top + (h / 2 - pad) / z], z };
}

/** The phone's thumbnail: centred on the station, else on the first
 *  shown band. */
export function railStripPhone(
  view: Pick<RailOneMapView, "stations" | "hub">,
  station: string | null,
  shown: RailOneMapView["bands"],
): RailStripCrop {
  const st = station ? view.stations.find((s) => s.select === station) : undefined;
  const b = shown[0];
  const at: Pt = st ? st.at : b ? [b.box.x + b.box.w / 2, b.box.y + b.box.h / 2] : view.hub.at;
  return { at, z: RAIL_STRIP.phone.z };
}

/** The whole view at a strip `width` px across (ui-jobs 1027): the zoom
 *  that fits the map's width less `pad` each side, up to `zFill`, and the
 *  height that holds it. A strip not yet measured takes `guess`. */
export function railStripWhole(
  size: { w: number; h: number },
  width: number | null,
  guess = 760,
): { crop: RailStripCrop; h: number } {
  const { pad, zFill } = RAIL_STRIP.wide;
  // A strip narrower than its padding draws nothing, never a negative height.
  const z = Math.max(0, Math.min(zFill, ((width ?? guess) - 2 * pad) / size.w));
  return { crop: { at: [size.w / 2, size.h / 2], z }, h: Math.ceil(size.h * z + 2 * pad) };
}

/** How the drawing sits in the strip: a box `w` wide, centred in the strip
 *  so its middle is the crop's point at any strip width, and the drawing's
 *  offset inside it. The box spans the whole map either side of the point,
 *  so nothing the strip's width could show is clipped short of its edge. */
export function railStripPlace(
  size: { w: number; h: number },
  crop: RailStripCrop,
  h: number,
): { w: number; x: number; y: number } {
  const half = Math.ceil(Math.max(crop.at[0], size.w - crop.at[0]) * crop.z) + 8;
  return { w: 2 * half, x: half - crop.at[0] * crop.z, y: h / 2 - crop.at[1] * crop.z };
}

/** The still's view: the routes' counts, a setting's and a third party's
 *  numbers left to the full map, where they open their sheets. */
export function railStripView(view: RailOneMapView): RailOneMapView {
  return {
    ...view,
    counts: [],
    rates: view.rates.map((r) => ({
      ...r,
      own: 0,
      delegates: r.delegates.map((d) => (d.n != null ? { ...d, n: 0 } : d)),
    })),
    parties: view.parties.map(({ n: _n, ...p }) => p),
  };
}

/** Every part drawn for `groups` that the address used: what a pooled
 *  account's strip lights (Aave's reserves held now). */
export function railStripGroupParts(view: RailOneMapView, groups: readonly string[]): string[] {
  const on = (g: string | null) => g != null && groups.includes(g);
  const out = new Set<string>();
  for (const t of view.tracks) if (on(t.group) && t.look !== "idle") out.add(t.select);
  for (const l of view.lanes) if (on(l.group) && l.look !== "idle" && !l.hitOnly) out.add(l.select);
  for (const s of view.stations) if (on(s.group) && !s.idle) out.add(s.select);
  for (const r of view.rates) if (on(r.group)) out.add(r.select);
  for (const i of view.icons ?? []) if (on(i.group)) out.add(i.select);
  return [...out];
}

/** The widest strip the cull allows for, in px: past the position pages'
 *  column at any width. */
const STRIP_MAX_W = 1600;
/** Kept past the crop's edge, in map units: a name anchored outside it
 *  that runs in. */
const CULL_MARGIN = 160;

/** A line of words' height, and a character's run along an upright line,
 *  in map units at the strip's zooms. */
const STRIP_WORD_H = 18;
const STRIP_CHAR_W = 9;

type Box = { x0: number; y0: number; x1: number; y1: number };

/** The strip widths, in px, a word's run is tested against at the crop's
 *  left and right edges: the narrowest wide strip (the md breakpoint) and
 *  a common phone. */
export const RAIL_STRIP_EDGE_W = { wide: 768, phone: 390 } as const;

/** The box a word covers, in map units: along its line where it is
 *  upright ("up": its middle at `at`, starting 5 units right of the line;
 *  "axis": its top end at `at`, on the line), else across from its
 *  anchor. A muted word after it runs on. */
function wordBox(t: RailOneMapView["texts"][number]): Box {
  const run = (t.text.length + (t.after ? t.after.length + 1 : 0)) * STRIP_CHAR_W;
  const [x, y] = t.at;
  const h = STRIP_WORD_H / 2;
  // Drawn about 5 units right of its line.
  if (t.along === "up") return { x0: x + 5, x1: x + 5 + 2 * h, y0: y - run / 2, y1: y + run / 2 };
  if (t.along === "axis") return { x0: x - h, x1: x + h, y0: y, y1: y + run };
  const x0 = t.anchor === "start" ? x : t.anchor === "end" ? x - run : x - run / 2;
  return { x0, x1: x0 + run, y0: y - h, y1: y + h };
}

/** The map's box the junction framing can show on a phone and wide, at
 *  the widest strip, with a margin. */
export function railStripJunctionBox(view: Pick<RailOneMapView, "hub">): Box {
  const { inWide } = RAIL_STRIP.junction;
  const wide = railStripJunction(view, "wide");
  const phone = railStripJunction(view, "phone");
  const wy = RAIL_STRIP.wide.h / 2 / wide.z;
  const py = RAIL_STRIP.phone.h / 2 / phone.z;
  const px = 768 / 2 / phone.z;
  return {
    x0: Math.min(wide.at[0] - (inWide * STRIP_MAX_W) / wide.z, phone.at[0] - px) - CULL_MARGIN,
    x1: Math.max(wide.at[0] + ((1 - inWide) * STRIP_MAX_W) / wide.z, phone.at[0] + px) + CULL_MARGIN,
    y0: Math.min(wide.at[1] - wy, phone.at[1] - py) - CULL_MARGIN,
    y1: Math.max(wide.at[1] + wy, phone.at[1] + py) + CULL_MARGIN,
  };
}

/** The extent of every point and box a part names, however deep. */
function extentOf(v: unknown, e: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, d = 0): Box {
  if (d > 6 || v == null || typeof v !== "object") return e;
  if (Array.isArray(v)) {
    if (v.length === 2 && typeof v[0] === "number" && typeof v[1] === "number") {
      e.x0 = Math.min(e.x0, v[0]);
      e.x1 = Math.max(e.x1, v[0]);
      e.y0 = Math.min(e.y0, v[1]);
      e.y1 = Math.max(e.y1, v[1]);
      return e;
    }
    for (const x of v) extentOf(x, e, d + 1);
    return e;
  }
  const o = v as Record<string, unknown>;
  if (typeof o.x === "number" && typeof o.y === "number") {
    const w = typeof o.w === "number" ? o.w : 0;
    const h = typeof o.h === "number" ? o.h : 0;
    e.x0 = Math.min(e.x0, o.x);
    e.x1 = Math.max(e.x1, o.x + w);
    e.y0 = Math.min(e.y0, o.y);
    e.y1 = Math.max(e.y1, o.y + h);
  }
  for (const x of Object.values(o)) extentOf(x, e, d + 1);
  return e;
}

const meets = (a: Box, b: Box) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;

/** The still's view with only what its crop can show (ui-jobs 987): each
 *  part whose extent meets the junction framing's box, every part `keep`
 *  names (what the position lights), so what touches it lights as it does
 *  on the whole map, and the bands and zones of the position's `groups`,
 *  which the strip counts and brightens wherever they sit. The band framing
 *  crops by width on the client and keeps the whole view. A page sends the
 *  still this, not the map. */
export function railStripCull(
  view: RailOneMapView,
  keep: readonly string[] = [],
  groups: readonly string[] = [],
): RailOneMapView {
  if (RAIL_STRIP_FRAME !== "junction") return view;
  const box = railStripJunctionBox(view);
  const kept = new Set(keep);
  const ours = new Set(groups);
  const pick = <T>(xs: readonly T[]): T[] =>
    xs.filter((x) => {
      const sel = (x as { select?: unknown }).select;
      return (typeof sel === "string" && kept.has(sel)) || meets(extentOf(x), box);
    });
  // The crop's rows, wide and on a phone, the tighter of the two: a word
  // the strip's top or foot would cut is left to the full map.
  const rows = (["wide", "phone"] as const).map((on) => {
    const c = railStripJunction(view, on);
    const half = RAIL_STRIP[on].h / 2 / c.z;
    return [c.at[1] - half, c.at[1] + half];
  });
  const y0 = Math.max(...rows.map((r) => r[0]));
  const y1 = Math.min(...rows.map((r) => r[1]));
  const whole = (top: number, foot: number) => top >= y0 && foot <= y1;
  // Each framing's left and right edges at its width in `RAIL_STRIP_EDGE_W`: a
  // word one of them would cut across is left to the full map; a word
  // wholly past an edge is out of that framing's sight and stays.
  const cols = (["wide", "phone"] as const).map((on) => {
    const c = railStripJunction(view, on);
    const w = RAIL_STRIP_EDGE_W[on] / c.z;
    const left = c.at[0] - (0.5 - (c.shift ?? 0)) * w;
    return [left, left + w];
  });
  const across = (x0: number, x1: number) => cols.some(([l, r]) => (x0 < l && x1 > l) || (x0 < r && x1 > r));
  return {
    ...view,
    zones: view.zones.filter((z) => ours.has(z.id.replace(/^band:/, "")) || meets(extentOf(z), box)),
    bands: view.bands.filter((b) => ours.has(b.key) || meets(extentOf(b), box)),
    stations: pick(view.stations).map((st) => {
      if (!st.label || st.name) return st;
      const y = (st.labelAt ?? st.at)[1];
      return whole(y - STRIP_WORD_H / 2, y + STRIP_WORD_H / 2) ? st : { ...st, label: "", title: st.title ?? st.label };
    }),
    tracks: pick(view.tracks),
    lanes: pick(view.lanes),
    parties: pick(view.parties),
    rates: pick(view.rates),
    counts: pick(view.counts),
    ...(view.icons ? { icons: pick(view.icons) } : {}),
    texts: pick(view.texts).filter((t) => {
      const e = wordBox(t);
      return whole(e.y0, e.y1) && !across(e.x0, e.x1);
    }),
    ...(view.triggers ? { triggers: pick(view.triggers) } : {}),
  };
}
