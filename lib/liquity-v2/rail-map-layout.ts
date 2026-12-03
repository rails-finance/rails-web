// The Liquity V2 rail map's fixed layout (ui-jobs 875): the Polaris map's
// grammar (lib/polaris/rail-map-layout.ts) on a Liquity deployment, as data.
// Two views. The overview: the address as a loop, the stable's zone (its
// Redeem route to Redemptions, which exchange the stable for collateral with
// every branch, lowest rate first), one card per branch (its Borrow, Earn and
// Surplus claim), Governance (Stake & vote to the staking station, the
// interest share to the initiatives) and Outside (Trove NFT transfers, pools
// and DEX swaps). The branch map: a template every branch fills with its
// names, its Borrow, Earn and Surplus claim routes and the branch's flows
// (gas deposit and compensation, redemptions, interest and its split,
// liquidations, surplus). A branch is a row of the config, so a fork's map
// is a config. Pure, and imports nothing through `@/`.

import type { RailCard, RailInk, RailTrack, RailView, Pt } from "../shared/rail-map/types";
import { railOnCircleX, railOnCircleY, railOutsideColumn } from "../shared/rail-map/layout";

/** One branch as the map names it: its key (`?branch=`, lower-cased), the
 *  collateral's symbol and its line colour. */
export interface LiquityRailBranch {
  key: string;
  symbol: string;
  colour: RailInk;
}

/** What a Liquity deployment fills in: its branches, its stable, the
 *  interest split, the governance it pays and the words for "Liquity". */
export interface LiquityRailConfig {
  /** "Liquity V2". */
  protocol: string;
  /** "Liquity", the outside zone's and the stations' name. */
  short: string;
  stable: string;
  branches: readonly LiquityRailBranch[];
  /** The interest split, in percent: the Stability Pool's and governance's. */
  interest: { pool: number; gov: number };
  /** The staking station ("LQTY staking") and what the votes direct
   *  ("PIL initiatives"; its edge tag "PIL"). */
  staking: string;
  initiatives: string;
  initiativesTag: string;
}

/** The route kinds every branch has, in its card's order. */
export const LIQUITY_BRANCH_ROUTES = ["borrow", "earn", "surplus"] as const;

/** The view boxes. */
export const LIQUITY_RAIL_SIZES = { overview: { w: 1000, h: 600 }, group: { w: 1000, h: 480 } } as const;

/** A branch's stretch on the overview is `branches:<key>`. */
export const LIQUITY_BRANCH_TRACK = "branches:";

const LOOP_C: Pt = [350, 320];
const LOOP_R = 110;
const CARD = { x: 566, y0: 170, w: 330, h: 86, step: 98 } as const;
/** Redemptions' trunk down the right of the cards, clear of the Branches
 *  zone's name, which ends 14 to its left (ui-jobs 947). */
const TRUNK_X = 950;
/** Where a zone's name ends on the right. */
const ZONE_END = 936;

