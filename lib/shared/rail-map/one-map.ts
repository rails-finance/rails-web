// The one map's drawing (ui-jobs 997, 998), the same for every family that
// draws one: what a family's band model hands the shared drawing
// (components/shared/rail-map/rail-one-map.tsx). Each group is a band of one
// template, stacked, with the address a row of touching circles down the
// left, one per route it sends, and the parts shared by every band drawn once, their trunks bridged where a flow
// crosses them. A part's press selects it by a string: "route:<id>",
// "station:<id>[:<group>]", "lane:<id>[:<group>]", "hit:<lane>:<group>",
// "mark:<id>", "party:<id>" or "holder". Also: where the map may sit at a
// zoom, the zoom's bounds, and the point a selection centres on. Pure, and
// imports nothing through `@/`.

import type { Pt, RailLane, RailStation, RailStrandSide, RailTrack, RailZone } from "./types";

/** A station as on the Tube map (ui-jobs 1000): a circle on each line it
 *  serves, its white as wide as a strand pair (8 at zoom 1) and a ring half
 *  a line (`ring` 2) outside it, the ring's stroke centred at `r` 5, so 12
 *  across; growing with the zoom's stroke rule when zoomed out. An
 *  interchange's circles joined by a narrower connector `link` wide, its
 *  white core one strand wide (4) in the same ring, so the circles stand
 *  proud of it (ui-jobs 1000). `edge` is how far a name or an arrowhead
 *  stands off a circle's centre. Its name sits outside it. */
export const RAIL_ONE_STATION = { r: 5, ring: 2, link: 8, edge: 7 } as const;

/** How a line or a station looks: this address's (`own`, the loop's ink),
 *  a group's mechanics (`lane`), not used (`idle`), another address's act
 *  (`caution`, `critical`), a third party (`party`). */
export type RailOneLook = "own" | "lane" | "idle" | "caution" | "critical" | "party";

/** A route drawn dotted: one Rails cannot see (decision 0075 point 6). An
 *  answer with a gap (too heavy for one page, not served yet) dots only the
 *  routes on the family's always-blind table (`alwaysBlind`, a rule with
 *  `when: "always"`): Rails could not see them even with the whole
 *  history. The gap's other lines stand in the unused ink and the map's note
 *  and key say none is counted (Miles, 13 Dec 2026). */
export const railOneDotted = (state: string, gap: unknown, alwaysBlind = false): { dotted?: true } =>
  state === "not-counted" && (!gap || alwaysBlind) ? { dotted: true } : {};

/** A head's direction at a line's last point. */
export type RailOneHead = "left" | "right" | "down" | "up";

export interface RailOneTrack extends RailTrack {
  select: string;
  group: string | null;
  look: RailOneLook;
  /** Not counted: dotted. */
  dotted?: true;
  /** On the map its name splits by strand (ui-jobs 1000): each side's word
   *  in its ink beside its strand, the first over the line at the name's
   *  point, the second under it centred on `at`. The sheet and key keep the
   *  name. */
  strandNames?: { side: RailStrandSide; text: string; at?: Pt }[];
  /** Its far end is outside the protocol: an arrowhead pointing away. */
  leaves?: true;
  /** Drawn in the address's Facehash colour (`--one-holder`), as a route
   *  to other addresses is (ui-jobs 1000). */
  holderInk?: true;
  /** Its way as cut-outs on the line (`railOneChevrons`). */
  chevrons?: RailOneChevron[];
  /** Its first point is another wallet off the map: its first stretch
   *  breaks into dashes there (Aave's credit delegate, ui-jobs 998). */
  fades?: true;
  /** Opens nothing: no press (a one-market map's stub, ui-jobs 1027). */
  inert?: true;
  /** Its name for a screen reader, in the protocol's words, where it
   *  draws none of its own (`nameOf`). */
  title?: string;
  /** A rail of a split route (rails-ops standards/rail-map-shapes.md
   *  section 3): the select of the flush stretch it splits from, so
   *  whatever lights that stretch lights it (`railOneLit`). */
  of?: string;
  /** A split route's flush stretch whose strands light apart: each strand
   *  is a part of its own, `<select>#<side>`, so pressing one rail lights
   *  that rail's strand here and mutes the other (`railOneLit`). Unset, the
   *  stretch lights whole. */
  sided?: true;
  /** A holding it serves inside a wheel, where its end was re-aimed off
   *  that holding's stop to the wheel's centre: choosing the holding lights
   *  it and its far end (`railOneLit`). */
  via?: string;
}

