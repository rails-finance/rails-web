// The Polaris rail map's layout (ui-jobs 938, 948): the same network for
// every address, as data. Two views: the overview (the address as a loop;
// pETH above, its spokes from the loop's top; one bundle per market, its
// Peg swap, Borrow and Save & earn to the market's PSM, CDPs and vault, the
// markets with no counted use gathered into one stub; the Fee router's
// rewards down a trunk into each market's CDPs, and each market's 25% of
// interest out to a trunk down to vePOLAR; POLAR below; the routes out of
// Polaris on the left) and one market map, a template every pAsset market
// fills with its names. A market is a row of RAIL_MARKETS, so adding one is
// a data change.
//
// Coordinates are SVG user units in each view's box (RAIL_VIEW_SIZE); the
// drawing (components/shared/rail-map/rail-map.tsx) scales the box
// to its frame and scrolls it sideways below that width. A track is a route
// of the address's (lib/polaris/rail-map.ts names them), from a junction on
// the loop to its station; a lane is a protocol flow between two stations.
// Paths are polylines whose corners the drawing rounds (`railPathD`).
//
// The shapes and the geometry every family shares live in lib/shared/rail-map
// (ui-jobs 875); this module re-exports the names its tests and callers read.
// Pure, and imports nothing through `@/`: scripts/test loads it directly.

import type { Pt, RailInk, RailLane, RailTrack, RailView, RailViewState } from "../shared/rail-map/types";
import {
  RAIL_VIEW_STATE_NONE,
  railGroupLeft,
  railOnCircleX,
  railOverview,
  railShadeColour,
} from "../shared/rail-map/layout";

export type { RailInk } from "../shared/rail-map/types";

export type RailMarketKey = string;

