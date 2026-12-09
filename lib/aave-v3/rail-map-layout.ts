// The Aave V3 rail map's layout (ui-jobs 963): the shared grammar
// (lib/shared/rail-map/layout.ts) on Aave V3's three Ethereum markets, as
// data. Two views. The overview: the address as a loop; one bundle per
// reserve with counted use (Supply to its supply, Borrow to its debt), its
// box the link to its map, in its market's titled zone (CORE, PRIME,
// ETHERFI), each market's other
// reserves gathered into one stub; the reserve factor from each
// debt down a trunk to the Treasury, right; the routes out of Aave on the
// left (Other addresses counted; Rewards, As liquidator and Flash loans not
// counted); the Swap adapter parked bottom-left. The reserve map: a template
// every reserve fills with its symbol, its two routes and the reserve's
// flows (lent out, borrowed, interest, a liquidation's seizure and fee, the
// reserve factor, Umbrella's cover of bad debt), with the liquidation
// bonus and the reserve factor where the market's roster carries them, and
// a delegate's footpath from the debt down to its station below the zone.
// A deployment (`AaveRailDeployment`) names the markets and the words, so
// SparkLend (lib/spark/rail-map-family.ts) draws on the same layout; where
// it names no cover of bad debt, the reserve map draws none.
// Pure, and imports nothing through `@/`.

import type { Pt, RailFootpathModel, RailLane, RailView, RailViewState, RailZone } from "../shared/rail-map/types";
import type { AaveRailAnswer, AaveRailContext } from "./rail-map";
import {
  RAIL_ROW_STEP,
  RAIL_STATION_MARK,
  RAIL_VIEW_STATE_NONE,
  railGroupLeft,
  railMarksWidth,
  railOverview,
  railStationMarkAt,
  railTextWidth,
  railZoneTitleAnchor,
} from "../shared/rail-map/layout";

/** A market's key in its deployment's list: Aave V3's "core", "prime" and
 *  "etherfi"; SparkLend's "spark". */
export type AaveRailMarket = string;

/** The markets, in the overview's order, with their names. */
export const AAVE_RAIL_MARKETS: readonly { key: AaveRailMarket; name: string }[] = [
  { key: "core", name: "Core" },
  { key: "prime", name: "Prime" },
  { key: "etherfi", name: "EtherFi" },
];

/** A deployment of the Aave V3 Pool the family draws (ui-jobs 963): Aave
 *  V3's three Ethereum markets, or a fork's (SparkLend, lib/spark/). The
 *  family, the layout and the model read every name and market from it. */
export interface AaveRailDeployment {
  /** The family's id and its protocol icon's. */
  id: string;
  /** The protocol's name: "Aave V3", "SparkLend". */
  name: string;
  /** Its short name in "Outside Aave", "Aave’s Treasury", "supplied to Aave". */
  house: string;
  markets: readonly { key: AaveRailMarket; name: string }[];
  /** The rail answer's route, in receipts. */
  via: string;
  /** Its interest-bearing token's name, read after "an": "aToken", "spToken". */
  aToken: string;
  /** Who covers a debt left once an account has no collateral, drawn into
   *  each debt on a reserve's map; null where nothing does, and the map
   *  draws no such flow. */
  cover: string | null;
  /** The reserves `cover` covers, by market, as underlying token addresses
   *  (lower-cased); the one map draws the cover into these alone (ui-jobs
   *  998, 999). Absent, every reserve. */
  covered?: Readonly<Record<AaveRailMarket, readonly string[]>>;
  /** Whether its swap adapters are drawn (parked, not counted). */
  swapAdapter: boolean;
  /** How the answer names a reserve: by its id in its market ("id", Aave
   *  V4's reserveId per spoke, the map's reserve `<market>/<id>`); absent,
   *  by its underlying token's address. */
  reserveIds?: "id";
  /** false: its tokens do not move between addresses (Aave V4's supply
   *  shares), so the map draws no Other addresses route. */
  transfers?: false;
  /** false: it has no flash loans (Aave V4's spokes and hubs), so the map
   *  draws no Flash loans route. */
  flashLoans?: false;
  /** The share of borrowers' interest the Treasury takes, in words;
   *  absent, "reserve factor". */
  fee?: string;
  /** The third party with a say on a position, where it is not Aave V3's
   *  credit delegate (Aave V4's accounts acting through a position
   *  manager). */
  third?: AaveRailThird;
  /** The chain its transactions link to on the explorer; absent, Ethereum. */
  chainId?: number;
}

