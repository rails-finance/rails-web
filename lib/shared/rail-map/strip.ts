// The position map strip (ui-jobs 987, standard rows S280 and S281): a
// shallow, hard-cropped still of a family's one map above a position page's
// Lifetime flows. This is the crop: which part of the one map the strip
// shows, at what zoom, on a wide screen and on a phone; the still's view,
// with the counts left to the full map; and the parts a group lights. Pure,
// and imports nothing through `@/`.

import type { Pt } from "./types";
import type { RailOneMapView } from "./one-map";

/** The strip's heights in px, and its zooms. Wide: the crop's bands fill
 *  the height less `pad` above and below, the zoom held between `zMin` and
 *  `zMax`. Phone: a thumbnail centred on the position's station at `z`. */
export const RAIL_STRIP = {
  wide: { h: 184, pad: 10, zMin: 0.45, zMax: 0.8 },
  phone: { h: 136, z: 0.62 },
} as const;

/** Where the strip looks: the map point at its centre and the zoom. */
export interface RailStripCrop {
  at: Pt;
  z: number;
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
  return [...out];
}
