// The one map's drawing (ui-jobs 997, 998), the same for every family that
// draws one: what a family's band model hands the shared drawing
// (components/shared/rail-map/rail-one-map.tsx). Each group is a band of one
// template, stacked, with the address a tall capsule down the left and the
// parts shared by every band drawn once, their trunks bridged where a flow
// crosses them. A part's press selects it by a string: "route:<id>",
// "station:<id>[:<group>]", "lane:<id>[:<group>]", "hit:<lane>:<group>",
// "mark:<id>", "party:<id>" or "holder". Also: where the map may sit at a
// zoom, the zoom's bounds, and the point a selection centres on. Pure, and
// imports nothing through `@/`.

import type { Pt, RailLane, RailMarkKind, RailStation, RailTrack, RailZone } from "./types";

/** A station as on the Tube map (ui-jobs 1000): a circle on each line it
 *  serves, `r` its radius and `ring` its ring's width at zoom 1, both
 *  following the zoom's square root as the lines do; an interchange's
 *  circles joined by a connector `link` wide. `edge` is how far a name or
 *  an arrowhead stands off a circle's centre. Its name sits outside it. */
export const RAIL_ONE_STATION = { r: 8, ring: 3.5, link: 11, edge: 9.75 } as const;

/** How a line or a station looks: this address's (`own`, the loop's ink),
 *  a group's mechanics (`lane`), not used (`idle`), another address's act
 *  (`caution`, `critical`), a third party (`party`). */
export type RailOneLook = "own" | "lane" | "idle" | "caution" | "critical" | "party";

/** A head's direction at a line's last point. */
export type RailOneHead = "left" | "right" | "down" | "up";

export interface RailOneTrack extends RailTrack {
  select: string;
  group: string | null;
  look: RailOneLook;
  /** Not counted: dotted. */
  dotted?: true;
  /** Its far end is outside the protocol: an arrowhead pointing away. */
  leaves?: true;
}

export interface RailOneLane extends RailLane {
  select: string;
  group: string | null;
  look: RailOneLook;
  head?: RailOneHead;
  dashed?: true;
}

export interface RailOneStation extends RailStation {
  select: string;
  group: string | null;
  idle?: true;
  /** Its circles, one on each line it serves, joined in this order by the
   *  connector, straight and level or upright; unset, one circle at `at`. */
  stops?: Pt[];
  /** Its name for a screen reader where it draws no label. */
  title?: string;
  /** Where its name sits outside it, as on the Tube map: the side of the
   *  circle (or connector point) `at` it hangs from, clear of the circle at
   *  any zoom, and how it lines up there (`middle` by default). */
  name?: { side: "below" | "above" | "left" | "right"; at: Pt; align?: "start" | "middle" | "end" };
}

/** A text on the map: a flow's caption, a note, a zone's title (`caps`). */
export interface RailOneText {
  text: string;
  at: Pt;
  anchor: "start" | "middle" | "end";
  group: string | null;
  kind?: "muted" | "caps" | "critical";
  select?: string;
}

/** A count on the map: a route's transactions, another address's act (△,
 *  its tone) or a settings mark's changes. */
export interface RailOneCount {
  select: string;
  at: Pt;
  n: number;
  tone: "own" | "caution" | "critical" | "mark";
  group: string | null;
  /** A route's count (`own`): its marker's glyph, the way toward its
   *  station along the line, and its accessible words. */
  way?: RailMarkKind;
  toward?: "left" | "right" | "down";
  words?: string;
}

/** A group's band: its asset's icon and symbol at its head. */
export interface RailOneBand {
  key: string;
  symbol: string;
  used: boolean;
  box: { x: number; y: number; w: number; h: number };
  /** The header's top-left. */
  head: Pt;
}

/** A third party with a say on a group's holdings: a footpath up from the
 *  holding's station to its dot. One the answer does not count is dotted. */
export interface RailOneParty {
  id: string;
  group: string;
  /** "Batch manager". */
  role: string;
  /** Under the role: its address, or "not counted". */
  sub: string;
  counted: boolean;
  /** Its sheet's words. */
  words: string;
  points: Pt[];
  at: Pt;
}

export interface RailOneMapView {
  size: { w: number; h: number };
  /** The bands' boxes (`dim` where not used) and the drawn-once frame
   *  (`once`, dashed). */
  zones: RailZone[];
  bands: RailOneBand[];
  /** The address's station: a circle, or an upright oblong (ui-jobs 1000). */
  capsule: { x: number; y: number; w: number; h: number; label: Pt };
  stations: RailOneStation[];
  tracks: RailOneTrack[];
  /** The flows; a trunk carries `bridges` where a flow crosses it. */
  lanes: RailOneLane[];
  parties: RailOneParty[];
  /** Settings marks on a station: the half-filled circle, `title` its
   *  name for a screen reader. */
  marks: { select: string; group: string; at: Pt; title: string }[];
  counts: RailOneCount[];
  texts: RailOneText[];
}

/** The margin a map keeps inside its surface. */
const MARGIN = 24;

/** Where the map may sit at zoom `z` (its top-left, in surface pixels):
 *  its edges no further in than the margin, or centred on an axis where it
 *  is smaller than the surface. */
export function railOneRange(map: { w: number; h: number }, surface: { w: number; h: number }, z: number) {
  const axis = (m: number, s: number): [number, number] =>
    m + 2 * MARGIN <= s ? [(s - m) / 2, (s - m) / 2] : [s - m - MARGIN, MARGIN];
  const [minX, maxX] = axis(map.w * z, surface.w);
  const [minY, maxY] = axis(map.h * z, surface.h);
  return { minX, maxX, minY, maxY };
}

/** The zoom's bounds: from md up (`wide`) the whole map fits the surface;
 *  on a phone the smallest zoom keeps the map `spread` times the screen's
 *  width. The largest is `max`, or twice the smallest where that is more. */
export function railOneZoomBounds(
  map: { w: number; h: number },
  surface: { w: number; h: number },
  wide: boolean,
  spread: number,
  max: number,
): { min: number; max: number } {
  const min = wide ? Math.min(surface.w / map.w, surface.h / map.h) : (spread * surface.w) / map.w;
  return { min, max: Math.max(max, min * 2) };
}

/** The point a selection centres on: a station's, a route's name pill or
 *  first point, a count's, a flow's middle, a party's dot, the capsule. */
export function railOnePointOf(view: RailOneMapView, sel: string): Pt | null {
  const st = view.stations.find((x) => x.select === sel);
  if (st) return st.at;
  const t = view.tracks.find((x) => x.select === sel);
  if (t) return t.pill ?? t.points[0];
  const c = view.counts.find((x) => x.select === sel);
  if (c) return c.at;
  const l = view.lanes.find((x) => x.select === sel);
  if (l) return l.points[Math.floor(l.points.length / 2)];
  const p = view.parties.find((x) => `party:${x.id}` === sel);
  if (p) return p.at;
  if (sel === "holder") return [view.capsule.x + view.capsule.w / 2, view.capsule.y + view.capsule.h / 2];
  return null;
}

/** A band's centre, where its card moves the map. */
export const railOneBandCentre = (b: RailOneBand): Pt => [b.box.x + b.box.w / 2, b.box.y + b.box.h / 2];
