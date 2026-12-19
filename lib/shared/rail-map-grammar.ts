// The rail maps' tokens (rails-ops standards/rail-map-shapes.md section 7,
// step 1): every gap, step, stroke, radius, type size and
// colour role a map draws with, set once. The shape layouts
// (lib/shared/rail-map/shapes/) read it. The values are seeded from the
// constants the existing one map draws with (RAIL_ONE_COMPACT,
// RAIL_ONE_STATION, RAIL_ONE_LINK_W, RAIL_STRAND in lib/shared/rail-map/;
// LANE_W, CASED, HEAD and the font triples in
// components/shared/rail-map/rail-one-drawing.tsx; the --one-* and --rail-*
// colours). The families drawn before the standard still read their own
// constants until each adopts its shape (standard section 7, step 5).
// Pure, and imports nothing.

/** A label's size: its base at zoom 1, the floor and cap it is held to. */
export interface RailMapType {
  base: number;
  floor: number;
  cap: number;
}

/** A colour role, light then dark. */
export interface RailMapColour {
  light: string;
  dark: string;
}

export const RAIL_MAP_GRAMMAR = {
  /** Vertical steps: bands one `bandGap` apart, a station row `row` under
   *  the one above it, a section's heading `heading` above its first band,
   *  a band's first row `first` under its top and its foot `foot` under its
   *  last row, the band head's icon and name `head` under its top; the
   *  CDP's Redeem row `redeem` above its first band. Set for room over
   *  compactness (standard section 3, set in stone). */
  band: { gap: 48, row: 120, heading: 44, first: 96, foot: 44, head: 10, redeem: 64 },
  /** Horizontal steps: a route's pip `pip` into its band, the station
   *  column `station` into it (the stretch from the crossing to the
   *  stations), a station's name ending `nameEnd` west of its node, a
   *  mechanic's turn `lane` past the one before, the first turn `out` past
   *  the position window's east edge, the first trunk `trunkStep` past the
   *  last turn and each further one `trunkStep` on (rule 9, packed west); a
   *  trunk runs `trunk` / 2 past the lowest band it serves. A station's
   *  mechanics leave it east `fan` apart, centred on its row. */
  column: { pip: 26, station: 282, nameEnd: 78, lane: 84, out: 24, trunk: 64, trunkStep: 84, fan: 44 },
  /** A route's crossing (standard section 3): its first icon's centre
   *  `first` from the bands' west edge (in the gap east of the protocol
   *  bar), each further icon `step` on, an icon `icon` wide; past `most`
   *  icons on a strand, the first `most - 1` and a "+N" pill `more` wide,
   *  its centre `morePast` past the last icon's. A route's name stands
   *  `name` past the room its icons can take. */
  crossing: { first: -9, step: 20, icon: 18, most: 3, more: 26, morePast: 24, name: 8 },
  /** Two sides leave together, then split (standard section 3): a
   *  two-strand route leaves its station flush for `flush` west of the
   *  station column, bends over `bend` into one rail per side, the rails'
   *  edges `gap` apart, and bends back to one two-strand line `join` east
   *  of the bands' west edge, which crosses the protocol bar to the
   *  wallet. Each rail's icon stands `icon` past the west bend's end. */
  split: { flush: 60, bend: 20, gap: 44, join: 16, icon: 18 },
  /** A service line (standard section 3): a station's settings line on a
   *  row `row` under the station, meeting its node at 45 degrees; a
   *  dedicated line (Liquity's liquidation reserve) `row` under the band's
   *  last row; each line's name `label` over it. */
  service: { row: 64, label: 11 },
  /** A wheel (standard section 3, the wheel): one station's hole `r` in
   *  radius, centred on the station column; an account's holdings a row
   *  `gap` apart inside one hoop, closer where more than two would span
   *  past `span`, farther where their names need the room at the zoom
   *  floor; each actor's line `tap` from the next where it comes down
   *  into the rim; the stubs east meeting the hole within `east` degrees
   *  either side of level. An isolated market's account draws as one where
   *  `lines` lines meet it, as many as meet Liquity's Troves. */
  wheel: { r: 22, gap: 80, span: 112, tap: 14, lines: 8, east: 50 },
  /** Where an actor's line meets a station: a node `node` east of the one
   *  before, its tap's level run `rise` above the station's row per node,
   *  room for its icons beside the next one's name. */
  tap: { node: 20, rise: 32 },
  /** The wallet (standard section 3, the wallet's drawing): an upright bar
   *  `wall` wide, its west edge at `x`, `barGap` west of the protocol bar
   *  (room for a third party's symbol, centred in the gap, at about 2.4
   *  times its width at the open zoom),
   *  which is as wide and stands `wallGap` west of the bands. Off the
   *  wallet bar's west side, the outside block: the line to other
   *  addresses `out` long, `foot` above the bars' foot, the dotted link to
   *  the places Rails does not count `outStep` above it. */
  hub: { x: 230, wall: 40, barGap: 26, wallGap: 22, out: 84, foot: 30, outStep: 34 },
  /** A position's window (standard section 3, the cut-outs; Miles, 18 Dec
   *  2026: "a single map cut-out shape ... a more postcard proportioned
   *  shape"): every window `w` by `h` (3:2), as narrow as the position's
   *  words and icons let it stand at the open zoom (Miles, 18 Dec 2026:
   *  "we can optimise space for sure"), its west edge `pad` west of the
   *  wallet bar, the position's station (or wheel) at `at` of its width,
   *  centred on the station's row (an account's middle). Its pills span the
   *  rows they serve, from `top` above the highest to `foot` under the
   *  lowest, `gap` between one pill and the next; a protocol pill under
   *  `mark` tall draws no mark. A line's name the window places (and a
   *  mechanic's flow's own) stands `caption` over the line (Miles, 19 Dec
   *  2026: "line names above the lines") and `inset` short of the turn it
   *  ends at; a name taken as `letter` a letter wide and `line` tall. */
  /** The full map's zoom range: never smaller than `min`, never larger than
   *  `max` (Miles, 18 Dec 2026: "stop the zoom from getting too small, so it
   *  fixes at a certain level of small and the same getting larger"). It
   *  opens at `open`, the scale of the Aave position page's map (its framed
   *  still at the widest column: 700 px over the 634 the market's frame
   *  spans; Miles, 18 Dec 2026: "open at that scale and fade the words"),
   *  and the line words show from `near`, just under it. */
  zoom: { min: 0.32, max: 1.6, open: 1.1, near: 1.09 },
  window: {
    w: 624,
    h: 416,
    at: 0.708,
    pad: 32,
    top: 36,
    foot: 32,
    gap: 12,
    mark: 56,
    caption: 9,
    inset: 6,
    letter: 6.5,
    line: 14,
  },
  /** A station's circle: its radius, ring, an interchange's connector, and
   *  how far a name stands off its centre. */
  station: { r: 5, ring: 2, link: 8, edge: 7 },
  /** Strokes: a strand and the step between strands, a flow, an actor's
   *  thin trunk and a service line, a cased act's line. */
  stroke: { strand: 4, strandStep: 4, flow: 5, thin: 2, cased: { w: 5, edge: 1.5, dash: "6 5" } },
  /** Arrowheads (length, half width) and a pip's tick. */
  head: { route: [10, 6], flow: [8, 5] },
  pip: { tick: 9 },
  /** A band's name as a watermark at its head (standard section 3, the
   *  band's ground and name): bold, in `ink` at `opacity` on each canvas,
   *  lighter than the Trove page's, so it reads at a glance
   *  and stays behind the lines. */
  watermark: { ink: "var(--foreground)", opacity: { light: 0.2, dark: 0.24 } },
  /** Label sizes, base / floor / cap. */
  type: {
    name: { base: 12, floor: 10, cap: 15 },
    caption: { base: 11, floor: 9, cap: 13 },
    caps: { base: 10, floor: 9, cap: 12 },
    holder: { base: 13, floor: 11, cap: 16 },
    count: { base: 11, floor: 10, cap: 13 },
  } satisfies Record<string, RailMapType>,
  /** Colour roles (standards/color-grammar.md, position axes; decision
   *  0075 points 3, 6 and 7). */
  colour: {
    collateral: { light: "#3B82F6", dark: "#60A5FA" },
    debt: { light: "#16A34A", dark: "#22C55E" },
    paidIn: { light: "#8B5CF6", dark: "#A78BFA" },
    service: { light: "#6B7280", dark: "#8B93A1" },
    caution: { light: "#EA580C", dark: "#FB923C" },
    critical: { light: "#FB2C36", dark: "#FB2C36" },
    party: { light: "var(--color-pink-700)", dark: "var(--color-pink-400)" },
    idle: { light: "#d5dae1", dark: "#353B47" },
    band: { light: "#F3F4F6", dark: "#1F2430" },
    bandIdle: { light: "#FAFAF9", dark: "#1A1E27" },
    ring: { light: "#2B303B", dark: "#0B0D12" },
    fill: { light: "#FFFFFF", dark: "#FFFFFF" },
  } satisfies Record<string, RailMapColour>,
} as const;