/** One pAsset market as the map names it. */
export interface RailMarket {
  key: RailMarketKey;
  /** The stablecoin: "USDp". */
  stable: string;
  /** The savings vault: "sUSDp". */
  vault: string;
  /** The market's line colour, light then dark (ui-jobs 944, 948): its Peg
   *  swap's, its Borrow and Save & earn lighter shades of it (railShades).
   *  `ink` is the light canvas's text in it where the line colour reads too
   *  pale as text. */
  colour: RailInk;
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

/** A route's line colour: a fixed line's name, or `market:<key>`, the
 *  market's own (RailMarket.colour). */
export type RailColour = "bootstrap" | "mint" | "floor" | "split" | "convert" | "outside" | `market:${RailMarketKey}`;

/** The fixed lines' colours (ui-jobs 944, London Underground lines): Mint &
 *  burn Central red, Split & vault Victoria blue, Floor Loan District green,
 *  Convert & lock Metropolitan magenta, Bootstrap Waterloo & City turquoise,
 *  Outside Polaris Jubilee grey; the loop is the shared neutral ink. Each
 *  lighter on the dark canvas where it needs to read there. scripts/test/polaris-rail-map.test.mjs checks the contrast of
 *  each against the canvases it sits on (RAIL_CANVAS). */
export const RAIL_LINE_COLOURS: Record<Exclude<RailColour, `market:${string}`>, RailInk> = {
  mint: { light: "#DC241F", dark: "#F0504B" },
  split: { light: "#0098D4", dark: "#33B5E8", ink: "#00729F" },
  floor: { light: "#00782A", dark: "#2FAE5C" },
  convert: { light: "#9B0056", dark: "#E36AA5" },
  bootstrap: { light: "#95CDBA", dark: "#95CDBA", ink: "#2F7A62", cased: true },
  // A darker Jubilee on the light canvas, apart from the idle grey.
  outside: { light: "#5F6468", dark: "#A0A5A9", ink: "#5F6468" },
};

/** A route's colour: a market route takes its market's shade for its place
 *  in the bundle, the same in every view. */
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
      return railShadeColour(market ?? "", RAIL_MARKET_ROUTES.indexOf(kind)) as RailColour;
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
export function railKeySwatches(
  market: RailMarketKey | null,
): { colour: RailColour; name: string; stack?: RailColour[] }[] {
  const markets = RAIL_MARKETS.filter((m) => market == null || m.key === market).map((m) => ({
    colour: `market:${m.key}` as RailColour,
    name: `${m.stable}: Peg swap, Borrow, Save & earn`,
    stack: RAIL_MARKET_ROUTES.map((_, i) => railShadeColour(m.key, i) as RailColour),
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

/** The market map's box (the overview's grows with its bundles). */
export const RAIL_VIEW_SIZE = { market: { w: 1000, h: 500 } } as const;

/** The Swap router parks in a view's bottom-left corner (ui-jobs 955), its
 *  capsule's left end this far in and its middle this far up. */
const ROUTER_PARK_X = 16;
const ROUTER_PARK_UP = 30;

/** Each market route's station on the overview. */
const MARKET_STATION: Record<(typeof RAIL_MARKET_ROUTES)[number], string> = {
  "peg-swap": "psm",
  borrow: "cdps",
  "save-earn": "vault",
};
const MARKET_ROUTE_NAME: Record<(typeof RAIL_MARKET_ROUTES)[number], string> = {
  "peg-swap": "Peg swap",
  borrow: "Borrow",
  "save-earn": "Save & earn",
};

// ── The overview ────────────────────────────────────────────────────────────

/** The pETH zone's spokes and stations were drawn for a loop at x 330;
 *  they move with it. */
const PETH_LOOP_X = 330;

function overviewView(state: RailViewState): RailView {
  const market = (k: string) => RAIL_MARKETS.find((m) => m.key === k)!;
  const base = railOverview({
    groups: RAIL_MARKETS.map((m) => ({ key: m.key, short: m.stable })),
    routes: RAIL_MARKET_ROUTES.map((kind) => ({ kind, name: MARKET_ROUTE_NAME[kind] })),
    station: (g, kind) => {
      const m = market(g);
      const id = MARKET_STATION[kind as keyof typeof MARKET_STATION];
      return {
        id: `${id}:${g}`,
        label: id === "psm" ? `${m.stable} PSM` : id === "cdps" ? `${m.stable} CDPs` : `${m.vault} vault`,
      };
    },
    noun: { one: "market", many: "markets" },
    state,
    loopX: PETH_LOOP_X,
    loopR: 100,
    top: 270,
    // The svpETH spoke turns level at 214, above the loop.
    loopTop: 228,
    minStationX: 600,
    outside: [
      { route: "other-addresses", name: "Other addresses", leaves: true },
      { route: "pools", name: "Liquidity pools", leaves: true },
      { route: "dex-swaps", name: "DEX swaps", leaves: true },
    ],
  });
  const { loop, stationX: S0, stationEnd: E, rows, stub } = base;
  const [cx, cy] = loop.c;
  const dx = cx - PETH_LOOP_X;
  const X = (x: number) => x + dx;
  const onLoopX = (x: number, side: -1 | 1): Pt => railOnCircleX(loop.c, loop.r, x, side);
  // The pETH spokes rise from the top of the loop, nested so none crosses.
  const spoke = (route: string, off: number, y: number): RailTrack => {
    const j = onLoopX(cx + off, -1);
    return { route, points: [j, [cx + off, y], [X(551), y]], junction: j, pill: [X(440), y] };
  };
  const polarY = base.bottom + 76;
  const polarX = S0 + 10;
  const vepolarX = polarX + 130;
  const feeX = X(910);
  const trunkX = Math.max(E + 56, feeX);
  const tx25 = Math.max(E + 160, trunkX + 120);
  const triggersX = Math.max(tx25, feeX + 48) + 40;
  const cdps = rows.map((r) => ({ key: r.group, y: r.ys[1], ym: (r.ys[1] + r.ys[2]) / 2 }));
  const shut = stub && !stub.open ? stub : null;
  const lastEnd = Math.max(300, ...cdps.map((r) => r.y), ...(shut ? [shut.at[1]] : []));
  const ym0 = cdps.length ? cdps[0].ym : polarY - 60;
  const lanes: RailLane[] = [
    {
      id: "fees",
      points: [
        [X(569), 85],
        [X(930), 85],
        [X(930), 161],
      ],
      way: "one",
      label: "trade & loan fees",
      labelAt: [X(700), 79],
    },
    {
      id: "burn-rebuy",
      // Out of the Fee router's top and up into the curve station's
      // bottom, under the fees lane.
      points: [
        [X(888), 161],
        [X(888), 110],
        [X(560), 110],
        [X(560), 94],
      ],
      way: "two",
      label: "burn & rebuy",
      labelAt: [X(700), 104],
    },
    {
      id: "rewards-svpeth",
      points: [
        [X(862), 175],
        [X(771), 175],
      ],
      way: "one",
      label: "rewards",
      labelAt: [X(832), 168],
      anchor: "middle",
    },
    // The Fee router's rewards down a trunk into each market's CDPs, and
    // into the stub.
    {
      id: "rewards-cdps",
      points: [
        [feeX, 189],
        ...(trunkX !== feeX
          ? ([
              [feeX, 252],
              [trunkX, 252],
            ] as Pt[])
          : []),
        [trunkX, lastEnd],
      ],
      way: "two",
      label: "rewards to CDPs",
      labelAt: [trunkX + 8, 296],
    },
    ...cdps.map(
      (r): RailLane => ({
        id: `reward-peth:${r.key}`,
        points: [
          [trunkX, r.y],
          [E + 2, r.y],
        ],
        way: "one",
        label: "",
        labelAt: [trunkX, r.y],
      }),
    ),
    ...(shut && S0 + shut.w + 2 < trunkX
      ? [
          {
            id: "rewards-cdps",
            points: [
              [trunkX, shut.at[1]],
              [S0 + shut.w + 2, shut.at[1]],
            ] as Pt[],
            way: "one" as const,
            label: "",
            labelAt: [trunkX, shut.at[1]] as Pt,
          },
        ]
      : []),
    // Each market's 25% of interest out of its CDPs to vePOLAR's trunk,
    // under the rewards trunk. The stub into the trunk carries no head.
    ...cdps.map(
      (r, i): RailLane => ({
        id: `interest-25:${r.key}`,
        points: [
          [E - 30, r.y + 13],
          [E - 30, r.ym],
          [tx25, r.ym],
        ],
        way: "two",
        label: i === 0 ? "25%" : "",
        labelAt: [tx25 - 8, r.ym - 6],
        anchor: "end",
        ...(r.ym < lastEnd ? { bridges: [[trunkX, r.ym] as Pt] } : {}),
      }),
    ),
    {
      id: "interest-vepolar",
      points: [
        [tx25, ym0],
        [tx25, polarY],
        [vepolarX + 11, polarY],
      ],
      way: "one",
      label: "25% of interest",
      labelAt: [(vepolarX + tx25) / 2, polarY - 8],
      anchor: "middle",
    },
    {
      id: "triggers-burn",
      points: [
        [polarX, polarY + 9],
        [polarX, polarY + 30],
        [triggersX, polarY + 30],
        [triggersX, 175],
        [feeX + 50, 175],
      ],
      way: "one",
      label: "triggers burn & rebuy",
      labelAt: [(polarX + tx25) / 2, polarY + 24],
      anchor: "middle",
    },
  ];
  const size = { w: Math.max(triggersX, X(982)) + 20, h: polarY + 52 };
  const marketEntries = Object.fromEntries(
    base.tracks
      .filter((t) => t.route.startsWith("peg-swap:"))
      .map((t) => [t.route, { at: t.points[t.points.length - 1], from: "left" as const }]),
  );
  return {
    size,
    zones: [
      { id: "peth", box: { x: X(262), y: 12, w: 700, h: 224 } },
      ...base.zones,
      { id: "polar", box: { x: polarX - 60, y: polarY - 44, w: tx25 + 20 - (polarX - 60), h: 92 } },
    ],
    loop: {
      c: loop.c,
      r: loop.r,
      dot: { at: [cx, cy - 12], r: 18 },
      label: { text: ["This address"], at: [cx, cy + 26] },
    },
    stations: [
      { id: "bootstrap", at: [X(560), 40], shape: "dot", label: "Bootstrap", labelAt: [X(576), 44] },
      { id: "curve", at: [X(560), 85], shape: "dot", label: "Bonding curve", labelAt: [X(576), 73] },
      {
        id: "floor-loan",
        at: [X(560), 130],
        shape: "dot",
        label: "Floor Loan",
        labelAt: [X(576), 134],
        aside: "(from the reserve)",
      },
      { id: "splitter", at: [X(560), 175], shape: "dot", label: "Splitter", labelAt: [X(560), 160], anchor: "middle" },
      {
        id: "svpeth",
        at: [X(760), 175],
        shape: "dot",
        label: "svpETH vault",
        labelAt: [X(760), 160],
        anchor: "middle",
        note: ["lends on Morpho ▸"],
        noteAt: [X(774), 200],
        noteAnchor: "start",
      },
      { id: "fee-router", at: [feeX, 175], shape: "pill", w: 96, label: "Fee router", router: true },
      ...base.stations,
      {
        id: "polar",
        at: [polarX, polarY],
        shape: "dot",
        label: "POLAR",
        labelAt: [polarX, polarY - 16],
        anchor: "middle",
      },
      {
        id: "vepolar",
        at: [vepolarX, polarY],
        shape: "dot",
        label: "vePOLAR",
        labelAt: [vepolarX, polarY - 16],
        anchor: "middle",
      },
    ],
    tracks: [
      spoke("bootstrap", -50, 40),
      spoke("mint-burn", -25, 85),
      spoke("floor-loan", 0, 130),
      spoke("splitter", 25, 175),
      // Direct into the vault: under the splitter's spoke, then up into it.
      {
        route: "svpeth",
        points: [onLoopX(cx + 50, -1), [cx + 50, 214], [X(760), 214], [X(760), 184]],
        junction: onLoopX(cx + 50, -1),
        pill: [X(560), 214],
      },
      // Through the Swap router: on from the splitter into the vault.
      {
        route: "svpeth:zap",
        points: [
          [X(569), 175],
          [X(751), 175],
        ],
        // The svpETH route's pill where every one of its transactions came
        // through the Swap router.
        pill: [X(660), 175],
      },
      ...base.tracks,
      {
        route: "convert",
        points: [onLoopX(cx, 1), [cx, polarY], [polarX - 9, polarY]],
        junction: onLoopX(cx, 1),
        pill: [Math.round((cx + polarX) / 2), polarY],
      },
      {
        route: "lock",
        points: [
          [polarX + 9, polarY],
          [vepolarX - 9, polarY],
        ],
        pill: [Math.round((polarX + vepolarX) / 2), polarY],
      },
    ],
    lanes,
    bundles: base.bundles,
    stub: base.stub,
    tags: [],
    routeStations: {
      bootstrap: ["bootstrap"],
      "mint-burn": ["curve"],
      "floor-loan": ["floor-loan"],
      splitter: ["splitter"],
      svpeth: ["svpeth"],
      convert: ["polar"],
      lock: ["vepolar"],
      ...base.routeStations,
    },
    router: {
      parked: [ROUTER_PARK_X, size.h - ROUTER_PARK_UP],
      entries: {
        "mint-burn": { at: [X(551), 85], from: "left" },
        splitter: { at: [X(551), 175], from: "left" },
        svpeth: { at: [X(760), 184], from: "below" },
        convert: { at: [polarX - 9, polarY], from: "left" },
        ...marketEntries,
      },
    },
  };
}

// ── The market map, one template for every market ───────────────────────────

const ARC_C: Pt = [-230, 250];
const ARC_R = 300;
const onArc = (y: number): Pt => [Math.round((ARC_C[0] + Math.sqrt(ARC_R ** 2 - (y - ARC_C[1]) ** 2)) * 10) / 10, y];

function marketView(m: RailMarket, state: RailViewState): RailView {
  const peg = onArc(110);
  const borrow = onArc(240);
  const save = onArc(370);
  // The zone, the names and the markers as the overview draws them: the
  // zone 10 left of the way round the vault, the leftmost thing it holds
  // (ui-jobs 965).
  const left = railGroupLeft(412, ["Peg swap", "Borrow", "Save & earn"], Math.max(peg[0], borrow[0], save[0]));
  return {
    size: RAIL_VIEW_SIZE.market,
    // 50 above the first station, as the overview's; its foot under the
    // way round the vault and its words.
    zones: [{ id: "market", box: { x: left.edge, y: 60, w: 962 - left.edge, h: 452 - 60 } }],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, 236], anchor: "start" } },
    stations: [
      {
        id: "psm",
        at: [440, 110],
        shape: "dot",
        label: `${m.stable} PSM`,
        labelAt: [440, 136],
        anchor: "middle",
        note: ["each swap moves the base rate"],
        noteAt: [422, 152],
        noteAnchor: "start",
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
        at: [440, 370],
        shape: "dot",
        label: `${m.vault} vault`,
        // Left-aligned with its note, inside the zone.
        labelAt: [422, 354],
        anchor: "start",
        note: ["10% fee to the Fee router"],
        noteAt: [422, 394],
        noteAnchor: "start",
      },
      { id: "earn-pool", at: [620, 370], shape: "pill", w: 160, label: "Earn Pool" },
      { id: "interest-router", at: [795, 309], shape: "pill", w: 110, label: "Interest router", router: true },
    ],
    tracks: [
      {
        route: `peg-swap:${m.key}`,
        points: [peg, [431, 110]],
        junction: peg,
        pill: left.pill(110),
        name: left.name("Peg swap", 110),
      },
      {
        route: `borrow:${m.key}`,
        points: [borrow, [540, 240]],
        junction: borrow,
        pill: left.pill(240),
        name: left.name("Borrow", 240),
      },
      {
        route: `save-earn:${m.key}`,
        points: [save, [431, 370]],
        junction: save,
        pill: left.pill(370),
        name: left.name("Save & earn", 370),
      },
      {
        route: `save-earn:${m.key}`,
        points: [
          [449, 370],
          [540, 370],
        ],
      },
      // Direct to the Earn Pool, round the vault.
      {
        route: `save-earn:${m.key}`,
        points: [
          [412, 370],
          [412, 418],
          [620, 418],
          [620, 384],
        ],
        caption: { text: "direct to the Earn Pool", at: [420, 436] },
      },
    ],
    lanes: [
      {
        id: "psm-cdps",
        points: [
          [449, 110],
          [600, 110],
          [600, 226],
        ],
        way: "two",
        label: "shared by all CDPs",
        labelAt: [480, 102],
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
    bundles: [],
    stub: null,
    tags: [
      { id: "from-fee-router", text: "◂ from the Fee router", at: [668, 14], w: 144 },
      { id: "to-vepolar", text: "vePOLAR ▸", at: [900, 298], w: 80 },
    ],
    routeStations: {
      [`peg-swap:${m.key}`]: ["psm"],
      [`borrow:${m.key}`]: ["cdps"],
      [`save-earn:${m.key}`]: ["vault", "earn-pool"],
    },
    router: {
      parked: [ROUTER_PARK_X, RAIL_VIEW_SIZE.market.h - ROUTER_PARK_UP],
      entries: { [`peg-swap:${m.key}`]: { at: [431, 110], from: "left" } },
    },
  };
}

/** The view for `market` (a key of RAIL_MARKETS), or the overview drawn
 *  for `state`. */
export function railView(market: RailMarketKey | null, state: RailViewState = RAIL_VIEW_STATE_NONE): RailView {
  const m = market ? RAIL_MARKETS.find((x) => x.key === market) : undefined;
  return m ? marketView(m, state) : overviewView(state);
}

/** The market a `?market=` value names, or null. */
export const railMarketFromParam = (raw: string | null | undefined): RailMarketKey | null =>
  raw != null && RAIL_MARKETS.some((m) => m.key === raw) ? raw : null;
