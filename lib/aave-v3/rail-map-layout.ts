// The Aave V3 rail map's layout (ui-jobs 963): the shared grammar
// (lib/shared/rail-map/layout.ts) on Aave V3's three Ethereum markets, as
// data. Two views. The overview: the address as a loop; one bundle per
// reserve with counted use (Supply to its supply, Borrow to its debt), its
// box the link to its map, in its market's titled zone (CORE, PRIME,
// ETHERFI), each market's other
// reserves gathered into one stub of its own; the reserve factor from each
// debt down a trunk to the Treasury, right; the routes out of Aave on the
// left (Other addresses counted; Rewards, As liquidator and Flash loans not
// counted); the Swap adapter parked bottom-left. The reserve map: a template
// every reserve fills with its symbol, its two routes and the reserve's
// flows (lent out, borrowed, interest, a liquidation's seizure and fee, the
// reserve factor, Umbrella's cover of bad debt), with the liquidation
// bonus and the reserve factor where the market's roster carries them, and
// a delegate's footpath from the debt down to its station below the zone.
// Pure, and imports nothing through `@/`.

import type { Pt, RailLane, RailView, RailViewState, RailZone } from "../shared/rail-map/types";
import {
  RAIL_ROW_STEP,
  RAIL_VIEW_STATE_NONE,
  railMarksAfterNames,
  railMarksWidth,
  railOverview,
  railTextWidth,
  railZoneTitleAnchor,
} from "../shared/rail-map/layout";

export type AaveRailMarket = "core" | "prime" | "etherfi";

/** The markets, in the overview's order, with their names. */
export const AAVE_RAIL_MARKETS: readonly { key: AaveRailMarket; name: string }[] = [
  { key: "core", name: "Core" },
  { key: "prime", name: "Prime" },
  { key: "etherfi", name: "EtherFi" },
];

/** One reserve as the map names it: its group key (`?reserve=`), market,
 *  underlying token and symbol; its liquidation bonus and reserve factor
 *  (fractions, 0.05 = 5%) where the market's roster carries them; and the
 *  delegates that borrowed on the address's debt there, short. */
export interface AaveRailReserve {
  key: string;
  market: AaveRailMarket;
  address: string;
  symbol: string;
  bonus?: number | null;
  reserveFactor?: number | null;
  delegates?: string[];
}

/** Each market's reserves as the Aave V3 markets page reads them (the
 *  Pool's reserves list and config, lib/aave-v3/rail-map-markets.ts), and
 *  its eMode categories' labels by id. */
export interface AaveRailRoster {
  reserves: Partial<
    Record<AaveRailMarket, { address: string; symbol: string; bonus: number | null; reserveFactor: number | null }[]>
  >;
  emode: Partial<Record<AaveRailMarket, Record<string, string>>>;
}

/** A fraction as a percentage in words: 0.05 "5%", 0.075 "7.5%". */
export const aavePercent = (x: number): string => `${Math.round(x * 10000) / 100}%`;

/** The route kinds every reserve has, in its card's order. */
export const AAVE_RESERVE_ROUTES = ["supply", "borrow"] as const;

/** The routes out of Aave, top first: Other addresses (the answer's
 *  `transfers`), then three Rails' ledger does not record. */
export const AAVE_OUTSIDE = [
  { route: "transfers", name: "Other addresses" },
  { route: "rewards", name: "Rewards" },
  { route: "as-liquidator", name: "As liquidator" },
  { route: "flash-loans", name: "Flash loans" },
] as const;

/** A reserve's stretch on the overview is `reserves:<key>`. */
export const AAVE_RESERVE_TRACK = "reserves:";

/** The reserve map's box (an overview's grows with its bundles). */
export const AAVE_GROUP_SIZE = { w: 1000, h: 500 } as const;

/** The Swap adapter's parked capsule: its left end, and how far above the
 *  view's foot its middle sits. */
const ROUTER_PARK_X = 16;
const ROUTER_PARK_UP = 30;

/** The Treasury's pill and the room between the stations' column and the
 *  reserve factor's trunk. */
const TREASURY_W = 110;
const TRUNK_OUT = 56;
/** How far in from a debt's right end the reserve factor leaves its top:
 *  left of the allowance mark inside that end and its badge. */
const FOOT_IN = 44;