function overviewView(cfg: LiquityRailConfig): RailView {
  const cards: RailCard[] = cfg.branches.map((b, i) => ({
    market: b.key,
    x: CARD.x,
    y: CARD.y0 + i * CARD.step,
    w: CARD.w,
    h: CARD.h,
  }));
  const branchesBottom = CARD.y0 + cfg.branches.length * CARD.step;
  const govY = branchesBottom + 74;
  const onX = (x: number, side: -1 | 1) => railOnCircleX(LOOP_C, LOOP_R, x, side);
  const onY = (y: number, side: -1 | 1) => railOnCircleY(LOOP_C, LOOP_R, y, side);
  const branchTracks: RailTrack[] = cards.map((c) => {
    const y = c.y + c.h / 2;
    const j = onY(y, 1);
    return { route: `${LIQUITY_BRANCH_TRACK}${c.market}`, points: [j, [c.x, y]], junction: j };
  });
  const top = onX(350, -1);
  const bottom = onX(350, 1);
  const lastMid = cards.length ? cards[cards.length - 1].y + CARD.h / 2 : 300;
  // Outside: the three routes spread over the left column, each named above
  // its line (ui-jobs 947).
  const outside = railOutsideColumn({ c: LOOP_C, r: LOOP_R }, [
    { id: "other-addresses", label: "Other addresses", y: 170, jy: 270 },
    { id: "pools", label: "Liquidity pools", y: 320, jy: 320 },
    { id: "dex-swaps", label: "DEX swaps", y: 470, jy: 370 },
  ]);
  return {
    zones: [
      {
        id: "stable",
        label: cfg.stable,
        box: { x: 400, y: 16, w: 562, h: 100 },
        labelAt: [ZONE_END, 36],
        anchor: "end",
      },
      {
        id: "branches",
        label: "Branches",
        box: { x: 556, y: 140, w: 406, h: branchesBottom - 140 },
        labelAt: [ZONE_END, 160],
        anchor: "end",
      },
      {
        id: "governance",
        label: "Governance",
        box: { x: 400, y: govY - 48, w: 562, h: 96 },
        labelAt: [ZONE_END, govY - 28],
        anchor: "end",
      },
      { id: "outside", label: `Outside ${cfg.short}`, labelAt: [0, 110] },
    ],
    loop: { c: LOOP_C, r: LOOP_R, dot: { at: [350, 308], r: 18 }, label: { text: ["This address"], at: [350, 346] } },
    stations: [
      {
        id: "redemptions",
        at: [560, 60],
        shape: "dot",
        label: "Redemptions",
        labelAt: [544, 46],
        anchor: "end",
        note: [`${cfg.stable} for collateral at $1`],
        noteAt: [576, 76],
        noteAnchor: "start",
      },
      {
        id: "staking",
        at: [560, govY],
        shape: "dot",
        label: cfg.staking,
        labelAt: [544, govY - 14],
        anchor: "end",
      },
      { id: "initiatives", at: [800, govY], shape: "pill", w: 130, label: cfg.initiatives, router: true },
      ...outside.stations,
    ],
    tracks: [
      { route: "redeem", points: [top, [350, 60], [551, 60]], junction: top, pill: [450, 60] },
      ...branchTracks,
      { route: "stake-vote", points: [bottom, [350, govY], [551, govY]], junction: bottom, pill: [450, govY] },
      ...outside.tracks,
    ],
    lanes: [
      // Redemptions take collateral from every branch, lowest rate first:
      // the trunk, and a stub into each branch's card.
      {
        id: "lowest-rate",
        points: [
          [569, 60],
          [TRUNK_X, 60],
          [TRUNK_X, lastMid],
        ],
        way: "two",
        label: "lowest rate first",
        labelAt: [760, 54],
        anchor: "middle",
      },
      ...cards.map((c) => ({
        id: `lowest-rate:${c.market}`,
        points: [
          [TRUNK_X, c.y + c.h / 2],
          [c.x + c.w + 2, c.y + c.h / 2],
        ] as Pt[],
        way: "two" as const,
        label: "",
        labelAt: [TRUNK_X, c.y + c.h / 2] as Pt,
      })),
      {
        id: "gov-interest",
        points: [
          [800, branchesBottom],
          [800, govY - 14],
        ],
        way: "one",
        label: `${cfg.interest.gov}% of interest`,
        labelAt: [792, govY - 30],
        anchor: "end",
      },
      {
        id: "votes",
        points: [
          [569, govY],
          [735, govY],
        ],
        way: "one",
        label: "votes direct it",
        labelAt: [652, govY - 8],
        anchor: "middle",
      },
    ],
    cards,
    tags: [],
    routeStations: {
      redeem: ["redemptions"],
      "stake-vote": ["staking"],
      "other-addresses": ["other-addresses"],
      pools: ["pools"],
      "dex-swaps": ["dex-swaps"],
    },
  };
}

// ── The branch map, one template for every branch ───────────────────────────

const ARC_C: Pt = [-230, 270];
const ARC_R = 300;
const onArc = (y: number): Pt => [Math.round((ARC_C[0] + Math.sqrt(ARC_R ** 2 - (y - ARC_C[1]) ** 2)) * 10) / 10, y];