export interface RailOneLane extends RailLane {
  select: string;
  /** One end is a group off the map, no one address: its line breaks into
   *  dashes there, as a credit delegate's route does (Aave's Suppliers and
   *  Borrowers, Miles 11 Dec 2026). */
  fades?: "start" | "end";
  group: string | null;
  look: RailOneLook;
  head?: RailOneHead;
  dashed?: true;
  /** A dashed act whose way is drawn, as a one-way flow's chevrons
   *  (Compound V3's absorb, Miles 9 Dec 2026); with `way: "one"`. */
  dashedWay?: true;
  /** Its way as cut-outs on the line (`railOneChevrons`). */
  chevrons?: RailOneChevron[];
  /** The stretch its chevrons go on, ending at `points[chevronLeg]`, where
   *  its longest carries icons (Aave's suppliers' share, Miles 11 Dec 2026). */
  chevronLeg?: number;
  /** A station it serves through a trunk it merges into: choosing that
   *  station lights it and its far end (`railOneLit`). */
  via?: string;
  /** Drawn as a press area alone, over a line drawn by another lane. */
  hitOnly?: true;
  /** Its name bold, in its line's ink. */
  labelInk?: RailOneInk;
  /** A link that carries no value, drawn as a group's map draws a third
   *  party's footpath (decision 0075 point 3; `RAIL_ONE_LINK_W`): thin,
   *  solid, no markers. Compound V3's absorber to the absorb's △. */
  thin?: true;
  /** A thin line Rails does not read: dotted (a shape map's third party
   *  whose acts Rails does not count). */
  dotted?: true;
}

/** A thin link's width: the footpath's on a group's map
 *  (components/shared/rail-map/rail-map.tsx). */
export const RAIL_ONE_LINK_W = 2;

/** A one-way line's way, as the Tube map shows it (ui-jobs 1000): a notch
 *  cut across the line in the colour of what lies under it, its point the
 *  way of travel; `angle` in degrees, 0 pointing right. */
export interface RailOneChevron {
  at: Pt;
  angle: number;
  /** What the notch shows: the canvas, a band, or an unused band. */
  ground: "canvas" | "band" | "band-dim";
}

/** How far a flow runs along the line it joins, past the joint: twice the
 *  corner's radius, so the turn draws a full curve (ui-jobs 1000). */
export const RAIL_ONE_JOIN = 20;

/** The radius a flow's corner turns on (`railPathD`). */
export const RAIL_ONE_LANE_BEND = 10;

/** A compact one map's steps (decision 0075 point 9), read off Liquity V2's
 *  (lib/liquity-v2/rail-one-map.ts), which keeps its own numbers: the first
 *  trunk drawn once `trunk` past the bands' east edge (PIL_X against
 *  BAND_X + BAND_W) and each further one `trunkStep` on (RED_X, GAS_X); bands
 *  `bandGap` apart (ONE_BAND.gap); a station row `row` under the one above
 *  it (ONE_BAND's pool to surplus); a service line's turn `lane` past the
 *  one before it. */
export const RAIL_ONE_COMPACT = { trunk: 40, trunkStep: 50, bandGap: 24, row: 64, lane: 40 } as const;

/** Where a flow ends or starts on another at a right angle, away from any
 *  station, it turns along that line for `RAIL_ONE_JOIN` so the joint draws
 *  as a curve, as a line's corner does: a one-way flow ending there merges
 *  the way the other runs, a two-way one toward where it comes from; one
 *  starting there leaves from upstream (each the other way where that line
 *  does not reach). Where two flows meet end to end at
 *  a corner, both turn, and their curves coincide. In place. */
export function railOneJoinCurves(lanes: { points: Pt[]; head?: unknown; way?: string }[], stops: readonly Pt[]): void {
  const R = RAIL_ONE_JOIN;
  const at = new Set(stops.map((p) => p.join(",")));
  const on = (p: Pt, a: Pt, b: Pt) =>
    Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) < 0.01 &&
    Math.min(a[0], b[0]) - 0.01 <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) + 0.01 &&
    Math.min(a[1], b[1]) - 0.01 <= p[1] &&
    p[1] <= Math.max(a[1], b[1]) + 0.01;
  const segs = lanes.map((l) => l.points.slice(1).map((b, i) => [l.points[i], b] as [Pt, Pt]));
  const unit = (a: Pt, b: Pt): Pt => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  };
  // The point R along the line through `p` that runs `u`, if a flow other
  // than `self` carries both.
  const along = (self: number, p: Pt, u: Pt): Pt | null => {
    const q: Pt = [p[0] + u[0] * R, p[1] + u[1] * R];
    return segs.some((ss, k) => k !== self && ss.some(([a, b]) => on(p, a, b) && on(q, a, b))) ? q : null;
  };
  // The directions of the lines through `p` other than `self`, at right
  // angles to `d`.
  const across = (self: number, p: Pt, d: Pt): Pt[] =>
    segs.flatMap((ss, k) =>
      k === self
        ? []
        : ss
            .filter(([a, b]) => on(p, a, b))
            .flatMap(([a, b]) => {
              const u = unit(a, b);
              return Math.abs(u[0] * d[0] + u[1] * d[1]) < 0.01 ? [u] : [];
            }),
    );
  lanes.forEach((l, i) => {
    const pts = l.points;
    if (pts.length < 2) return;
    const [s0, s1] = [pts[0], pts[1]];
    const [e0, e1] = [pts[pts.length - 2], pts[pts.length - 1]];
    // An end another flow carries straight on from is no joint.
    const fwd = unit(e0, e1);
    const back = unit(s1, s0);
    let end: Pt | null = null;
    if (!l.head && !at.has(e1.join(",")) && !along(i, e1, fwd)) {
      for (const u of across(i, e1, unit(e0, e1))) {
        const [a, b]: Pt[] = l.way === "one" ? [u, [-u[0], -u[1]]] : [[-u[0], -u[1]], u];
        end = along(i, e1, a) ?? along(i, e1, b);
        if (end) break;
      }
    }
    let start: Pt | null = null;
    if (!at.has(s0.join(",")) && !along(i, s0, back)) {
      for (const u of across(i, s0, unit(s0, s1))) {
        start = along(i, s0, [-u[0], -u[1]]) ?? along(i, s0, u);
        if (start) break;
      }
    }
    if (start) pts.unshift(start);
    if (end) pts.push(end);
  });
}