function overviewView(reserves: readonly AaveRailReserve[], state: RailViewState): RailView {
  const sym = (k: string) => reserves.find((r) => r.key === k)?.symbol ?? k;
  const base = railOverview({
    groups: reserves.map((r) => ({ key: r.key, short: r.symbol })),
    routes: [
      { kind: "supply", name: "Supply" },
      { kind: "borrow", name: "Borrow" },
    ],
    station: (g, kind) =>
      kind === "supply"
        ? { id: `supply:${g}`, label: `${sym(g)} supply` }
        : { id: `debt:${g}`, label: `${sym(g)} debt` },
    noun: { one: "reserve", many: "reserves" },
    state,
    loopX: 330,
    loopR: 110,
    top: 40,
    minStationX: 640,
    outside: AAVE_OUTSIDE,
    zones: AAVE_RAIL_MARKETS.map((m) => ({
      key: m.key,
      name: m.name,
      groups: reserves.filter((r) => r.market === m.key).map((r) => r.key),
      // A market stands for its own label (Miles, 4 Dec 2026).
      titled: true,
    })),
  });
  const { stationEnd: E, rows } = base;
  const debts = rows.map((r) => ({ key: r.group, y: r.ys[1] }));
  const tx = E + TRUNK_OUT;
  const ty = debts.length
    ? Math.round((debts[0].y + debts[debts.length - 1].y) / 2)
    : Math.round((base.zones[0]?.box.y ?? 40) + 60);
  const tCentre = tx + 130 + TREASURY_W / 2;

  // The reserve factor: up from each drawn debt's top, out above its row
  // to the trunk, down or up the trunk,
  // and on to the Treasury. The stubs into the trunk carry no head: the
  // trunk's says where it goes.
  const out = (y: number) => y - RAIL_ROW_STEP / 2;
  const lanes: RailLane[] = [
    ...debts.map(
      (d): RailLane => ({
        id: `reserve-factor:${d.key}`,
        points: [
          [E - FOOT_IN, d.y - 14],
          [E - FOOT_IN, out(d.y)],
          [tx, out(d.y)],
        ],
        way: "two",
        label: "",
        labelAt: [tx, d.y],
      }),
    ),
    ...(debts.length
      ? [
          {
            id: "reserve-factor",
            points: [
              [tx, Math.min(out(debts[0].y), ty)],
              [tx, Math.max(out(debts[debts.length - 1].y), ty)],
            ] as Pt[],
            way: "two" as const,
            label: "",
            labelAt: [tx, ty] as Pt,
          },
          {
            id: "reserve-factor",
            points: [
              [tx, ty],
              [tCentre - TREASURY_W / 2 - 2, ty],
            ] as Pt[],
            way: "one" as const,
            label: "reserve factor",
            labelAt: [tx + 10, ty - 8] as Pt,
          },
        ]
      : []),
  ];

  // The left column's zone, around the routes out of Aave, their names and
  // markers.
  const outs = base.stations.filter((s) => AAVE_OUTSIDE.some((o) => o.route === s.id));
  const outRight = Math.max(
    ...outs.map((s) => (s.labelAt?.[0] ?? 0) + railTextWidth(s.label, 13)),
    ...base.tracks
      .filter((t) => AAVE_OUTSIDE.some((o) => o.route === t.route) && t.pill)
      .map((t) => t.pill![0] + railMarksWidth(state.marks[t.route] ?? []) / 2),
  );
  const oys = outs.map((s) => s.at[1]);
  const outZone: RailZone = {
    id: "outside",
    box: { x: 14, y: Math.min(...oys) - 40, w: outRight + 12 - 14, h: Math.max(...oys) - Math.min(...oys) + 62 },
  };
  const h = Math.max(base.bottom, outZone.box.y + outZone.box.h) + 76;
  const zones = [
    outZone,
    ...base.zones,
    { id: "treasury", box: { x: tCentre - TREASURY_W / 2 - 14, y: ty - 30, w: TREASURY_W + 28, h: 60 } },
  ];

  return {
    size: { w: tCentre + TREASURY_W / 2 + 34, h },
    zones,
    loop: {
      c: base.loop.c,
      r: base.loop.r,
      dot: { at: [base.loop.c[0], base.loop.c[1] - 12], r: 18 },
      label: { text: ["This address"], at: [base.loop.c[0], base.loop.c[1] + 26] },
    },
    stations: [
      ...base.stations,
      { id: "treasury", at: [tCentre, ty], shape: "pill", w: TREASURY_W, label: "Treasury", router: true },
    ],
    tracks: base.tracks,
    lanes,
    bundles: base.bundles,
    stub: null,
    stubs: base.stubs,
    tags: [],
    routeStations: base.routeStations,
    // A market-wide mark sits beside its zone's title (its eMode's bolt).
    markAnchors: Object.fromEntries(
      zones.flatMap((z) => (z.title && z.id.startsWith("zone:") ? [[z.id, railZoneTitleAnchor(z.title)]] : [])),
    ),
    router: { parked: [ROUTER_PARK_X, h - ROUTER_PARK_UP], entries: {} },
  };
}