/** A deployment's third party (decision 0075) where it is not the credit
 *  delegate: its footpaths from the answer, its words in the key, on its
 *  station, on the debt's flows and on its mark. */
export interface AaveRailThird {
  /** Its station's name for the parties on one reserve. */
  name: (who: readonly string[]) => string;
  /** Its station's pop-up line. */
  blurb: (symbol: string) => string;
  /** The debt flows' line where it acted on these reserves. */
  lane: (symbols: string) => string;
  key: { badge: string; where: string };
  /** Its mark on the overview: name, unit and the line on what the answer
   *  does not count. */
  mark: { name: string; unit: { one: string; many: string }; head: string; note: string };
  /** Its footpaths from the answer, one per reserve; with `tx`, only
   *  where that transaction is one of the party's. */
  footpaths: (a: AaveRailAnswer, ctx: AaveRailContext, tx: string | null) => RailFootpathModel[];
}

export const AAVE_V3_RAIL: AaveRailDeployment = {
  id: "aave-v3",
  name: "Aave V3",
  house: "Aave",
  markets: AAVE_RAIL_MARKETS,
  via: "GET /api/aave-v3/rail/<address>",
  aToken: "aToken",
  cover: "Umbrella",
  // Umbrella's stakes on Ethereum (ui-jobs 999): USDC, USDT, WETH and GHO,
  // each covering its own asset in Core. The set grows by governance.
  covered: {
    core: [
      "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      "0xdac17f958d2ee523a2206206994597c13d831ec7",
      "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f",
    ],
  },
  swapAdapter: true,
};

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
  /** Words under its name where its symbol names two reserves in one
   *  market ("reserve 4", Aave V4). */
  tag?: string;
  /** Aave V4: the parties that acted on its supply, short, their line up
   *  from the supply, from its collateral mark where one switched it
   *  (`partyAtMark`). */
  supplyParties?: string[];
  partyAtMark?: boolean;
}

/** Each market's reserves as the Aave V3 markets page reads them (the
 *  Pool's reserves list and config, lib/aave-v3/rail-map-markets.ts), and
 *  its E-Mode categories' labels by id. */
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

/** The routes out to the left, top first: Other addresses (the answer's
 *  `transfers`), which leaves Aave and ends in an arrow, then three routes
 *  inside Aave that Rails' ledger does not record, each ending in a station. */
export const AAVE_OUTSIDE = [
  { route: "transfers", name: "Other addresses", leaves: true },
  { route: "rewards", name: "Rewards", leaves: false },
  { route: "as-liquidator", name: "As liquidator", leaves: false },
  { route: "flash-loans", name: "Flash loans", leaves: false },
] as const;

/** A reserve's stretch on the overview is `reserves:<key>`. */
export const AAVE_RESERVE_TRACK = "reserves:";

/** The reserve map's box (an overview's grows with its bundles). */
export const AAVE_GROUP_SIZE = { w: 1000, h: 500 } as const;

/** The Swap adapter's parked capsule: its left end, and how far above the
 *  view's foot its middle sits. */
const ROUTER_PARK_X = 16;
const ROUTER_PARK_UP = 30;

/** The loop's lowest top: its centre at 209 or below with the loop's
 *  radius, where Aave V3's three stubs alone put it. */
const LOOP_TOP = 99;

/** The Treasury's pill and the room between the stations' column and the
 *  reserve factor's trunk. */
const TREASURY_W = 110;
const TRUNK_OUT = 56;
/** How far in from a debt's right end the reserve factor leaves its top:
 *  left of the allowance mark inside that end and its badge. */
const FOOT_IN = 44;

/** The routes out to the left a deployment draws. */
const outsideOf = (dep: AaveRailDeployment) => AAVE_OUTSIDE.filter((o) => aaveOutsideDrawn(dep, o.route));

/** Whether a deployment draws an outside route. */
export const aaveOutsideDrawn = (dep: AaveRailDeployment, route: string): boolean =>
  !(route === "transfers" && dep.transfers === false) && !(route === "flash-loans" && dep.flashLoans === false);

/** A twin reserve's tag under its overview station: in the gap below the
 *  group's last capsule. */
