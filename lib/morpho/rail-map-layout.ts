// The Morpho rail map's layout (ui-jobs 963): the shared grammar
// (lib/shared/rail-map/layout.ts) on Morpho Blue's markets and MetaMorpho
// vaults, as data. Two kinds of group, each in a titled zone of its own
// (Miles, 5 Dec 2026: "zone per market"): a market the address used
// ("USDC / wstETH · 86%", loan / collateral · LLTV) with Supply, Borrow and
// Collateral; a vault it holds or held, with Deposit and Withdraw, titled
// with its family ("Steakhouse USDC · MetaMorpho V1"), the holding on a line
// under the title, and dimmed once closed. A market the address never used
// is not drawn. The routes out of Morpho stand on the
// left: As liquidator (a station), Flash loans (a station, not counted) and,
// where the address holds a vault, Other addresses (an arrow: vault shares
// are tokens and can be sent; a Blue position cannot).
//
// The market map: the market's three stations, the market itself (shared by
// its lenders and borrowers), the Liquidators, and its flows (lent out,
// borrowed, interest, a liquidation's seizure and repayment, bad debt borne
// by lenders), with a delegate's footpath from the station it acted on down
// to its station below the zone. The vault map: its two stations, the vault
// and its supply to Morpho markets.
//
// LIDO LEND'S SLOTS (TO-DO-lido-lend-scoping.md §5). Lido Lend reuses this
// layout with one route kind and three marks Morpho's map never draws:
// - a market with `settle` adds a Settle route ending in a station
//   (`settled:<market>`), the settle and fallback exit;
// - marks anchor on the collateral station (collateral activation), on the
//   market (`zone:<market>`, freeze and pause: the zone's title on the
//   overview, the market's station on its map) and on the account
//   (`account`, the guardian ban: beside the address on both views).
// Pure, and imports nothing through `@/`.

import type { Pt, RailLane, RailStation, RailView, RailViewState } from "../shared/rail-map/types";
import { RAIL_VIEW_STATE_NONE, railGroupLeft, railOverview, railZoneTitleAnchor } from "../shared/rail-map/layout";

/** A market as the map names it: its group key (`?market=`), its id, its
 *  tokens' symbols, its LLTV (a fraction), and its zone's title. `settle`
 *  is Lido Lend's slot; `delegates` the accounts that acted on the
 *  address's position under its authorization, short, and the station the
 *  first of them acted on. */
export interface MorphoRailMarketGroup {
  kind: "market";
  key: string;
  id: string;
  loanSymbol: string;
  collateralSymbol: string;
  lltv: number;
  /** "USDC / wstETH": loan / collateral, as every Morpho page names a
   *  market (lib/morpho/asset-catalog.ts's `marketLabel`). */
  pair: string;
  /** The market id's first 4 bytes ("0x1a2b3c4d") where another market the
   *  address used has the same pair and LLTV; else null. */
  tag: string | null;
  /** "USDC / wstETH · 86%", with " · <tag>" where the tag is set. */
  title: string;
  settle?: boolean;
  delegates?: { names: string[]; from: MorphoRailHolding };
}

/** A vault as the map names it: its group key, address, name, share and
 *  asset symbols and curator; its family (null where the answer names
 *  none); its zone's title ("Steakhouse USDC · MetaMorpho V1") and the
 *  line under it (the holding, or "Closed"); whether the holding is closed;
 *  and whether the answer counts its routes. */
export interface MorphoRailVaultGroup {
  kind: "vault";
  key: string;
  address: string;
  name: string;
  symbol: string;
  assetSymbol: string;
  curator: string | null;
  family: "metamorpho" | "vault-v2" | null;
  title: string;
  holding: string | null;
  /** "as of 14 Dec" under it, where the holding's census is over two days old. */
  asOf: string | null;
  closed: boolean;
  counted: boolean;
}

export type MorphoRailGroup = MorphoRailMarketGroup | MorphoRailVaultGroup;

/** A market's holdings: the station each of its routes reaches. */
export type MorphoRailHolding = "supply" | "debt" | "collateral";

/** The route kinds of a market, then a vault, in their cards' order;
 *  `settle` is Lido Lend's. */