/** The ground under a point: a band's, or the canvas. */
export function railOneGround(zones: readonly RailZone[], [x, y]: Pt): RailOneChevron["ground"] {
  const inside = (z: RailZone) => x >= z.box.x && x <= z.box.x + z.box.w && y >= z.box.y && y <= z.box.y + z.box.h;
  const band = zones.find(inside);
  return band ? (band.dim ? "band-dim" : "band") : "canvas";
}

/** Where a line's chevrons go: mid-run on its longest straight stretch,
 *  pointing the line's way, slid clear of `clear` (stations, pips,
 *  bridges) by `gap` and of the stretch's ends (its bends), two where the
 *  stretch is longer than `long`. None where no stretch has room. */
export function railOneChevrons(
  points: readonly Pt[],
  clear: readonly Pt[],
  zones: readonly RailZone[] = [],
  gap = 18,
  long = 420,
): RailOneChevron[] {
  let best: [Pt, Pt] | null = null;
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    if (d > len) {
      len = d;
      best = [points[i - 1], points[i]];
    }
  }
  if (!best || len < 2 * gap) return [];
  const [a, b] = best;
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const angle = Math.round((Math.atan2(uy, ux) * 180) / Math.PI);
  const pt = (t: number): Pt => [Math.round(a[0] + ux * t), Math.round(a[1] + uy * t)];
  const room = (t: number) => Math.min(...clear.map((c) => Math.hypot(c[0] - pt(t)[0], c[1] - pt(t)[1])), Infinity);
  // Each wanted spot, slid to the nearest place with room within its share.
  const wants = len > long ? [len / 3, (2 * len) / 3] : [len / 2];
  const out: RailOneChevron[] = [];
  for (const w of wants) {
    let pick: number | null = null;
    for (let d = 0; d <= len / 2; d += 2) {
      const t = [w + d, w - d].find((x) => x >= gap && x <= len - gap && room(x) >= gap);
      if (t != null) {
        pick = t;
        break;
      }
    }
    if (pick == null) continue;
    const at = pt(pick);
    out.push({ at, angle: ((angle % 360) + 360) % 360, ground: railOneGround(zones, at) });
  }
  return out;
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
  /** Drawn as a wheel over its stops (Miles, 14 Dec 2026): one circle
   *  round them all, its border and tyre a station's at any size, the hub
   *  inked. Lines run in to it from any side. */
  wheel?: true;
  /** A wheel's one name, set inside its hoop on the centre (standard
   *  section 3, the wheel; Miles, 21 Dec 2026): `label`, the protocol's
   *  word for the position the wheel holds. */
  inside?: true;
  /** A wheel's press named for a screen reader where its name inside says
   *  less: pressing it shows the whole position ("Show the whole WETH
   *  Trove"). Read as given, with no band symbol after it. */
  press?: string;
  /** Where its name sits outside it, as on the Tube map: the side of the
   *  circle (or connector point) `at` it hangs from, clear of the circle at
   *  any zoom, and how it lines up there (`middle` by default). */
  name?: { side: "below" | "above" | "left" | "right"; at: Pt; align?: "start" | "middle" | "end" };
  /** Where its settings and third parties' symbols sit: under its name
   *  (Liquity's Troves, the default) or after it on its line (Aave's
   *  Supply and Debt, ui-jobs 998). */
  symbols?: "under" | "after";
  /** Its name in its line's colour, hidden while the map moves as a route's
   *  name is (Aave's Supply and Debt, Miles 11 Dec 2026). */
  nameSide?: RailStrandSide;
}

/** A line's name in its line's ink, bold: a side's colour or an act's tone
 *  (the shape maps' used lines, Miles 18 Dec 2026). */
export type RailOneInk = RailStrandSide | "caution" | "critical";

