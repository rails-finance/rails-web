// The Polaris rail map's fixed layout (ui-jobs 938): the same network for
// every address, as data. Two views: the overview (the address as a loop
// with junctions, the pETH, Markets, POLAR and Outside Polaris zones, and the
// cross-zone protocol flows) and one market map, a template every pAsset
// market fills with its names. A market is a row of RAIL_MARKETS; the
// overview stacks one card per row, so adding a market is a data change.
//
// Coordinates are SVG user units in each view's box (RAIL_VIEW_SIZE); the
// drawing (components/protocol/polaris/polaris-rail-map.tsx) scales the box
// to its frame and scrolls it sideways below that width. A track is a route
// of the address's (lib/polaris/rail-map.ts names them), from a junction on
// the loop to its station; a lane is a protocol flow between two stations.
// Paths are polylines whose corners the drawing rounds (`railPathD`).
//
// Pure, and imports nothing: scripts/test loads it directly.

export type RailMarketKey = string;

/** One pAsset market as the map names it. */
export interface RailMarket {
  key: RailMarketKey;
  /** The stablecoin: "USDp". */
  stable: string;
  /** The savings vault: "sUSDp". */
  vault: string;
  /** The market's line colour, light then dark (ui-jobs 944): its Peg swap,
   *  Borrow and Save & earn share it, as a tube line's stations do, and its
   *  card and stretch on the overview take it. `ink` is the light canvas's
   *  text in it where the line colour reads too pale as text. */
  colour: RailInk;
}

/** A colour, light then dark. `ink` is its shade on the light canvas for
 *  text, thin borders and the faded and not-counted strokes, where the line
 *  colour reads too pale (at least 4.5:1 there); `cased` gives a pale line a
 *  casing in that shade on the light canvas, so a used line reaches 3:1.
 *  Each dark value reads at 4.5:1 on the dark canvas. */
export interface RailInk {
  light: string;
  dark: string;
  ink?: string;
  cased?: boolean;
}

/** The markets, in the overview's order (asset-catalog POLARIS_MARKETS). */
export const RAIL_MARKETS: readonly RailMarket[] = [
  // Piccadilly blue, lighter on the dark canvas.
  { key: "usdp", stable: "USDp", vault: "sUSDp", colour: { light: "#003688", dark: "#5C85E0" } },
  // London Overground orange, cased on the light canvas, where it reads
  // under 3:1; its text a deeper orange there, lighter on the dark canvas.
  {
    key: "goldp",
    stable: "GOLDp",
    vault: "sGOLDp",
    colour: { light: "#EE7C0E", dark: "#F28C28", ink: "#C2410C", cased: true },
  },
];

/** The route kinds. A market route's id is `<kind>:<market>`. */
export type RailRouteKind =
  | "bootstrap"
  | "mint-burn"
  | "floor-loan"
  | "splitter"
  | "svpeth"
  | "peg-swap"
  | "borrow"
  | "save-earn"
  | "convert"
  | "lock"
  | "other-addresses"
  | "pools"
  | "dex-swaps";

export const RAIL_MARKET_ROUTES = ["peg-swap", "borrow", "save-earn"] as const satisfies readonly RailRouteKind[];

/** The colour family a route is drawn in (the key's swatches). */
/** A route's line colour: a fixed line's name, or `market:<key>`, the
 *  market's own (RailMarket.colour). */
export type RailColour = "bootstrap" | "mint" | "floor" | "split" | "convert" | "outside" | `market:${RailMarketKey}`;

/** The fixed lines' colours (ui-jobs 944, London Underground lines): Mint &
 *  burn Central red, Split & vault Victoria blue, Floor Loan District green,
 *  Convert & lock Metropolitan magenta, Bootstrap Waterloo & City turquoise,
 *  Outside Polaris Jubilee grey; the address's loop Elizabeth purple, apart
 *  from Piccadilly's USDp. Each lighter on the dark canvas where it needs to
 *  read there. scripts/test/polaris-rail-map.test.mjs checks the contrast of
 *  each against the canvases it sits on (RAIL_CANVAS). */