export const MORPHO_MARKET_ROUTES = ["supply", "borrow", "collateral"] as const;
export const MORPHO_SETTLE_ROUTE = "settle";
export const MORPHO_VAULT_ROUTES = ["deposit", "withdraw"] as const;

/** Every kind any group has, for the shared rules that look across groups. */
export const MORPHO_GROUP_ROUTES = [...MORPHO_MARKET_ROUTES, MORPHO_SETTLE_ROUTE, ...MORPHO_VAULT_ROUTES] as const;

/** A group's own route kinds: none for a vault whose history the answer
 *  does not store. */
export const morphoGroupRoutes = (g: MorphoRailGroup | undefined): readonly string[] =>
  g?.kind === "vault"
    ? g.counted
      ? MORPHO_VAULT_ROUTES
      : []
    : g?.settle
      ? [...MORPHO_MARKET_ROUTES, MORPHO_SETTLE_ROUTE]
      : MORPHO_MARKET_ROUTES;

export const MORPHO_ROUTE_NAMES: Record<string, string> = {
  supply: "Supply",
  borrow: "Borrow",
  collateral: "Collateral",
  settle: "Settle",
  deposit: "Deposit",
  withdraw: "Withdraw",
};

/** The routes out to the left, top first. Other addresses leaves Morpho
 *  and ends in an arrow; the other two end in stations inside it. */
export const MORPHO_OUTSIDE = [
  { route: "transfers", name: "Other addresses", leaves: true },
  { route: "as-liquidator", name: "As liquidator", leaves: false },
  { route: "flash-loans", name: "Flash loans", leaves: false },
] as const;

/** The routes out a map draws: Other addresses only where the address
 *  holds a vault, whose shares are tokens. */
export const morphoOutside = (groups: readonly MorphoRailGroup[]) =>
  MORPHO_OUTSIDE.filter((o) => o.route !== "transfers" || groups.some((g) => g.kind === "vault"));

/** The most vault zones a map draws (ui-jobs 963): the first in the
 *  answer's order; the rest go in the "N more vaults" list. ui-jobs 974
 *  (an address with 628 vaults and 1,137 markets) settles one bound for
 *  markets and vaults. */
export const MORPHO_VAULT_ZONES = 24;

/** The line in a vault's zone whose deposits and withdrawals the answer
 *  does not store; the reason stands under the map. */
export const MORPHO_VAULT_NOT_STORED = "Deposits and withdrawals not stored";

/** A group that draws routes: every market, and a vault whose history the
 *  answer stores. */
export const morphoGroupDrawn = (g: MorphoRailGroup): boolean => g.kind === "market" || g.counted;

/** A group's stretch on the overview is `markets:<key>`. */
export const MORPHO_GROUP_TRACK = "markets:";

/** A route's station on the overview, by its kind: its id and name. */
export function morphoStation(g: MorphoRailGroup, kind: string): { id: string; label: string } {
  const k = g.key;
  if (g.kind === "vault")
    return kind === "deposit"
      ? { id: `deposits:${k}`, label: `${g.assetSymbol} deposits` }
      : { id: `withdrawals:${k}`, label: `${g.assetSymbol} withdrawals` };
  switch (kind) {
    case "supply":
      return { id: `supply:${k}`, label: `${g.loanSymbol} supply` };
    case "borrow":
      return { id: `debt:${k}`, label: `${g.loanSymbol} debt` };
    case "collateral":
      return { id: `collateral:${k}`, label: `${g.collateralSymbol} collateral` };
    default:
      return { id: `settled:${k}`, label: "Settled to collateral" };
  }
}

/** A fraction as a percentage in words: 0.86 "86%", 0.0438 "4.38%". */
export const morphoPercent = (x: number): string => `${Math.round(x * 10000) / 100}%`;

/** Morpho Blue's liquidation incentive factor for an LLTV: min(1.15,
 *  1 / (0.3 × LLTV + 0.7)), the bonus a liquidator takes on what it repays. */
export const morphoLiquidationBonus = (lltv: number): number =>
  lltv > 0 ? Math.min(1.15, 1 / (0.3 * lltv + 0.7)) - 1 : 0;

/** Where the account's mark (Lido Lend's guardian ban) sits on the
 *  overview: right of the address's mark at the loop's centre. */
const accountAnchor = (c: Pt): Pt => [c[0] + 30, c[1] - 24];