/** A text on the map: a flow's caption, a note, a zone's title (`caps`). */
export interface RailOneText {
  text: string;
  at: Pt;
  anchor: "start" | "middle" | "end";
  group: string | null;
  kind?: "muted" | "caps" | "critical";
  select?: string;
  /** Written along an upright line, reading bottom to top, beside it on
   *  its right, its middle at `at` (ui-jobs 1000). `"axis"`: reading
   *  bottom to top on the line's own axis, below where it ends, its top
   *  end at `at` (Aave's credit delegate spur, ui-jobs 998). */
  along?: "up" | "axis";
  /** Muted words after it ("market" after a market's name). */
  after?: string;
  /** A caption shown only from the near zoom, as a flow's `labelNear`
   *  (the shape maps' window names). */
  near?: true;
  /** Bold, in its line's ink. */
  ink?: RailOneInk;
  /** A setting's mark after it, its own press (Aave's E-Mode on a market's
   *  heading, ui-jobs 998): its glyph, its words, and its name. */
  /** `off`: the setting not on, its mark in an unused line's ink. */
  mark?: { glyph: "bolt"; text: string; select: string; label: string; off?: true };
  /** A link after it (a one-market map's stub to the address's position
   *  in that market, ui-jobs 1027); words only on a still. */
  link?: { href: string; text: string };
}

/** A count on the map: a route's transactions, another address's act (△,
 *  its tone) or a settings mark's changes. */
export interface RailOneCount {
  select: string;
  at: Pt;
  n: number;
  tone: "own" | "caution" | "critical" | "mark";
  group: string | null;
  /** A route's count (`own`): a pip on its line, as a Tube stop's tick;
   *  its accessible words. */
  words?: string;
  /** The side its tick and number stand: over a level line (the default,
   *  ui-jobs 1000), or left or right of an upright one. */
  side?: "above" | "below" | "left" | "right";
}

/** A group's band: its asset's icon and symbol at its head. */
export interface RailOneBand {
  key: string;
  symbol: string;
  used: boolean;
  box: { x: number; y: number; w: number; h: number };
  /** The header's top-left. */
  head: Pt;
  /** Its name where it is not the symbol ("45 other Core reserves", one
   *  band for a market's unused reserves, ui-jobs 998). */
  title?: string;
  /** A line under the name naming what the band holds ("USDT · GHO · +38"). */
  names?: string;
  /** It spans several reserves (an Aave market): its parts are named
   *  with these words after them in place of a symbol ("Prime market",
   *  `nameOf`). */
  multi?: string;
  /** A screen reader's words after an unused band's name; absent,
   *  ", not used by this address". */
  idleWords?: string;
  /** The icons of the assets a band of several holds, overlapped, in place
   *  of the symbol's. */
  icons?: string[];
  /** A third party Rails does not count, with a say on the whole group: an
   *  empty pink ring after the name, its own press (Compound V3's manager,
   *  ui-jobs 998; decision 0075 point 3); `label` says it in words. */
  party?: { select: string; label: string };
  /** No head: its lines' icons name its asset (ui-jobs 998). */
  bare?: true;
  /** Its head is its title alone, no icon: where the lines carry the
   *  assets' icons (Liquity V2's bars map, Miles 14 Dec 2026). */
  plain?: true;
  /** With `plain`: the title a watermark, bold, in the grammar's
   *  watermark ink (`RAIL_MAP_GRAMMAR.watermark`). */
  mark?: true;
}

/** A third party with a say on a group's holdings: a footpath up from the
 *  holding's station to its dot. One the answer does not count is dotted. */
export interface RailOneParty {
  id: string;
  group: string;
  /** "Batch manager". */
  role: string;
  /** Its address, or "not counted". */
  sub: string;
  counted: boolean;
  /** Its sheet's words. */
  words: string;
  /** What it can do, for its symbol's name: "sets this Trove's interest
   *  rate". */
  does: string;
  /** Its transactions on the address's positions, its count beside its
   *  symbol. */
  n?: number;
  /** The station whose name its symbol follows. */
  station: string;
  /** That station's point, to centre on. */
  at: Pt;
  /** The asset it acts on, its icon first, where one line carries several
   *  assets (Aave, ui-jobs 998). */
  icon?: string;
  /** Its symbol stands at `at`, the start of its own line, and none after
   *  the station's name (a shape map's third party). */
  on?: true;
  /** No such party has a say here: its symbol in an unused line's ink. */
  idle?: true;
}

/** A setting as one group after its station's name, in a faint pill
 *  (ui-jobs 1000): its glyph on a dark disc with the address's own changes,
 *  then each third party that sets it for the address in pink, with the
 *  changes it made (`n`), or as a ring where Rails does not count them. One
 *  press and one Tab stop; `label` says both counts in words. */