export const RAIL_LINE_COLOURS: Record<Exclude<RailColour, `market:${string}`> | "loop", RailInk> = {
  mint: { light: "#DC241F", dark: "#F0504B" },
  split: { light: "#0098D4", dark: "#33B5E8", ink: "#00729F" },
  floor: { light: "#00782A", dark: "#2FAE5C" },
  convert: { light: "#9B0056", dark: "#E36AA5" },
  bootstrap: { light: "#95CDBA", dark: "#95CDBA", ink: "#2F7A62", cased: true },
  // A darker Jubilee on the light canvas, apart from the idle grey.
  outside: { light: "#7C8287", dark: "#A0A5A9", ink: "#5F6468" },
  loop: { light: "#6950A1", dark: "#9C85D9" },
};

/** The surfaces the map draws on, light then dark: the panel (raised) and
 *  a zone's band (globals.css --surface-raised, --surface-band). */
export const RAIL_CANVAS = { light: ["#FFFFFF", "#FCFBF9"], dark: ["#151921", "#1A1E29"] } as const;

/** A route's colour: a market route takes its market's. */
export function railRouteColour(kind: RailRouteKind, market: RailMarketKey | null): RailColour {
  switch (kind) {
    case "bootstrap":
      return "bootstrap";
    case "mint-burn":
      return "mint";
    case "floor-loan":
      return "floor";
    case "splitter":
    case "svpeth":
      return "split";
    case "peg-swap":
    case "borrow":
    case "save-earn":
      return `market:${market ?? ""}`;
    case "convert":
    case "lock":
      return "convert";
    case "other-addresses":
    case "pools":
    case "dex-swaps":
      return "outside";
  }
}

/** The key's swatches for a view: the fixed lines, and each market by name
 *  in its colour; a market's map, that market's line alone. */
export function railKeySwatches(market: RailMarketKey | null): { colour: RailColour; name: string }[] {
  const markets = RAIL_MARKETS.filter((m) => market == null || m.key === market).map((m) => ({
    colour: `market:${m.key}` as RailColour,
    name: `${m.stable} market`,
  }));
  if (market) return markets;
  return [
    { colour: "bootstrap", name: "Bootstrap" },
    { colour: "mint", name: "Mint & burn" },
    { colour: "floor", name: "Floor Loan" },
    { colour: "split", name: "Split & vault" },
    ...markets,
    { colour: "convert", name: "Convert & lock" },
    { colour: "outside", name: "Outside Polaris" },
  ];
}

export type Pt = readonly [number, number];

export const RAIL_VIEW_SIZE = {
  overview: { w: 1000, h: 650 },
  market: { w: 1000, h: 470 },
} as const;

/** A station: a place a route reaches. `shape` "dot" is a small ring,
 *  "pill" a rounded box with its name inside (a shared pool, a router). */
export interface RailStation {
  id: string;
  at: Pt;
  shape: "dot" | "pill";
  /** The pill's width (its height is 28). */
  w?: number;
  /** The name, and where it sits: its anchor point and alignment. */
  label: string;
  labelAt?: Pt;
  anchor?: "start" | "middle" | "end";
  /** Words beside the name, muted ("(from the reserve)"). */
  aside?: string;
  /** A muted note under the station, one entry per line. */
  note?: string[];
  noteAt?: Pt;
  noteAnchor?: "start" | "middle" | "end";
  /** A protocol flow's router: drawn in the lanes' colour. */
  router?: true;
}

/** One stretch of a route's line. `pill`: where its count sits. */
export interface RailTrack {
  route: string;
  points: Pt[];
  pill?: Pt;
  /** Where its junction on the loop is (the overview's first point). */
  junction?: Pt;
  /** A route's name over its track (the market map's). */
  name?: { text: string; at: Pt };
  /** Muted words under a stretch ("direct to the Earn Pool"). */
  caption?: { text: string; at: Pt };
}

/** One protocol flow. `way`: "one", value moves one way only, a head at
 *  its end; "two", an exchange (the Fee router's burn and rebuy on the
 *  curve, the PSM's pETH shared by every CDP), value moves both ways and
 *  the line carries no head, as the address's routes do. */
export interface RailLane {
  id: string;
  points: Pt[];
  way: "one" | "two";
  label: string;
  labelAt: Pt;
  anchor?: "start" | "middle" | "end";
}

/** A tag at the frame's edge where a flow leaves the view (market map). */
export interface RailEdgeTag {
  id: string;
  text: string;
  at: Pt;
  w: number;
}