function overviewView(groups: readonly MorphoRailGroup[], state: RailViewState): RailView {
  const by = (k: string) => groups.find((g) => g.key === k);
  const outside = morphoOutside(groups);
  const base = railOverview({
    groups: groups.filter(morphoGroupDrawn).map((g) => ({ key: g.key, short: g.kind === "vault" ? g.name : g.title })),
    routes: MORPHO_MARKET_ROUTES.map((kind) => ({ kind, name: MORPHO_ROUTE_NAMES[kind] })),
    routesOf: (k) => morphoGroupRoutes(by(k)).map((kind) => ({ kind, name: MORPHO_ROUTE_NAMES[kind] })),
    station: (k, kind) => morphoStation(by(k)!, kind),
    noun: { one: "market", many: "markets" },
    state,
    loopX: 330,
    loopR: 110,
    top: 40,
    minStationX: 640,
    outside,
    // One zone per market and per vault, each titled with its name, the
    // tokens' symbols in their own case; a vault's holding on a line under
    // its title, and a closed one dimmed. A vault whose history is not
    // stored has no routes: its zone holds its title and lines alone.
    zones: groups.map((g) => {
      const note =
        g.kind === "vault"
          ? [g.holding, g.asOf, g.counted ? null : MORPHO_VAULT_NOT_STORED].filter((x) => x != null)
          : [];
      return {
        key: g.key,
        name: g.title,
        groups: morphoGroupDrawn(g) ? [g.key] : [],
        titled: true,
        keepCase: true,
        ...(note.length ? { note } : {}),
        ...(g.kind === "vault" && g.closed ? { dim: true } : {}),
      };
    }),
  });
  const outs = base.stations.filter((s) => outside.some((o) => o.route === s.id));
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
    // A market-wide mark beside its zone's title; the account's beside the
    // address.
    markAnchors: {
      ...Object.fromEntries(
        base.zones.flatMap((z) => (z.title && z.id.startsWith("zone:") ? [[z.id, railZoneTitleAnchor(z.title)]] : [])),
      ),
      account: accountAnchor(c),
    },
  };
}

// ── A market's map, one template for every market ───────────────────────────

const ARC_C: Pt = [-230, 290];
const ARC_R = 320;
const onArc = (y: number): Pt => [Math.round((ARC_C[0] + Math.sqrt(ARC_R ** 2 - (y - ARC_C[1]) ** 2)) * 10) / 10, y];

/** The market map's rows and columns. */
const SUPPLY_Y = 110;
const DEBT_Y = 250;
const COLL_Y = 390;
const SETTLE_Y = 480;
const ST_X = 470;
const ST_W = 190;
const MK_X = 800;
const MK_Y = 180;
const MK_W = 170;
const LIQ_X = 840;
const LIQ_W = 130;
/** The borrowed flow's trunk and the liquidation's repayment, down and up
 *  beside the market. */
const BORROW_X = 760;
const REPAY_X = 840;
/** A delegate's footpath runs down at this x, under the flows it meets. */
const FOOT_X = 600;
const ZONE_TOP = 52;
const GROUP_W = 1080;

/** The account's mark on a group's map: beside the address's words. */
const GROUP_ACCOUNT: Pt = [60, ARC_C[1] - 30];

