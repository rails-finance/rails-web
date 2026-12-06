// The Compound V3 rail map's layout (ui-jobs 963): the shared grammar
// (lib/shared/rail-map/layout.ts) on Compound V3's three Ethereum Comets, as
// data. A group is a market (one Comet: "USDC market"), in a titled zone of
// its own, with Supply and Borrow of its base asset, a Collateral route per
// collateral asset the address used, and Transfer where it moved a balance to
// or from another account in the market (a station inside the zone: the
// value stays in Compound). The routes out stand on the left: Withdrawn to
// another address (an arrow, value leaving Compound), Rewards and As absorber
// (stations, not counted).
//
// The market map: the market's stations, the Comet itself (shared by its
// suppliers and borrowers), its reserves, and its flows (lent out, borrowed,
// interest, the reserves' share, an absorb's seizure of each collateral and
// the reserves taking on the debt), with an account that supplied for the
// position on a line from the station it funded to its own station outside
// the zone (decision 0075). Pure, and imports nothing through `@/`.

import type { Pt, RailLane, RailStation, RailView, RailViewState } from "../shared/rail-map/types";
import { RAIL_VIEW_STATE_NONE, railGroupLeft, railOverview } from "../shared/rail-map/layout";

/** One collateral asset of a market as the map names it: its route kind
 *  ("collateral-weth"), token address and symbol. */
export interface CompoundRailCollateral {
  kind: string;
  address: string;
  symbol: string;
}

/** A market as the map names it: its key (`?market=`, the catalog's slug),
 *  its base asset's symbol and token, the Comet's label ("cUSDCv3"), the
 *  collateral assets the address used, whether it transferred a balance
 *  there, and the stations another account acted for the position on, each
 *  with its party station's name ("Supplied by 0x51d6…b4c5"). */
export interface CompoundRailMarketGroup {
  key: string;
  baseSymbol: string;
  baseToken: string;
  label: string;
  collateral: CompoundRailCollateral[];
  transfers: boolean;
  /** By station id on the market map ("supply", "collateral-weth"). */
  parties?: Record<string, string>;
}

export const COMPOUND_ROUTE_NAMES: Record<string, string> = {
  supply: "Supply",
  borrow: "Borrow",
  transfer: "Transfer",
};

/** A route kind's name: a collateral route's is "Collateral". */
export const compoundRouteName = (kind: string): string =>
  COMPOUND_ROUTE_NAMES[kind] ?? (kind.startsWith("collateral-") ? "Collateral" : kind);

/** A market's route kinds, in its card's order: Supply, Borrow, each
 *  collateral the address used, then Transfer where it transferred. */
export const compoundGroupRoutes = (g: CompoundRailMarketGroup | undefined): string[] =>
  g ? ["supply", "borrow", ...g.collateral.map((c) => c.kind), ...(g.transfers ? ["transfer"] : [])] : [];

/** A market's name: "USDC market". */
export const compoundMarketName = (g: Pick<CompoundRailMarketGroup, "baseSymbol">): string => `${g.baseSymbol} market`;

/** The routes out to the left, top first: Withdrawn to another address
 *  leaves Compound and ends in an arrow; Rewards and As absorber end in
 *  stations inside it. */
export const COMPOUND_OUTSIDE = [
  { route: "withdrawn-to", name: "Withdrawn to another address", leaves: true },
  { route: "rewards", name: "Rewards", leaves: false },
  { route: "as-absorber", name: "As absorber", leaves: false },
] as const;

/** A market's stretch on the overview is `markets:<key>`. */
export const COMPOUND_GROUP_TRACK = "markets:";

/** A route's station on the overview, by its kind: its id and name. */
export function compoundStation(g: CompoundRailMarketGroup, kind: string): { id: string; label: string } {
  const k = g.key;
  switch (kind) {
    case "supply":
      return { id: `supply:${k}`, label: `${g.baseSymbol} supply` };
    case "borrow":
      return { id: `debt:${k}`, label: `${g.baseSymbol} debt` };
    case "transfer":
      return { id: `transferred:${k}`, label: "Transferred" };
    default: {
      const c = g.collateral.find((x) => x.kind === kind);
      return { id: `${kind}:${k}`, label: `${c?.symbol ?? "Asset"} collateral` };
    }
  }
}