// ── The reserve map, one template for every reserve ─────────────────────────

const ARC_C: Pt = [-230, 250];
const ARC_R = 300;
const onArc = (y: number): Pt => [Math.round((ARC_C[0] + Math.sqrt(ARC_R ** 2 - (y - ARC_C[1]) ** 2)) * 10) / 10, y];

/** The reserve map's rows and columns. */
const SUPPLY_Y = 130;
const LIQ_Y = 240;
const DEBT_Y = 350;
const RF_Y = 430;
const UMB_Y = 470;
const ST_X = 470;
const ST_W = 190;
const RES_X = 760;
const RES_W = 150;
const LIQ_X = 520;
const LIQ_W = 130;

/** A delegate's station, below the zone, and its footpath's x: down from
 *  the debt, under the reserve factor and Umbrella's cover. */
const DELEGATE_X = 540;
const DELEGATE_Y = 524;

function reserveView(r: AaveRailReserve, market: string, state: RailViewState): RailView {
  const delegated = state.footpaths?.includes(r.key) === true && (r.delegates?.length ?? 0) > 0;
  const delegate = r.delegates?.length === 1 ? `Delegate ${r.delegates[0]}` : `${r.delegates?.length ?? 0} delegates`;
  const under = (p: Pt): { bridges?: Pt[] } => (delegated ? { bridges: [p] } : {});
  const supply = onArc(SUPPLY_Y);
  const borrow = onArc(DEBT_Y);
  const left = ST_X - ST_W / 2;
  const right = ST_X + ST_W / 2;
  // Each route's markers start a step right of the widest name (ui-jobs 960).
  const marksAt = railMarksAfterNames(["Supply", "Borrow"], 160);
  return {
    size: delegated ? { ...AAVE_GROUP_SIZE, h: DELEGATE_Y + 26 } : AAVE_GROUP_SIZE,
    zones: [{ id: "reserve", box: { x: 150, y: 52, w: 812, h: 436 } }],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, 236], anchor: "start" } },
    stations: [
      { id: "supply", at: [ST_X, SUPPLY_Y], shape: "pill", w: ST_W, label: `${r.symbol} supply` },
      { id: "debt", at: [ST_X, DEBT_Y], shape: "pill", w: ST_W, label: `${r.symbol} debt` },
      {
        id: "reserve",
        at: [RES_X, LIQ_Y],
        shape: "pill",
        w: RES_W,
        label: `${r.symbol} reserve`,
        note: ["shared by all", `${market} accounts`],
        noteAt: [RES_X + RES_W / 2 + 10, LIQ_Y - 4],
        noteAnchor: "start",
      },
      { id: "liquidators", at: [LIQ_X, LIQ_Y], shape: "pill", w: LIQ_W, label: "Liquidators" },
      ...(delegated
        ? [
            {
              id: "delegate",
              at: [DELEGATE_X, DELEGATE_Y] as Pt,
              shape: "dot" as const,
              label: delegate,
              labelAt: [DELEGATE_X + 14, DELEGATE_Y + 4] as Pt,
              anchor: "start" as const,
            },
          ]
        : []),
    ],
    footpaths: delegated
      ? [
          {
            id: "delegate",
            points: [
              [DELEGATE_X, DEBT_Y + 14],
              [DELEGATE_X, DELEGATE_Y - 7],
            ],
          },
        ]
      : [],
    tracks: [
      {
        route: `supply:${r.key}`,
        points: [supply, [left - 2, SUPPLY_Y]],
        junction: supply,
        pill: marksAt(state.marks[`supply:${r.key}`], SUPPLY_Y),
        name: { text: "Supply", at: [160, SUPPLY_Y - 14] },
        caption: { text: "supply, withdraw", at: [160, SUPPLY_Y + 30] },
      },
      {
        route: `borrow:${r.key}`,
        points: [borrow, [left - 2, DEBT_Y]],
        junction: borrow,
        pill: marksAt(state.marks[`borrow:${r.key}`], DEBT_Y),
        name: { text: "Borrow", at: [160, DEBT_Y - 14] },
        caption: { text: "borrow, repay", at: [160, DEBT_Y + 30] },
      },
    ],
    lanes: [
      {
        id: "lent-out",
        points: [
          [right + 2, SUPPLY_Y],
          [RES_X, SUPPLY_Y],
          [RES_X, LIQ_Y - 16],
        ],
        way: "one",
        label: "lent out",
        labelAt: [(right + RES_X) / 2, SUPPLY_Y - 8],
        anchor: "middle",
      },
      {
        id: "borrowed",
        points: [
          [RES_X, LIQ_Y + 14],
          [RES_X, DEBT_Y],
          [right + 2, DEBT_Y],
        ],
        way: "one",
        label: "borrowed",
        labelAt: [RES_X + 8, (LIQ_Y + DEBT_Y) / 2 + 14],
      },
      {
        id: "interest",
        points: [
          [left + 30, DEBT_Y - 14],
          [left + 30, SUPPLY_Y + 16],
        ],
        way: "one",
        label: "interest",
        labelAt: [left + 22, LIQ_Y + 4],
        anchor: "end",
      },
      {
        id: "seized",
        points: [
          [LIQ_X, SUPPLY_Y + 14],
          [LIQ_X, LIQ_Y - 16],
        ],
        way: "one",
        label: r.bonus != null ? `seized, with a ${aavePercent(r.bonus)} bonus` : "seized, with a bonus",
        labelAt: [LIQ_X + 8, (SUPPLY_Y + LIQ_Y) / 2 + 4],
      },
      {
        id: "fee",
        points: [
          [LIQ_X + LIQ_W / 2 + 2, LIQ_Y],
          [650, LIQ_Y],
          [650, RF_Y],
        ],
        way: "two",
        label: "fee",
        labelAt: [658, (DEBT_Y + RF_Y) / 2 + 4],
        bridges: [[650, DEBT_Y]],
      },
      {
        id: "to-treasury",
        points: [
          [ST_X, DEBT_Y + 14],
          [ST_X, RF_Y],
          [866, RF_Y],
        ],
        way: "one",
        label: r.reserveFactor != null ? `reserve factor ${aavePercent(r.reserveFactor)}` : "reserve factor",
        // Right of the fee's join, clear of a delegate's footpath.
        labelAt: [672, RF_Y - 8],
        // A delegate's footpath passes beneath.
        ...under([DELEGATE_X, RF_Y]),
      },
      {
        id: "umbrella",
        points: [
          [866, UMB_Y],
          [left + 30, UMB_Y],
          [left + 30, DEBT_Y + 16],
        ],
        way: "one",
        label: "covers bad debt",
        labelAt: [700, UMB_Y - 8],
        anchor: "middle",
        ...under([DELEGATE_X, UMB_Y]),
      },
    ],
    bundles: [],
    stub: null,
    tags: [
      { id: "to-treasury", text: "Treasury ▸", at: [868, RF_Y - 11], w: 88 },
      {
        id: "from-umbrella",
        text: "◂ Umbrella",
        at: [868, UMB_Y - 11],
        w: 88,
        href: false,
        aria: ", outside this map",
      },
    ],
    routeStations: {
      [`supply:${r.key}`]: ["supply"],
      [`borrow:${r.key}`]: ["debt"],
    },
  };
}

/** The view for a reserve key, or the overview drawn for `state`. */
export function aaveRailView(
  reserves: readonly AaveRailReserve[],
  reserve: string | null,
  state: RailViewState = RAIL_VIEW_STATE_NONE,
): RailView {
  const r = reserve ? reserves.find((x) => x.key === reserve) : undefined;
  const market = AAVE_RAIL_MARKETS.find((m) => m.key === r?.market)?.name ?? "";
  return r ? reserveView(r, market, state) : overviewView(reserves, state);
}