function marketView(m: MorphoRailMarketGroup, state: RailViewState): RailView {
  const left = ST_X - ST_W / 2;
  const right = ST_X + ST_W / 2;
  const rows: { kind: string; y: number }[] = [
    { kind: "supply", y: SUPPLY_Y },
    { kind: "borrow", y: DEBT_Y },
    { kind: "collateral", y: COLL_Y },
    ...(m.settle ? [{ kind: "settle", y: SETTLE_Y }] : []),
  ];
  const lastY = rows[rows.length - 1].y;
  const zoneBottom = lastY + 40;
  const delegated = state.footpaths?.includes(m.key) === true && (m.delegates?.names.length ?? 0) > 0;
  const delegateY = zoneBottom + 36;
  const from = m.delegates?.from ?? "debt";
  const fromY = from === "supply" ? SUPPLY_Y : from === "debt" ? DEBT_Y : COLL_Y;
  const footMid = fromY + 30;
  // A flow a delegate's footpath passes beneath gets a bridge where they cross.
  const under = (y: number): { bridges?: Pt[] } => (delegated && y > footMid ? { bridges: [[FOOT_X, y]] } : {});
  const names = rows.map((r) => MORPHO_ROUTE_NAMES[r.kind]);
  const at = railGroupLeft(left, names, Math.max(...rows.map((r) => onArc(r.y)[0])));
  const who =
    m.delegates?.names.length === 1
      ? `Delegate ${m.delegates.names[0]}`
      : `${m.delegates?.names.length ?? 0} delegates`;
  const bonus = morphoLiquidationBonus(m.lltv);
  const stations: RailStation[] = [
    ...rows.map((r): RailStation => {
      const s = morphoStation(m, r.kind);
      return { id: s.id.split(":")[0], at: [ST_X, r.y], shape: "pill", w: ST_W, label: s.label };
    }),
    {
      id: "market",
      at: [MK_X, MK_Y],
      shape: "pill",
      w: MK_W,
      label: m.tag ? `${m.pair} ${m.tag}` : `${m.pair} market`,
      note: ["shared by its", "lenders and borrowers"],
      noteAt: [MK_X + MK_W / 2 + 10, MK_Y - 4],
      noteAnchor: "start",
    },
    { id: "liquidators", at: [LIQ_X, COLL_Y], shape: "pill", w: LIQ_W, label: "Liquidators" },
    ...(delegated
      ? [
          {
            id: "delegate",
            at: [FOOT_X, delegateY] as Pt,
            shape: "dot" as const,
            label: who,
            labelAt: [FOOT_X + 14, delegateY + 4] as Pt,
            anchor: "start" as const,
          },
        ]
      : []),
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
      ...under(DEBT_Y),
    },
    {
      id: "interest",
      points: [
        [left + 30, DEBT_Y - 14],
        [left + 30, SUPPLY_Y + 16],
      ],
      way: "one",
      label: "interest",
      labelAt: [left + 38, SUPPLY_Y + 42],
    },
    {
      id: "bad-debt",
      points: [
        [right - 40, DEBT_Y - 14],
        [right - 40, SUPPLY_Y + 16],
      ],
      way: "one",
      label: "bad debt, borne by lenders",
      labelLines: ["bad debt,", "borne by lenders"],
      labelAt: [right - 48, DEBT_Y - 52],
      anchor: "end",
    },
    {
      id: "seized",
      points: [
        [right + 2, COLL_Y],
        [LIQ_X - LIQ_W / 2 - 2, COLL_Y],
      ],
      way: "one",
      label: bonus > 0 ? `seized, with a ${morphoPercent(bonus)} bonus` : "seized, with a bonus",
      labelAt: [(right + LIQ_X - LIQ_W / 2) / 2, COLL_Y - 8],
      anchor: "middle",
      ...under(COLL_Y),
    },
    {
      id: "repaid",
      points: [
        [REPAY_X, COLL_Y - 14],
        [REPAY_X, MK_Y + 14],
      ],
      way: "one",
      label: "repays the debt",
      labelAt: [REPAY_X + 8, (MK_Y + COLL_Y) / 2 + 30],
    },
  ];
  return {
    size: { w: GROUP_W, h: delegated ? delegateY + 26 : zoneBottom + 30 },
    zones: [{ id: "market", box: { x: at.edge, y: ZONE_TOP, w: GROUP_W - 40 - at.edge, h: zoneBottom - ZONE_TOP } }],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, ARC_C[1]], anchor: "start" } },
    stations,
    footpaths: delegated
      ? [
          {
            id: "delegate",
            points: [
              [right - 10, fromY + 14],
              [right - 10, footMid],
              [FOOT_X, footMid],
              [FOOT_X, delegateY - 7],
            ],
          },
        ]
      : [],
    tracks: rows.map((r) => {
      const p = onArc(r.y);
      return {
        route: `${r.kind}:${m.key}`,
        points: [p, [left - 2, r.y]],
        junction: p,
        pill: at.pill(r.y),
        name: at.name(MORPHO_ROUTE_NAMES[r.kind], r.y),
      };
    }),
    lanes,
    bundles: [],
    stub: null,
    tags: [],
    routeStations: Object.fromEntries(
      rows.map((r) => [`${r.kind}:${m.key}`, [morphoStation(m, r.kind).id.split(":")[0]]]),
    ),
    // The market-wide mark on the market's station; the account's beside
    // the address.
    markAnchors: { [`zone:${m.key}`]: [MK_X - MK_W / 2 + 14, MK_Y], account: GROUP_ACCOUNT },
  };
}