export interface RailOneRate {
  select: string;
  group: string;
  /** The station whose name it follows, and that station's point. */
  station: string;
  at: Pt;
  own: number;
  delegates: { role: string; n?: number }[];
  label: string;
  /** Its glyph: the rate's % (the default), or Aave's collateral tick
   *  (ui-jobs 998), an empty ring where the setting is off now. */
  glyph?: "rate" | "tick";
  off?: true;
  /** The asset it is set on, its icon first, where one line carries
   *  several assets (Aave, ui-jobs 998). */
  icon?: string;
}

/** An asset's icon as a stop on a line (Aave, ui-jobs 998): one line per
 *  side carries an icon per asset it moved, each its own press, its count
 *  over it in place of a tick (a count of the same `select`). */
export interface RailOneIcon {
  select: string;
  group: string;
  at: Pt;
  symbol: string;
  /** The line it sits on, lit with it. */
  line: string;
  /** Its accessible name. */
  words: string;
  /** Drawn smaller: a fraction of the value moving, as interest is
   *  (Miles, 12 Dec 2026). */
  small?: true;
  /** With `small`: the asset's artwork at the small size in place of the
   *  ink dot (Miles, 18 Dec 2026: "smaller lines can have smaller asset
   *  icons"). */
  art?: true;
  /** A pill naming how many more assets the line carries past its icons
   *  (Miles, 12 Dec 2026); its sheet lists them. */
  more?: number;
}

export interface RailOneMapView {
  size: { w: number; h: number };
  /** The answer has a gap (`railGapLine`): no route is counted, so every
   *  route's words for a screen reader say ", not counted". */
  gap?: true;
  /** The bands' boxes, `dim` where not used. */
  zones: RailZone[];
  /** `raised`: the bands on the raised ground the Trove page's map uses
   *  (`--surface-raised`) in place of `--one-band`. */
  ground?: "raised";
  bands: RailOneBand[];
  /** The address's station (ui-jobs 1000), as Glasgow Central is drawn: an
   *  upright row of touching circles, one per route it sends (`idle` where
   *  the route is), a circle stemmed off the row's left (`stem`) for the
   *  routes out, and a small station joined to that by a dotted link
   *  (`annex`) for the routes out Rails does not count; its name left of
   *  the row's top circle (`label`); drawn and pressed as one station,
   *  centred on `at`. */
  /** `name`: in place of "This address", on a map drawn for no address
   *  (Aave's protocol map, ui-jobs 1027). `bar`: the address drawn as a
   *  bar like the protocol's, in its Facehash colour with the face at the
   *  top, its lines leaving the right edge at the circles' rows; no
   *  circles and no name are drawn (Aave, Miles 13 Dec 2026). */
  hub: {
    at: Pt;
    circles: { at: Pt; idle?: true }[];
    stem: Pt;
    annex?: Pt;
    label: Pt;
    name?: string;
    /** `px`: drawn no wider than this on screen at any zoom, its left
     *  edge kept (the Trove page's first view, Miles 14 Dec 2026). */
    bar?: {
      x: number;
      y: number;
      w: number;
      h: number;
      px?: number;
      /** Drawn as these pills in place of the whole bar, the face at each
       *  top, as the protocol bar's `segments`. */
      segments?: { y: number; h: number }[];
    };
    /** With `bar`: the station at the dotted link's far end drawn, as the
     *  circles' hub draws it. */
    annexDot?: true;
    /** No name beside the circles: no facehash, "This address", short
     *  address or protocol line, kept for a screen reader only (Miles,
     *  18 Dec 2026). */
    unnamed?: true;
  };
  /** The protocol's bar, upright where the address's lines enter the
   *  protocol: the card's sidebar in the protocol's hue, its mark at the
   *  top and the chain's at the foot (Aave, Miles 12 Dec 2026). */
  wall?: {
    box: { x: number; y: number; w: number; h: number };
    protocol: string;
    chainId: number;
    /** The bar cut into segments, one per market, the protocol's mark at
     *  each top; `chain`: the chain's mark at its foot; `bare`: neither
     *  (Aave's protocol map, Miles 13 Dec 2026). */
    segments?: { y: number; h: number; chain?: true; bare?: true }[];
    /** Drawn no wider than this on screen at any zoom, moved left by what
     *  the address's bar gives up, so the gap between them holds. */
    px?: number;
  };
  stations: RailOneStation[];
  tracks: RailOneTrack[];
  /** The flows; a trunk carries `bridges` where a flow crosses it. */
  lanes: RailOneLane[];
  parties: RailOneParty[];
  /** A setting and who sets it, one group after a station's name
   *  (ui-jobs 1000). */
  rates: RailOneRate[];
  counts: RailOneCount[];
  /** Assets' icons as stops on their lines. */
  icons?: RailOneIcon[];
  texts: RailOneText[];
  /** Where a third party set off an act on this address: a dot on its thin
   *  link, a lightning bolt over it (Compound V3's absorb, ui-jobs 998). */
  triggers?: RailOneTrigger[];
}

/** A trigger: its dot on the line at `at`, the bolt above; one press, its
 *  act's sheet. `label` says it in words. */