const TAG_BELOW = 24;

function overviewView(reserves: readonly AaveRailReserve[], state: RailViewState, dep: AaveRailDeployment): RailView {
  const sym = (k: string) => reserves.find((r) => r.key === k)?.symbol ?? k;
  const outside = outsideOf(dep);
  const fee = dep.fee ?? "reserve factor";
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
    // The loop's top at least this low, so the four routes out to the left
    // stay inside the map on an overview of fewer than three zones:
    // SparkLend's one market, and Aave V3's while its roster is unread (the
    // answer's Core reserves alone) or holds no reserve.
    loopTop: LOOP_TOP,
    top: 40,
    minStationX: 640,
    outside,
    zones: dep.markets.map((m) => ({
      key: m.key,
      name: m.name,
      groups: reserves.filter((r) => r.market === m.key).map((r) => r.key),
      // A market stands for its label (Miles, 4 Dec 2026).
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
            label: fee,
            labelAt: [tx + 10, ty - 8] as Pt,
          },
        ]
      : []),
  ];

  // The left column's routes out of Aave stand without a zone: a zone holds
  // a group of stations, and these are no group. Its bottom still sets the
  // map's height.
  const outs = base.stations.filter((s) => outside.some((o) => o.route === s.id));
  const outBottom = Math.max(...outs.map((s) => s.at[1])) + 22;
  const h = Math.max(base.bottom, outBottom) + 76;
  // The Treasury stands without a zone, as the routes out of Aave do.
  const zones = [...base.zones];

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
      ...base.stations.map((s) => {
        // A twin reserve's tag under its debt, the group's last capsule.
        const r = s.id.startsWith("debt:") ? reserves.find((x) => `debt:${x.key}` === s.id) : undefined;
        return r?.tag ? { ...s, note: [r.tag], noteAt: [s.at[0], s.at[1] + TAG_BELOW] as Pt } : s;
      }),
      { id: "treasury", at: [tCentre, ty], shape: "pill", w: TREASURY_W, label: "Treasury", router: true },
    ],
    tracks: base.tracks,
    lanes,
    bundles: base.bundles,
    stub: null,
    stubs: base.stubs,
    tags: [],
    routeStations: base.routeStations,
    // A market-wide mark sits beside its zone's title (its E-Mode's bolt).
    markAnchors: Object.fromEntries(
      zones.flatMap((z) => (z.title && z.id.startsWith("zone:") ? [[z.id, railZoneTitleAnchor(z.title)]] : [])),
    ),
    ...(dep.swapAdapter ? { router: { parked: [ROUTER_PARK_X, h - ROUTER_PARK_UP] as Pt, entries: {} } } : {}),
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
/** A supply's third party's station, above the zone. */
const PARTY_ABOVE_Y = 22;

/** The credit delegate's station name: "Delegate 0x7a3e…8e1f", "2 delegates". */
export const aaveDelegateName = (who: readonly string[]): string =>
  who.length === 1 ? `Delegate ${who[0]}` : `${who.length} delegates`;