function overviewView(groups: readonly CompoundRailMarketGroup[], state: RailViewState): RailView {
  const by = (k: string) => groups.find((g) => g.key === k);
  const base = railOverview({
    groups: groups.map((g) => ({ key: g.key, short: g.baseSymbol })),
    routes: [
      { kind: "supply", name: "Supply" },
      { kind: "borrow", name: "Borrow" },
    ],
    routesOf: (k) => compoundGroupRoutes(by(k)).map((kind) => ({ kind, name: compoundRouteName(kind) })),
    station: (k, kind) => compoundStation(by(k)!, kind),
    noun: { one: "market", many: "markets" },
    state,
    loopX: 330,
    loopR: 110,
    // The loop's top low enough that the three routes out to the left stay
    // inside the map over one market.
    loopTop: 99,
    top: 40,
    minStationX: 640,
    outside: COMPOUND_OUTSIDE,
    // One zone per market, titled with its name, the symbol in its case.
    zones: groups.map((g) => ({
      key: g.key,
      name: compoundMarketName(g),
      groups: [g.key],
      titled: true,
      keepCase: true,
    })),
  });
  const outs = base.stations.filter((s) => COMPOUND_OUTSIDE.some((o) => o.route === s.id));
  const outBottom = Math.max(0, ...outs.map((s) => s.at[1])) + 22;
  const h = Math.max(base.bottom, outBottom) + 40;
  const c = base.loop.c;
  return {
    size: { w: base.stationEnd + 40, h },
    zones: base.zones,
    loop: {
      c,
      r: base.loop.r,
      dot: { at: [c[0], c[1] - 12], r: 18 },
      label: { text: ["This address"], at: [c[0], c[1] + 26] },
    },
    stations: base.stations,
    tracks: base.tracks,
    lanes: [],
    bundles: base.bundles,
    stub: null,
    stubs: base.stubs,
    tags: [],
    routeStations: base.routeStations,
  };
}

// ── A market's map, one template for every market ───────────────────────────

/** The market map's rows and columns. */
const SUPPLY_Y = 110;
const DEBT_Y = 210;
const FIRST_ROW_Y = 330;
const ROW_STEP = 80;
const ST_X = 470;
const ST_W = 190;
/** The Comet, right of the supply and the debt. */
const MK_X = 820;
const MK_Y = 160;
const MK_W = 150;
/** The market's reserves, below the Comet. */
const RS_X = 840;
const RS_Y = 300;
const RS_W = 140;
/** The borrowed flow's trunk down from the Comet; the reserves' share's. */
const BORROW_X = 790;
const SHARE_X = 870;
/** The absorbed debt's run: left under the debt, then up into it. */
const ABSORB_Y = 255;
const ABSORB_X = ST_X + 40;
/** Each collateral's seizure runs right to this trunk, then to the reserves. */
const SEIZE_X = 700;
const ZONE_TOP = 52;
const GROUP_W = 1080;
/** A party's station above the zone (on the supply), and below it (on a
 *  collateral): the first one's line runs down at FOOT_X, each next one 16
 *  left of it and 26 lower. */
const PARTY_ABOVE_Y = 22;
const FOOT_X = 680;

/** The arc the address's routes leave from, wide enough for every row. */
function arcOf(lastY: number): { c: Pt; r: number; onArc: (y: number) => Pt } {
  const mid = Math.round((SUPPLY_Y + lastY) / 2);
  const r = Math.max(320, Math.round((lastY - SUPPLY_Y) / 2) + 110);
  const c: Pt = [70 - r, mid];
  return { c, r, onArc: (y) => [Math.round((c[0] + Math.sqrt(r ** 2 - (y - c[1]) ** 2)) * 10) / 10, y] };
}