export interface RailZone {
  id: string;
  label: string;
  /** The zone's box, or none (Outside Polaris has only its label). */
  box?: { x: number; y: number; w: number; h: number };
  labelAt: Pt;
  anchor?: "start" | "end";
}

/** A market card on the overview: its box and its routes' chips. */
export interface RailCard {
  market: RailMarketKey;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RailView {
  zones: RailZone[];
  /** The loop: its centre and radius; `dot` the address's mark at its
   *  centre and the words under it (absent on the market map, whose loop is
   *  seen from the edge). */
  loop: {
    c: Pt;
    r: number;
    dot?: { at: Pt; r: number };
    label: { text: string[]; at: Pt; anchor?: "start" | "middle" };
  };
  stations: RailStation[];
  tracks: RailTrack[];
  lanes: RailLane[];
  cards: RailCard[];
  tags: RailEdgeTag[];
  /** Which station each route reaches (its pop-up's place). */
  routeStations: Record<string, string[]>;
}

// ── The overview ────────────────────────────────────────────────────────────

const LOOP_C: Pt = [330, 370];
const LOOP_R = 92;

/** A point on the loop's circle at x, above (-1) or below (+1) its centre. */
const onLoopX = (x: number, side: -1 | 1): Pt => [
  x,
  Math.round((LOOP_C[1] + side * Math.sqrt(LOOP_R ** 2 - (x - LOOP_C[0]) ** 2)) * 10) / 10,
];
/** A point on the loop's circle at y, left (-1) or right (+1) of its centre. */
const onLoopY = (y: number, side: -1 | 1): Pt => [
  Math.round((LOOP_C[0] + side * Math.sqrt(LOOP_R ** 2 - (y - LOOP_C[1]) ** 2)) * 10) / 10,
  y,
];

const CARD = { x: 566, y0: 300, w: 390, h: 86, step: 98 } as const;
const marketsBottom = CARD.y0 + RAIL_MARKETS.length * CARD.step + 8;

function overviewView(): RailView {
  const cards: RailCard[] = RAIL_MARKETS.map((m, i) => ({
    market: m.key,
    x: CARD.x,
    y: CARD.y0 + i * CARD.step,
    w: CARD.w,
    h: CARD.h,
  }));
  const polarY = marketsBottom + 76;
  const marketTracks: RailTrack[] = cards.map((c) => {
    const y = c.y + c.h / 2;
    const j = onLoopY(y, 1);
    return { route: `markets:${c.market}`, points: [j, [c.x, y]], junction: j };
  });
  // The pETH spokes rise from the top of the loop, nested so none crosses.
  const spoke = (route: string, x: number, y: number, to: number, pillX = 440): RailTrack => {
    const j = onLoopX(x, -1);
    return { route, points: [j, [x, y], [to, y]], junction: j, pill: [pillX, y] };
  };
  return {
    zones: [
      { id: "peth", label: "pETH", box: { x: 262, y: 12, w: 700, h: 224 }, labelAt: [950, 32], anchor: "end" },
      {
        id: "markets",
        label: "Markets",
        box: { x: 556, y: 270, w: 406, h: marketsBottom - 270 },
        // At the zone's right: a used route's pill rests on the first
        // card's top border, at its left (ui-jobs 944).
        labelAt: [950, 290],
        anchor: "end",
      },
      {
        id: "polar",
        label: "POLAR",
        box: { x: 400, y: polarY - 44, w: 562, h: 92 },
        labelAt: [950, polarY - 24],
        anchor: "end",
      },
      { id: "outside", label: "Outside Polaris", labelAt: [0, 286] },
    ],
    loop: {
      c: LOOP_C,
      r: LOOP_R,
      dot: { at: [330, 358], r: 18 },
      label: { text: ["This address"], at: [330, 396] },
    },
    stations: [
      { id: "bootstrap", at: [560, 40], shape: "dot", label: "Bootstrap", labelAt: [576, 44] },
      { id: "curve", at: [560, 85], shape: "dot", label: "Bonding curve", labelAt: [576, 73] },
      {
        id: "floor-loan",
        at: [560, 130],
        shape: "dot",
        label: "Floor Loan",
        labelAt: [576, 134],
        aside: "(from the reserve)",
      },
      { id: "splitter", at: [560, 175], shape: "dot", label: "Splitter", labelAt: [560, 160], anchor: "middle" },
      {
        id: "svpeth",
        at: [760, 175],
        shape: "dot",
        label: "svpETH vault",
        labelAt: [760, 160],
        anchor: "middle",
        note: ["lends on Morpho ▸"],
        noteAt: [774, 200],
        noteAnchor: "start",
      },
      { id: "fee-router", at: [910, 175], shape: "pill", w: 96, label: "Fee router", router: true },
      { id: "polar", at: [510, polarY], shape: "dot", label: "POLAR", labelAt: [510, polarY - 16], anchor: "middle" },
      {
        id: "vepolar",
        at: [640, polarY],
        shape: "dot",
        label: "vePOLAR",
        labelAt: [640, polarY - 16],
        anchor: "middle",
      },
      {
        id: "other-addresses",
        at: [128, 320],
        shape: "dot",
        label: "Other addresses",
        labelAt: [114, 324],
        anchor: "end",
      },
      { id: "pools", at: [128, 370], shape: "dot", label: "Liquidity pools", labelAt: [114, 374], anchor: "end" },
      { id: "dex-swaps", at: [128, 420], shape: "dot", label: "DEX swaps", labelAt: [114, 424], anchor: "end" },
    ],
    tracks: [
      spoke("bootstrap", 280, 40, 551),
      spoke("mint-burn", 305, 85, 551),
      spoke("floor-loan", 330, 130, 551),
      spoke("splitter", 355, 175, 551),
      // Direct into the vault: under the splitter's spoke, then up into it.
      {
        route: "svpeth",
        points: [onLoopX(380, -1), [380, 214], [760, 214], [760, 184]],
        junction: onLoopX(380, -1),
        pill: [560, 214],
      },
      // Through the Zap router: on from the splitter into the vault.
      {
        route: "svpeth:zap",
        points: [
          [569, 175],
          [751, 175],
        ],
        // The svpETH route's pill where every one of its transactions came
        // through the Zap router.
        pill: [660, 175],
      },
      ...marketTracks,
      {
        route: "convert",
        points: [onLoopX(330, 1), [330, polarY], [501, polarY]],
        junction: onLoopX(330, 1),
        pill: [418, polarY],
      },
      {
        route: "lock",
        points: [
          [519, polarY],
          [631, polarY],
        ],
        pill: [575, polarY],
      },
      ...(["other-addresses", "pools", "dex-swaps"] as const).map((route, i): RailTrack => {
        const y = 320 + i * 50;
        const j = onLoopY(y, -1);
        return { route, points: [j, [137, y]], junction: j, pill: [192, y] };
      }),
    ],
    lanes: [
      {
        id: "fees",
        points: [
          [569, 85],
          [930, 85],
          [930, 161],
        ],
        way: "one",
        label: "trade & loan fees",
        labelAt: [700, 79],
      },
      {
        id: "burn-rebuy",
        // Out of the Fee router's top and up into the curve station's
        // bottom, under the fees lane.
        points: [
          [888, 161],
          [888, 110],
          [560, 110],
          [560, 94],
        ],
        way: "two",
        label: "burn & rebuy",
        labelAt: [700, 104],
      },
      {
        id: "rewards-svpeth",
        points: [
          [862, 175],
          [771, 175],
        ],
        way: "one",
        label: "rewards",
        labelAt: [832, 168],
        anchor: "middle",
      },
      {
        id: "rewards-cdps",
        points: [
          [910, 189],
          [910, 270],
        ],
        way: "one",
        label: "rewards to CDPs",
        labelAt: [902, 246],
        anchor: "end",
      },
      {
        id: "interest-vepolar",
        points: [
          [950, marketsBottom],
          [950, polarY],
          [651, polarY],
        ],
        way: "one",
        label: "25% of interest",
        labelAt: [820, polarY - 8],
        anchor: "middle",
      },
      {
        id: "triggers-burn",
        points: [
          [510, polarY + 9],
          [510, polarY + 30],
          [982, polarY + 30],
          [982, 175],
          [960, 175],
        ],
        way: "one",
        label: "triggers burn & rebuy",
        labelAt: [720, polarY + 24],
        anchor: "middle",
      },
    ],
    cards,
    tags: [],
    routeStations: {
      bootstrap: ["bootstrap"],
      "mint-burn": ["curve"],
      "floor-loan": ["floor-loan"],
      splitter: ["splitter"],
      svpeth: ["svpeth"],
      convert: ["polar"],
      lock: ["vepolar"],
      "other-addresses": ["other-addresses"],
      pools: ["pools"],
      "dex-swaps": ["dex-swaps"],
    },
  };
}

// ── The market map, one template for every market ───────────────────────────

const ARC_C: Pt = [-230, 250];
const ARC_R = 300;
const onArc = (y: number): Pt => [Math.round((ARC_C[0] + Math.sqrt(ARC_R ** 2 - (y - ARC_C[1]) ** 2)) * 10) / 10, y];

function marketView(m: RailMarket): RailView {
  const peg = onArc(110);
  const borrow = onArc(240);
  const save = onArc(370);
  return {
    zones: [
      {
        id: "market",
        label: `${m.stable} market`,
        box: { x: 150, y: 52, w: 812, h: 396 },
        labelAt: [950, 72],
        anchor: "end",
      },
    ],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, 236], anchor: "start" } },
    stations: [
      {
        id: "psm",
        at: [330, 110],
        shape: "dot",
        label: `${m.stable} PSM`,
        labelAt: [330, 136],
        anchor: "middle",
        note: ["each swap moves the base rate"],
        noteAt: [330, 152],
        noteAnchor: "middle",
      },
      {
        id: "cdps",
        at: [620, 240],
        shape: "pill",
        w: 160,
        label: `${m.stable} CDPs`,
        note: ["safety rate", "credited back"],
        noteAt: [620, 272],
        noteAnchor: "middle",
      },
      {
        id: "vault",
        at: [330, 370],
        shape: "dot",
        label: `${m.vault} vault`,
        labelAt: [330, 354],
        anchor: "middle",
        note: ["10% fee to the Fee router"],
        noteAt: [284, 394],
        noteAnchor: "start",
      },
      { id: "earn-pool", at: [620, 370], shape: "pill", w: 160, label: "Earn Pool" },
      { id: "interest-router", at: [795, 309], shape: "pill", w: 110, label: "Interest router", router: true },
    ],
    tracks: [
      {
        route: `peg-swap:${m.key}`,
        points: [peg, [321, 110]],
        junction: peg,
        pill: [205, 110],
        name: { text: "Peg swap", at: [160, 96] },
      },
      {
        route: `borrow:${m.key}`,
        points: [borrow, [540, 240]],
        junction: borrow,
        pill: [205, 240],
        name: { text: "Borrow", at: [160, 226] },
      },
      {
        route: `save-earn:${m.key}`,
        points: [save, [321, 370]],
        junction: save,
        pill: [205, 370],
        name: { text: "Save & earn", at: [160, 356] },
      },
      {
        route: `save-earn:${m.key}`,
        points: [
          [339, 370],
          [540, 370],
        ],
      },
      // Direct to the Earn Pool, round the vault.
      {
        route: `save-earn:${m.key}`,
        points: [
          [262, 370],
          [262, 418],
          [620, 418],
          [620, 384],
        ],
        caption: { text: "direct to the Earn Pool", at: [300, 436] },
      },
    ],
    lanes: [
      {
        id: "psm-cdps",
        points: [
          [339, 110],
          [600, 110],
          [600, 226],
        ],
        way: "two",
        label: "shared by all CDPs",
        labelAt: [420, 102],
      },
      {
        id: "reward-peth",
        points: [
          [740, 36],
          [740, 240],
          [702, 240],
        ],
        way: "one",
        label: "reward pETH",
        labelAt: [748, 150],
      },
      {
        id: "base-interest",
        points: [
          [690, 254],
          [690, 309],
          [738, 309],
        ],
        way: "one",
        label: "base interest",
        labelAt: [698, 288],
      },
      {
        id: "interest-75",
        points: [
          [820, 323],
          [820, 370],
          [702, 370],
        ],
        way: "one",
        label: "75%",
        labelAt: [760, 362],
        anchor: "middle",
      },
      {
        id: "interest-25",
        points: [
          [851, 309],
          [898, 309],
        ],
        way: "one",
        label: "25%",
        labelAt: [874, 300],
        anchor: "middle",
      },
      {
        id: "liquidations",
        points: [
          [552, 254],
          [552, 354],
        ],
        way: "one",
        label: "liquidations",
        labelAt: [544, 314],
        anchor: "end",
      },
    ],
    cards: [],
    tags: [
      { id: "from-fee-router", text: "◂ from the Fee router", at: [668, 14], w: 144 },
      { id: "to-vepolar", text: "vePOLAR ▸", at: [900, 298], w: 80 },
    ],
    routeStations: {
      [`peg-swap:${m.key}`]: ["psm"],
      [`borrow:${m.key}`]: ["cdps"],
      [`save-earn:${m.key}`]: ["vault", "earn-pool"],
    },
  };
}

