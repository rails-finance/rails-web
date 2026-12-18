// The rail maps' tokens (rails-ops standards/rail-map-shapes.md section 7,
// step 1; ui-jobs 1072): every gap, step, stroke, radius, type size and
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
   *  last row, the band head's icon and name `head` under its top. */
  band: { gap: 24, row: 64, heading: 34, first: 64, foot: 26, head: 10 },
  /** Horizontal steps: a route's pip `pip` into its band, the station
   *  column `station` into it, a station's name ending `nameEnd` west of
   *  its node, a mechanic's turn `lane` past the one before, the first trunk
   *  `trunk` past the bands' east edge and each further one `trunkStep` on. */
  column: { pip: 26, station: 250, nameEnd: 78, lane: 40, trunk: 40, trunkStep: 50 },
  /** A route's crossing (standard section 3): its first icon's centre
   *  `first` from the bands' west edge (in the gap east of the protocol
   *  bar), each further icon `step` on, an icon `icon` wide; past `most`
   *  icons on a strand, the first `most - 1` and a "+N" pill `more` wide,
   *  its centre `morePast` past the last icon's. */
  crossing: { first: -9, step: 20, icon: 18, most: 3, more: 26, morePast: 24 },
  /** Two sides leave together, then split (standard section 3): a
   *  two-strand route leaves its station flush for `flush` west of the
   *  station column, bends over `bend` and runs to the wallet as one rail
   *  per side, the rails' edges `gap` apart. */
  split: { flush: 112, bend: 12, gap: 20 },
  /** A service line (standard section 3): a station's settings line on a
   *  row `row` under the station, meeting its node at 45 degrees; a
   *  dedicated line (Liquity's liquidation reserve) `row` under the band's
   *  last row; each line's name `label` under it. */
  service: { row: 26, label: 11 },
  /** Where an actor's line meets a station: a node `node` east of the one
   *  before, its tap's level run `tapRise` above the station's row per
   *  node. */
  tap: { node: 20, rise: 14 },
  /** The wallet: its circles' x, its routes' turns `lane` apart with a
   *  `chamfer`, the protocol bar `wall` wide standing `wallGap` west of the
   *  bands, the stem's circle `stem` west of the row. */
  hub: { x: 228, lane: 14, chamfer: 10, wall: 40, wallGap: 22, stem: 20 },
  /** A station's circle: its radius, ring, an interchange's connector, and
   *  how far a name stands off its centre. */
  station: { r: 5, ring: 2, link: 8, edge: 7 },
  /** Strokes: a strand and the step between strands, a flow, an actor's
   *  thin trunk and a service line, a cased act's line. */
  stroke: { strand: 4, strandStep: 4, flow: 5, thin: 2, cased: { w: 5, edge: 1.5, dash: "6 5" } },
  /** Arrowheads (length, half width) and a pip's tick. */
  head: { route: [10, 6], flow: [8, 5] },
  pip: { tick: 9 },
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