function reserveView(r: AaveRailReserve, market: string, state: RailViewState, dep: AaveRailDeployment): RailView {
  const cover = dep.cover;
  const fee = dep.fee ?? "reserve factor";
  // Each side's line where its footpath is drawn (`footpathIds`; a state
  // without them, every footpath of the reserve).
  const drawn = (id: string) =>
    state.footpaths?.includes(r.key) === true && (state.footpathIds?.includes(`${id}:${r.key}`) ?? true);
  const delegated = drawn("delegate") && (r.delegates?.length ?? 0) > 0;
  const delegate = (dep.third?.name ?? aaveDelegateName)(r.delegates ?? []);
  // A third party on the supply: its line up from the supply, or from the
  // collateral mark inside its start where the map draws that mark (one
  // transaction's map draws none).
  const above = drawn("delegate-supply") && (r.supplyParties?.length ?? 0) > 0;
  const atMark = r.partyAtMark === true && state.one !== true;
  const ax = atMark ? railStationMarkAt({ at: [ST_X, SUPPLY_Y], shape: "pill", w: ST_W }, "start")[0] : ST_X;
  const aboveParts = above
    ? {
        station: {
          id: "delegate-supply",
          at: [ax, PARTY_ABOVE_Y] as Pt,
          shape: "dot" as const,
          label: (dep.third?.name ?? aaveDelegateName)(r.supplyParties ?? []),
          labelAt: [ax + 14, PARTY_ABOVE_Y + 4] as Pt,
          anchor: "start" as const,
        },
        footpath: {
          id: "delegate-supply",
          points: [
            [ax, SUPPLY_Y - (atMark ? RAIL_STATION_MARK.r + 1 : 14)],
            [ax, PARTY_ABOVE_Y + 7],
          ] as Pt[],
        },
      }
    : null;
  // A twin reserve's tag under its supply's name.
  const tagged = r.tag ? { note: [r.tag], noteAt: [ST_X, SUPPLY_Y + 30] as Pt } : {};
  const under = (p: Pt): { bridges?: Pt[] } => (delegated ? { bridges: [p] } : {});
  const supply = onArc(SUPPLY_Y);
  const borrow = onArc(DEBT_Y);
  const left = ST_X - ST_W / 2;
  const right = ST_X + ST_W / 2;
  // The zone, the names and the markers as the overview draws them: the
  // zone 10 left of the supply and debt capsules (ui-jobs 965).
  const at = railGroupLeft(left, ["Supply", "Borrow"], Math.max(supply[0], borrow[0]));
  return {
    size: delegated ? { ...AAVE_GROUP_SIZE, h: DELEGATE_Y + 26 } : AAVE_GROUP_SIZE,
    zones: [{ id: "reserve", box: { x: at.edge, y: 52, w: 962 - at.edge, h: 436 } }],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, 236], anchor: "start" } },
    stations: [
      { id: "supply", at: [ST_X, SUPPLY_Y], shape: "pill", w: ST_W, label: `${r.symbol} supply`, ...tagged },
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
      ...(aboveParts ? [aboveParts.station] : []),
    ],
    footpaths: [
      ...(delegated
        ? [
            {
              id: "delegate",
              points: [
                [DELEGATE_X, DEBT_Y + 14],
                [DELEGATE_X, DELEGATE_Y - 7],
              ] as Pt[],
            },
          ]
        : []),
      ...(aboveParts ? [aboveParts.footpath] : []),
    ],
    tracks: [
      {
        route: `supply:${r.key}`,
        points: [supply, [left - 2, SUPPLY_Y]],
        junction: supply,
        pill: at.pill(SUPPLY_Y),
        name: at.name("Supply", SUPPLY_Y),
      },
      {
        route: `borrow:${r.key}`,
        points: [borrow, [left - 2, DEBT_Y]],
        junction: borrow,
        pill: at.pill(DEBT_Y),
        name: at.name("Borrow", DEBT_Y),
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
        // Right of its line, inside the zone, above the Liquidators.
        labelAt: [left + 38, (SUPPLY_Y + LIQ_Y) / 2 + 4],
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
        label: r.reserveFactor != null ? `${fee} ${aavePercent(r.reserveFactor)}` : fee,
        // Right of the fee's join, clear of a delegate's footpath.
        labelAt: [672, RF_Y - 8],
        // A delegate's footpath passes beneath.
        ...under([DELEGATE_X, RF_Y]),
      },
      ...(cover
        ? [
            {
              id: "umbrella",
              points: [
                [866, UMB_Y],
                [left + 30, UMB_Y],
                [left + 30, DEBT_Y + 16],
              ] as Pt[],
              way: "one" as const,
              label: "covers bad debt",
              labelAt: [700, UMB_Y - 8] as Pt,
              anchor: "middle" as const,
              ...under([DELEGATE_X, UMB_Y]),
            },
          ]
        : []),
    ],
    bundles: [],
    stub: null,
    tags: [
      { id: "to-treasury", text: "Treasury ▸", at: [868, RF_Y - 11], w: 88 },
      ...(cover
        ? [
            {
              id: "from-umbrella",
              text: `◂ ${cover}`,
              at: [868, UMB_Y - 11] as Pt,
              w: 88,
              href: false as const,
              aria: ", outside this map",
            },
          ]
        : []),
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
  dep: AaveRailDeployment = AAVE_V3_RAIL,
): RailView {
  const r = reserve ? reserves.find((x) => x.key === reserve) : undefined;
  const market = dep.markets.find((m) => m.key === r?.market)?.name ?? "";
  return r ? reserveView(r, market, state, dep) : overviewView(reserves, state, dep);
}