// ── A vault's map ────────────────────────────────────────────────────────────

const DEP_Y = 130;
const WD_Y = 330;
const VAULT_Y = 230;
const VAULT_W = 190;

function vaultView(v: MorphoRailVaultGroup): RailView {
  const left = ST_X - ST_W / 2;
  const right = ST_X + ST_W / 2;
  const at = railGroupLeft(left, ["Deposit", "Withdraw"], Math.max(onArc(DEP_Y)[0], onArc(WD_Y)[0]));
  const vaultEnd = MK_X + VAULT_W / 2;
  return {
    size: { w: GROUP_W, h: 440 },
    zones: [{ id: "vault", box: { x: at.edge, y: ZONE_TOP, w: GROUP_W - 40 - at.edge, h: 340 } }],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, ARC_C[1]], anchor: "start" } },
    stations: [
      { id: "deposits", at: [ST_X, DEP_Y], shape: "pill", w: ST_W, label: `${v.assetSymbol} deposits` },
      { id: "withdrawals", at: [ST_X, WD_Y], shape: "pill", w: ST_W, label: `${v.assetSymbol} withdrawals` },
      {
        id: "vault",
        at: [MK_X, VAULT_Y],
        shape: "pill",
        w: VAULT_W,
        label: v.name,
        note: v.curator ? ["curated by", v.curator] : ["shared by all", "its depositors"],
        noteAt: [MK_X, VAULT_Y + 30],
        noteAnchor: "middle",
      },
    ],
    tracks: [
      {
        route: `deposit:${v.key}`,
        points: [onArc(DEP_Y), [left - 2, DEP_Y]],
        junction: onArc(DEP_Y),
        pill: at.pill(DEP_Y),
        name: at.name("Deposit", DEP_Y),
      },
      {
        route: `withdraw:${v.key}`,
        points: [onArc(WD_Y), [left - 2, WD_Y]],
        junction: onArc(WD_Y),
        pill: at.pill(WD_Y),
        name: at.name("Withdraw", WD_Y),
      },
    ],
    lanes: [
      {
        id: "deposited",
        points: [
          [right + 2, DEP_Y],
          [MK_X, DEP_Y],
          [MK_X, VAULT_Y - 16],
        ],
        way: "one",
        label: "deposited",
        labelAt: [(right + MK_X) / 2, DEP_Y - 8],
        anchor: "middle",
      },
      {
        id: "withdrawn",
        points: [
          [BORROW_X, VAULT_Y + 14],
          [BORROW_X, WD_Y],
          [right + 2, WD_Y],
        ],
        way: "one",
        label: "withdrawn",
        labelAt: [(right + BORROW_X) / 2, WD_Y - 8],
        anchor: "middle",
      },
      {
        id: "allocated",
        points: [
          [vaultEnd + 2, VAULT_Y],
          [GROUP_W - 130, VAULT_Y],
        ],
        way: "two",
        label: "supplied to markets",
        labelAt: [vaultEnd + 10, VAULT_Y - 8],
      },
    ],
    bundles: [],
    stub: null,
    tags: [
      {
        id: "markets",
        text: "Markets ▸",
        at: [GROUP_W - 128, VAULT_Y - 11],
        w: 88,
        href: false,
        aria: ", outside this map",
      },
    ],
    routeStations: { [`deposit:${v.key}`]: ["deposits"], [`withdraw:${v.key}`]: ["withdrawals"] },
    markAnchors: { account: GROUP_ACCOUNT },
  };
}

/** The view for a group key, or the overview drawn for `state`. */
export function morphoRailView(
  groups: readonly MorphoRailGroup[],
  group: string | null,
  state: RailViewState = RAIL_VIEW_STATE_NONE,
): RailView {
  const g = group ? groups.find((x) => x.key === group) : undefined;
  if (!g || !morphoGroupDrawn(g)) return overviewView(groups, state);
  return g.kind === "vault" ? vaultView(g) : marketView(g, state);
}