/** The view for `market` (a key of RAIL_MARKETS), or the overview. */
export function railView(market: RailMarketKey | null): RailView {
  const m = market ? RAIL_MARKETS.find((x) => x.key === market) : undefined;
  return m ? marketView(m) : overviewView();
}

/** The market a `?market=` value names, or null. */
export const railMarketFromParam = (raw: string | null | undefined): RailMarketKey | null =>
  raw != null && RAIL_MARKETS.some((m) => m.key === raw) ? raw : null;

/** A polyline as an SVG path, its corners rounded by `r` (shortened where a
 *  stretch is too short to take the whole radius). */
export function railPathD(points: readonly Pt[], r = 14): string {
  if (points.length === 0) return "";
  const f = (n: number) => Math.round(n * 10) / 10;
  let d = `M ${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i];
    if (i === points.length - 1) {
      d += ` L ${f(x)} ${f(y)}`;
      break;
    }
    const [px, py] = points[i - 1];
    const [nx, ny] = points[i + 1];
    const lin = Math.hypot(x - px, y - py);
    const lout = Math.hypot(nx - x, ny - y);
    const k = Math.min(r, lin / 2, lout / 2);
    const ax = x - ((x - px) / lin) * k;
    const ay = y - ((y - py) / lin) * k;
    const bx = x + ((nx - x) / lout) * k;
    const by = y + ((ny - y) / lout) * k;
    d += ` L ${f(ax)} ${f(ay)} Q ${f(x)} ${f(y)} ${f(bx)} ${f(by)}`;
  }
  return d;
}

/** About how wide a market card's chip runs at 11px, with its padding: 6.2
 *  units a character, above the widest measured on localhost (4.96 a
 *  character, semibold: "Peg swap · 12 tx · 3 via Zap router" ran 171.4). */
export const railChipWidth = (text: string): number => Math.round(text.length * 6.2 + 14);

/** A market card's chips start this far in, with this gap between them. */
export const RAIL_CHIP_INSET = 14;
export const RAIL_CHIP_GAP = 6;
/** The top of a card's row of chips: the routes not used, by name; a used
 *  route's pill rests on the card's top border (ui-jobs 944). */
export const RAIL_CHIP_TOP = 41;
export const RAIL_CHIP_STEP = 24;

/** Where each chip of a card sits: in order along a row, a chip that would
 *  run past the card's inner width starting the next row. */
export function railChipPlaces(texts: string[], cardW: number): { x: number; row: number; w: number }[] {
  const inner = cardW - RAIL_CHIP_INSET * 2;
  let x = 0;
  let row = 0;
  return texts.map((t) => {
    const w = railChipWidth(t);
    if (x > 0 && x + w > inner) {
      row += 1;
      x = 0;
    }
    const at = { x: RAIL_CHIP_INSET + x, row, w };
    x += w + RAIL_CHIP_GAP;
    return at;
  });
}

/** Where a card's used routes' pills sit on its top border, from 18 in, 8
 *  apart: the x of each that fits before the corner, in order; the rest
 *  (null) go inside, after the chips (ui-jobs 944). */
export function railBorderPlaces(texts: string[], cardW: number): (number | null)[] {
  let x = 18;
  let full = false;
  return texts.map((t) => {
    const w = railPillWidth(t);
    if (full || x + w > cardW - 16) {
      full = true;
      return null;
    }
    const at = x;
    x += w + 8;
    return at;
  });
}

/** About how wide a pill's words run at 11.5px, semibold, with its padding. */
export const railPillWidth = (text: string): number => Math.round(text.length * 6.5 + 18);