function branchView(cfg: LiquityRailConfig, b: LiquityRailBranch): RailView {
  const borrow = onArc(140);
  const earn = onArc(290);
  const surplus = onArc(420);
  return {
    zones: [
      {
        id: "branch",
        label: `${b.symbol} branch`,
        box: { x: 150, y: 52, w: 812, h: 412 },
        labelAt: [950, 452],
        anchor: "end",
      },
    ],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, 256], anchor: "start" } },
    stations: [
      { id: "gas-pool", at: [470, 80], shape: "pill", w: 100, label: "Gas pool" },
      { id: "troves", at: [520, 140], shape: "pill", w: 200, label: `${b.symbol} Troves` },
      { id: "interest-router", at: [740, 140], shape: "pill", w: 120, label: "Interest router", router: true },
      {
        id: "stability-pool",
        at: [520, 290],
        shape: "pill",
        w: 150,
        label: "Stability Pool",
        note: ["if the pool is empty,", "other Troves take the debt"],
        noteAt: [520, 322],
        noteAnchor: "middle",
      },
      { id: "coll-surplus", at: [520, 420], shape: "pill", w: 200, label: "Collateral surplus" },
    ],
    tracks: [
      {
        route: `borrow:${b.key}`,
        points: [borrow, [420, 140]],
        junction: borrow,
        pill: [205, 140],
        name: { text: "Borrow", at: [160, 126] },
        caption: { text: "open, adjust, change rate, close; a delegate can set the rate", at: [160, 170] },
      },
      {
        route: `earn:${b.key}`,
        points: [earn, [445, 290]],
        junction: earn,
        pill: [205, 290],
        name: { text: "Earn", at: [160, 276] },
        caption: { text: "deposit, withdraw, claim yield and gains", at: [160, 320] },
      },
      // Value moves one way on a surplus claim: to the address.
      {
        route: `surplus:${b.key}`,
        points: [
          [420, 420],
          [surplus[0] + 16, 420],
        ],
        junction: surplus,
        pill: [205, 420],
        name: { text: "Surplus claim", at: [160, 406] },
        caption: { text: "the collateral a liquidation left over", at: [160, 450] },
        head: true,
      },
    ],
    lanes: [
      {
        id: "gas-deposit",
        points: [
          [470, 94],
          [470, 126],
        ],
        way: "two",
        label: "gas deposit, back on close",
        labelAt: [462, 114],
        anchor: "end",
      },
      {
        id: "gas-comp",
        points: [
          [520, 80],
          [858, 80],
        ],
        way: "one",
        label: "gas compensation on liquidation",
        labelAt: [690, 72],
        anchor: "middle",
      },
      {
        id: "from-redemptions",
        points: [
          [828, 110],
          [590, 110],
          [590, 126],
        ],
        way: "two",
        label: "lowest rate first",
        labelAt: [700, 104],
        anchor: "middle",
      },
      {
        id: "interest",
        points: [
          [620, 140],
          [680, 140],
        ],
        way: "one",
        label: "interest",
        labelAt: [650, 132],
        anchor: "middle",
      },
      {
        id: "interest-gov",
        points: [
          [800, 140],
          [868, 140],
        ],
        way: "one",
        label: `${cfg.interest.gov}%`,
        labelAt: [834, 132],
        anchor: "middle",
      },
      {
        id: "interest-pool",
        points: [
          [740, 154],
          [740, 290],
          [595, 290],
        ],
        way: "one",
        label: `${cfg.interest.pool}%`,
        labelAt: [748, 230],
      },
      {
        id: "liquidations",
        points: [
          [500, 154],
          [500, 276],
        ],
        way: "one",
        label: "liquidations",
        labelAt: [492, 230],
        anchor: "end",
      },
      {
        id: "surplus",
        points: [
          [610, 154],
          [610, 406],
        ],
        way: "one",
        label: "surplus",
        labelAt: [618, 372],
      },
    ],
    cards: [],
    tags: [
      { id: "liquidator", text: "liquidator ▸", at: [860, 69], w: 90, href: false, aria: ", outside this map" },
      { id: "from-redemptions", text: "◂ from Redemptions", at: [828, 99], w: 130 },
      { id: "to-initiatives", text: `${cfg.initiativesTag} ▸`, at: [870, 129], w: 64 },
    ],
    routeStations: {
      [`borrow:${b.key}`]: ["troves"],
      [`earn:${b.key}`]: ["stability-pool"],
      [`surplus:${b.key}`]: ["coll-surplus"],
    },
  };
}

/** The view for a branch key, or the overview. */
export function liquityRailView(cfg: LiquityRailConfig, branch: string | null): RailView {
  const b = branch ? cfg.branches.find((x) => x.key === branch) : undefined;
  return b ? branchView(cfg, b) : overviewView(cfg);
}