function marketView(m: CompoundRailMarketGroup, state: RailViewState): RailView {
  const left = ST_X - ST_W / 2;
  const right = ST_X + ST_W / 2;
  const rows: { kind: string; y: number }[] = [
    { kind: "supply", y: SUPPLY_Y },
    { kind: "borrow", y: DEBT_Y },
    ...m.collateral.map((c, i) => ({ kind: c.kind, y: FIRST_ROW_Y + i * ROW_STEP })),
  ];
  if (m.transfers) rows.push({ kind: "transfer", y: Math.max(FIRST_ROW_Y, rows[rows.length - 1].y + ROW_STEP) });
  const lastY = rows[rows.length - 1].y;
  const zoneBottom = Math.max(lastY + 40, RS_Y + 50);
  const arc = arcOf(lastY);
  const names = rows.map((r) => compoundRouteName(r.kind));
  const at = railGroupLeft(left, names, Math.max(...rows.map((r) => arc.onArc(r.y)[0])));
  const stationOf = (kind: string) => compoundStation(m, kind).id.split(":")[0];

  // The parties drawn: on the supply, a station above the zone; on a
  // collateral, below it, one under the other.
  const drawn = (station: string) =>
    state.footpaths?.includes(m.key) === true &&
    (state.footpathIds?.includes(`acting-${station}:${m.key}`) ?? true) &&
    m.parties?.[station] != null;
  const above = drawn("supply");
  const below = m.collateral.filter((c) => drawn(c.kind));
  const partyY = (i: number) => zoneBottom + 36 + i * 26;
  const footX = (i: number) => FOOT_X - i * 16;
  const belowAt = new Map(below.map((c, i) => [c.kind, i]));

  // A collateral's seizure passes over each party's line from a row above it.
  const bridgesAt = (y: number): { bridges?: Pt[] } => {
    const pts = below.flatMap((c, i) => {
      const from = rows.find((r) => r.kind === c.kind)!.y;
      return y > from ? [[footX(i), y] as Pt] : [];
    });
    return pts.length ? { bridges: pts } : {};
  };

  const stations: RailStation[] = [
    ...rows.map((r): RailStation => {
      const s = compoundStation(m, r.kind);
      return { id: stationOf(r.kind), at: [ST_X, r.y], shape: "pill", w: ST_W, label: s.label };
    }),
    {
      id: "comet",
      at: [MK_X, MK_Y],
      shape: "pill",
      w: MK_W,
      label: m.label,
      note: ["shared by its", "suppliers and borrowers"],
      noteAt: [MK_X + MK_W / 2 + 10, MK_Y - 4],
      noteAnchor: "start",
    },
    { id: "reserves", at: [RS_X, RS_Y], shape: "pill", w: RS_W, label: "Reserves" },
    ...(above
      ? [
          {
            id: "party-supply",
            at: [ST_X, PARTY_ABOVE_Y] as Pt,
            shape: "dot" as const,
            label: m.parties!.supply,
            labelAt: [ST_X + 14, PARTY_ABOVE_Y + 4] as Pt,
            anchor: "start" as const,
            party: true as const,
          },
        ]
      : []),
    ...below.map(
      (c, i): RailStation => ({
        id: `party-${c.kind}`,
        at: [footX(i), partyY(i)],
        shape: "dot",
        label: m.parties![c.kind],
        labelAt: [footX(i) + 14, partyY(i) + 4],
        anchor: "start",
        party: true,
      }),
    ),
  ];

  const lanes: RailLane[] = [
    {
      id: "lent-out",
      points: [
        [right + 2, SUPPLY_Y],
        [MK_X, SUPPLY_Y],
        [MK_X, MK_Y - 16],
      ],
      way: "one",
      label: "lent out",
      labelAt: [(right + MK_X) / 2, SUPPLY_Y - 8],
      anchor: "middle",
    },
    {
      id: "borrowed",
      points: [
        [BORROW_X, MK_Y + 14],
        [BORROW_X, DEBT_Y],
        [right + 2, DEBT_Y],
      ],
      way: "one",
      label: "borrowed",
      labelAt: [BORROW_X - 8, DEBT_Y - 8],
      anchor: "end",
    },
    {
      id: "interest",
      points: [
        [left + 30, DEBT_Y - 14],
        [left + 30, SUPPLY_Y + 16],
      ],
      way: "one",
      label: "interest",
      labelAt: [left + 38, (SUPPLY_Y + DEBT_Y) / 2 + 4],
    },
    {
      id: "to-reserves",
      points: [
        [SHARE_X, MK_Y + 14],
        [SHARE_X, RS_Y - 16],
      ],
      way: "one",
      label: "reserves’ share",
      labelAt: [SHARE_X + 8, (MK_Y + RS_Y) / 2 + 4],
    },
    {
      id: "absorbed",
      points: [
        [RS_X - RS_W / 2 + 50, RS_Y - 14],
        [RS_X - RS_W / 2 + 50, ABSORB_Y],
        [ABSORB_X, ABSORB_Y],
        [ABSORB_X, DEBT_Y + 16],
      ],
      way: "one",
      label: "takes on absorbed debt",
      labelAt: [ABSORB_X + 10, ABSORB_Y - 8],
    },
    ...m.collateral.map((c): RailLane => {
      const y = rows.find((r) => r.kind === c.kind)!.y;
      return {
        id: `seized-${c.kind.slice("collateral-".length)}`,
        points: [
          [right + 2, y],
          [SEIZE_X, y],
          [SEIZE_X, RS_Y],
          [RS_X - RS_W / 2 - 2, RS_Y],
        ],
        way: "one",
        label: "seized in an absorb",
        labelAt: [right + 10, y - 8],
        ...bridgesAt(y),
      };
    }),
  ];

  const footpaths: { id: string; points: Pt[] }[] = [
    ...(above
      ? [
          {
            id: "party-supply",
            points: [
              [ST_X, SUPPLY_Y - 14],
              [ST_X, PARTY_ABOVE_Y + 7],
            ] as Pt[],
          },
        ]
      : []),
    ...below.map((c) => {
      const i = belowAt.get(c.kind)!;
      const y = rows.find((r) => r.kind === c.kind)!.y;
      return {
        id: `party-${c.kind}`,
        points: [
          [right - 20, y + 14],
          [right - 20, y + 30],
          [footX(i), y + 30],
          [footX(i), partyY(i) - 7],
        ] as Pt[],
      };
    }),
  ];

  const bottom = below.length ? partyY(below.length - 1) + 26 : zoneBottom + 30;
  return {
    size: { w: GROUP_W, h: bottom },
    zones: [{ id: "market", box: { x: at.edge, y: ZONE_TOP, w: GROUP_W - 40 - at.edge, h: zoneBottom - ZONE_TOP } }],
    loop: { c: arc.c, r: arc.r, label: { text: ["This", "address"], at: [6, arc.c[1]], anchor: "start" } },
    stations,
    footpaths,
    tracks: rows.map((r) => {
      const p = arc.onArc(r.y);
      return {
        route: `${r.kind}:${m.key}`,
        points: [p, [left - 2, r.y]],
        junction: p,
        pill: at.pill(r.y),
        name: at.name(compoundRouteName(r.kind), r.y),
      };
    }),
    lanes,
    bundles: [],
    stub: null,
    tags: [],
    routeStations: Object.fromEntries(rows.map((r) => [`${r.kind}:${m.key}`, [stationOf(r.kind)]])),
  };
}

/** The view for a market key, or the overview drawn for `state`. */
export function compoundRailView(
  groups: readonly CompoundRailMarketGroup[],
  group: string | null,
  state: RailViewState = RAIL_VIEW_STATE_NONE,
): RailView {
  const g = group ? groups.find((x) => x.key === group) : undefined;
  return g ? marketView(g, state) : overviewView(groups, state);
}