export interface RailOneTrigger {
  select: string;
  group: string | null;
  at: Pt;
  label: string;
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
 *  width. The largest is `max`, or twice the smallest where that is more.
 *  `limits` hold both inside a floor and a cap (the full map's set range,
 *  rails-ops standards/rail-map-shapes.md section 3); the fitted zoom
 *  stands where it is above the floor. */
export function railOneZoomBounds(
  map: { w: number; h: number },
  surface: { w: number; h: number },
  wide: boolean,
  spread: number,
  max: number,
  limits?: { min: number; max: number },
): { min: number; max: number } {
  const fit = wide ? Math.min(surface.w / map.w, surface.h / map.h) : (spread * surface.w) / map.w;
  if (!limits) return { min: fit, max: Math.max(max, fit * 2) };
  const min = Math.min(limits.max, Math.max(fit, limits.min));
  return { min, max: limits.max };
}

/** The point a selection centres on: a station's, a route's name pill or
 *  first point, a count's, a flow's middle, a party's dot, the hub. */
export function railOnePointOf(view: RailOneMapView, sel: string): Pt | null {
  const st = view.stations.find((x) => x.select === sel);
  if (st) return st.at;
  const t = view.tracks.find((x) => x.select === sel);
  if (t) return t.pill ?? t.points[0];
  const c = view.counts.find((x) => x.select === sel);
  if (c) return c.at;
  const i = view.icons?.find((x) => x.select === sel);
  if (i) return i.at;
  const l = view.lanes.find((x) => x.select === sel);
  if (l) return l.points[Math.floor(l.points.length / 2)];
  const p = view.parties.find((x) => `party:${x.id}` === sel);
  if (p) return p.at;
  const r = view.rates.find((x) => x.select === sel);
  if (r) return r.at;
  const b = view.bands.find((x) => x.party?.select === sel);
  if (b) return b.head;
  if (sel === "holder") return view.hub.at;
  return null;
}

/** A part's name from its selection where it draws none:
 *  "hit:from-redemptions:weth" → "From redemptions, WETH". A band of
 *  several reserves names its market in place of a symbol (`multi`,
 *  "Supply, Prime market"). A name the template gives in full (`whole`, a
 *  wheel's press) takes the market and no symbol. */
export function nameOf(view: RailOneMapView, sel: string, title?: string, whole?: boolean): string {
  const band = (w: string) => view.bands.find((b) => b.key === w);
  const all = sel.split(":").slice(1);
  const market = all.map((w) => band(w)?.multi).find(Boolean);
  const parts = all.filter((w) => !band(w)?.multi);
  const symbol = (w: string) => band(w)?.symbol;
  if (title) {
    const g = market ?? (whole ? undefined : parts.map(symbol).find(Boolean));
    return g ? `${title}, ${g}` : title;
  }
  const words = [...parts.map((w) => symbol(w) ?? w.replace(/-/g, " ")), ...(market ? [market] : [])].join(", ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What a chosen station or the address lights besides itself, as the Tube
 *  app does (ui-jobs 1000): every route and flow ending on one of its
 *  circles or serving it through a trunk or a wheel (`via`), a route's pip and number
 *  with it, the third parties' symbols after its name, and the stations, or
 *  the address's hub, at those lines' far ends. A chosen third party lights its station. A split
 *  route's rails (`of`) light with their flush stretch, chosen or lit; a sided stretch's
 *  strands (`<select>#<side>`) light with it, and a chosen rail its side's strand alone.
 *  The protocol's bar (`protocol`) lights every line running through it and
 *  the stations at their ends. Empty for any other selection. */
export function railOneLit(view: RailOneMapView, sel: string): Set<string> {
  const lit = new Set<string>();
  const party = view.parties.find((p) => `party:${p.id}` === sel);
  if (party) return new Set([party.station]);
  const rate = view.rates.find((r) => r.select === sel);
  if (rate) return new Set([rate.station]);
  for (const p of view.parties) if (p.station === sel) lit.add(`party:${p.id}`);
  for (const r of view.rates) if (r.station === sel) lit.add(r.select);
  // A split route's rails, with whatever lights its flush stretch, and
  // their icons.
  const rails = (out: Set<string>): Set<string> => {
    for (const t of view.tracks) if (t.of && (t.of === sel || out.has(t.of))) out.add(t.select);
    for (const i of view.icons ?? []) if (out.has(i.line)) out.add(i.select);
    out.delete(sel);
    return out;
  };
  const key = (p: Pt) => p.join(",");
  const hub = [
    view.hub.at,
    ...view.hub.circles.map((c) => c.at),
    view.hub.stem,
    ...(view.hub.annex ? [view.hub.annex] : []),
  ].map(key);
  const own =
    sel === "holder"
      ? new Set(hub)
      : new Set(
          view.stations
            .filter((x) => x.select === sel && x.shape !== "arrow")
            .flatMap((x) => (x.stops ?? [x.at]).map(key)),
        );
  // A sided stretch's strands (`sided`): both with the stretch, chosen or
  // lit; a chosen rail's side alone.
  const strands = (out: Set<string>): Set<string> => {
    const rail = view.tracks.find((t) => t.of && t.select === sel);
    for (const t of view.tracks)
      if (t.sided && t.strands)
        for (const s of t.strands)
          if (
            rail?.of === t.select ? rail.strands?.some((r) => r.side === s.side) : t.select === sel || out.has(t.select)
          )
            out.add(`${t.select}#${s.side}`);
    return out;
  };
  const ends = new Map<string, string[]>();
  for (const x of view.stations)
    if (x.shape !== "arrow")
      for (const p of x.stops ?? [x.at]) ends.set(key(p), [...(ends.get(key(p)) ?? []), x.select]);
  const lines = [
    ...view.tracks.map((t) => ({ select: t.select, points: t.points })),
    ...view.lanes.map((l) => ({ select: l.select, points: l.points })),
  ];
  // The protocol's bar: every line running through it, and the stations at
  // those lines' ends.
  const wall = sel === "protocol" ? view.wall?.box : undefined;
  if (wall) {
    for (const l of lines) {
      const through = l.points.slice(1).some(([bx, by], i) => {
        const [ax, ay] = l.points[i];
        return (
          ay === by &&
          by >= wall.y &&
          by <= wall.y + wall.h &&
          Math.min(ax, bx) <= wall.x &&
          Math.max(ax, bx) >= wall.x + wall.w
        );
      });
      if (!through) continue;
      lit.add(l.select);
      for (const p of [l.points[0], l.points[l.points.length - 1]]) for (const s of ends.get(key(p)) ?? []) lit.add(s);
    }
    for (const i of view.icons ?? []) if (lit.has(i.line)) lit.add(i.select);
    return strands(view.tracks.some((t) => t.of) ? rails(lit) : lit);
  }
  if (own.size === 0) return strands(view.tracks.some((t) => t.of) ? rails(lit) : lit);
  for (const h of hub) ends.set(h, [...(ends.get(h) ?? []), "holder"]);
  for (const l of lines) {
    const a = key(l.points[0]);
    const b = key(l.points[l.points.length - 1]);
    if (!own.has(a) && !own.has(b)) continue;
    lit.add(l.select);
    for (const far of [a, b]) if (!own.has(far)) for (const s of ends.get(far) ?? []) lit.add(s);
  }
  for (const l of [...view.lanes, ...view.tracks]) {
    if (l.via !== sel) continue;
    lit.add(l.select);
    for (const p of [l.points[0], l.points[l.points.length - 1]]) for (const s of ends.get(key(p)) ?? []) lit.add(s);
  }
  // The assets' icons on a lit line, with it.
  for (const i of view.icons ?? []) if (lit.has(i.line)) lit.add(i.select);
  lit.delete(sel);
  return strands(view.tracks.some((t) => t.of) ? rails(lit) : lit);
}

/** What a hover on `sel` rims as one unit: the part, and for a line the
 *  rest of what its press lights along it (`railOneLit`). A split route
 *  takes both rails, their icons and both strands of its flush stretches;
 *  a rail its icons and its side's strand of those stretches. A station,
 *  a party, a rate, the address or the protocol's bar is itself. */
export function railOneUnit(view: RailOneMapView, sel: string): Set<string> {
  const unit = new Set([sel]);
  if (![...view.tracks, ...view.lanes].some((l) => l.select === sel)) return unit;
  for (const s of railOneLit(view, sel)) unit.add(s);
  for (const i of view.icons ?? []) if (unit.has(i.line)) unit.add(i.select);
  return unit;
}

/** A band's centre, where its card moves the map. */
export const railOneBandCentre = (b: RailOneBand): Pt => [b.box.x + b.box.w / 2, b.box.y + b.box.h / 2];

/** A band builder's parts, drawn from x 0 and moved right by `dx` to give
 *  the address's row room left of the bands. In place. */
export function railOneShift(
  v: Pick<
    RailOneMapView,
    | "zones"
    | "bands"
    | "stations"
    | "tracks"
    | "lanes"
    | "parties"
    | "rates"
    | "counts"
    | "texts"
    | "triggers"
    | "icons"
  >,
  dx: number,
): void {
  const sx = (p: Pt): Pt => [p[0] + dx, p[1]];
  for (const i of v.icons ?? []) i.at = sx(i.at);
  for (const t of v.triggers ?? []) t.at = sx(t.at);
  for (const z of v.zones) z.box = { ...z.box, x: z.box.x + dx };
  for (const b of v.bands) {
    b.box = { ...b.box, x: b.box.x + dx };
    b.head = sx(b.head);
  }
  for (const st of v.stations) {
    st.at = sx(st.at);
    if (st.stops) st.stops = st.stops.map(sx);
    if (st.name) st.name = { ...st.name, at: sx(st.name.at) };
    if (st.labelAt) st.labelAt = sx(st.labelAt);
  }
  for (const t of v.tracks) {
    t.points = t.points.map(sx);
    if (t.name) t.name = { ...t.name, at: sx(t.name.at) };
    if (t.pill) t.pill = sx(t.pill);
    if (t.strandNames) t.strandNames = t.strandNames.map((n) => (n.at ? { ...n, at: sx(n.at) } : n));
  }
  for (const l of v.lanes) {
    l.points = l.points.map(sx);
    l.labelAt = sx(l.labelAt);
    if (l.bridges) l.bridges = l.bridges.map(sx);
  }
  for (const p of v.parties) p.at = sx(p.at);
  for (const r of v.rates) r.at = sx(r.at);
  for (const c of v.counts) c.at = sx(c.at);
  for (const t of v.texts) t.at = sx(t.at);
}

/** The address's row (ui-jobs 1000, Glasgow Central): a circle at `rx` for
 *  each route in `fan` (sorted top to bottom as their rows lie), touching,
 *  centred on the middle route's row so that one runs straight in. Each
 *  other route leaves its circle level to its own lane, `lane` apart, and
 *  turns with a `ch` chamfer to its row, the routes above turning up, the
 *  top one nearest the row, those below turning down, mirrored, so none
 *  crosses. A route `out` runs from its station to the row. Rewrites each
 *  route's points; returns the circles and the middle row. */
export function railOneFan(
  fan: RailOneTrack[],
  rx: number,
  out: (t: RailOneTrack) => boolean,
  fallbackY: number,
  lane = 14,
  ch = 10,
): { circles: { at: Pt; idle?: true }[]; ry: number } {
  const D = 2 * RAIL_ONE_STATION.r + RAIL_ONE_STATION.ring;
  const mid = Math.floor((fan.length - 1) / 2);
  const ry = fan[mid]?.points[0][1] ?? fallbackY;
  const circles = fan.map((t, i) => ({
    at: [rx, ry + (i - mid) * D] as Pt,
    ...(t.look === "idle" ? { idle: true as const } : {}),
  }));
  fan.forEach((t, i) => {
    const away = out(t);
    const [far, y] = away ? t.points[0] : t.points[t.points.length - 1];
    const ly = circles[i].at[1];
    const x = rx + 20 + lane * (i < mid ? i : fan.length - 1 - i);
    const sgn = y > ly ? 1 : -1;
    const path: Pt[] =
      i === mid
        ? [
            [rx, y],
            [far, y],
          ]
        : [
            [rx, ly],
            [x - ch, ly],
            [x, ly + sgn * ch],
            [x, y - sgn * ch],
            [x + ch, y],
            [far, y],
          ];
    t.points = away ? path.reverse() : path;
  });
  return { circles, ry };
}

/** The ways and joints, once the parts stand (ui-jobs 1000): a one-way
 *  flow's chevrons cut into its line in place of its arrowhead, except the
 *  flows in `outward`, whose value leaves the protocol; no way on a dashed
 *  act (unless it asks, `dashedWay`) or on a route, which moves value both ways; no arrowhead where a
 *  line ends on a station; and a flow meeting another at a right angle
 *  curving into it, as a line turns its corners. In place. */
export function railOneFinish(
  v: Pick<RailOneMapView, "zones" | "stations" | "tracks" | "lanes" | "counts" | "hub" | "icons">,
  outward: ReadonlySet<string> = new Set(),
): void {
  const { stations, lanes, tracks, hub } = v;
  const clear: Pt[] = [
    ...stations.flatMap((x) => x.stops ?? [x.at]),
    ...hub.circles.map((c) => c.at),
    ...v.counts.map((c) => c.at),
    ...(v.icons ?? []).map((i) => i.at),
    ...lanes.flatMap((l) => l.bridges ?? []),
  ];
  for (const l of lanes) {
    if (outward.has(l.id)) continue;
    // A dashed act ending on a station has no arrowhead (decision 0075
    // point 4).
    if (l.dashed) delete l.head;
    if (l.dashed && !l.dashedWay) continue;
    if (!(l.head || l.way === "one")) continue;
    l.chevrons = railOneChevrons(
      l.chevronLeg != null ? l.points.slice(l.chevronLeg - 1, l.chevronLeg + 1) : l.points,
      clear,
      v.zones,
    );
    if (l.chevrons.length) delete l.head;
  }
  const stops = new Set(
    [
      ...stations.filter((x) => x.shape !== "arrow").flatMap((x) => x.stops ?? [x.at]),
      ...hub.circles.map((c) => c.at),
    ].map((p) => p.join(",")),
  );
  for (const l of [...lanes, ...tracks])
    if (l.head && stops.has(l.points[l.points.length - 1].join(","))) delete l.head;
  railOneJoinCurves(lanes, [...stations.flatMap((x) => x.stops ?? [x.at]), hub.at, hub.stem]);
}
