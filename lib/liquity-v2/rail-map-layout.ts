// The Liquity V2 rail map's layout (ui-jobs 875, 948): the shared grammar
// (lib/shared/rail-map/layout.ts) on a Liquity deployment, as data. Two
// views. The overview: the address as a loop; Redemptions above, which
// exchange the stable for collateral with every branch, lowest rate first,
// down a trunk into each branch's Troves; one bundle per branch (Borrow,
// Earn, Surplus claim to its Troves, Stability Pool and Collateral surplus),
// the branches with no counted use gathered into one stub; each branch's
// interest, 75% down into its Stability Pool and 25% out to a trunk down to
// the initiatives; governance below (Stake & vote, the votes that direct
// the initiatives' share); and the routes out of Liquity on the left. The
// branch map: a template every branch fills with its names, its routes and
// the branch's flows (liquidation reserve and gas compensation, redemptions, interest
// and its split, liquidations, surplus). A branch is a row of the config, so
// a fork's map is a config. Since ui-jobs 997 the map page draws the one map
// (lib/liquity-v2/rail-one-map.ts); these two views draw only an event
// page's map (components/protocol/liquity/liquity-event-map.tsx). Pure, and
// imports nothing through `@/`.

import type { RailInk, RailLane, RailView, RailViewState, Pt } from "../shared/rail-map/types";
import {
  RAIL_VIEW_STATE_NONE,
  railGroupLeft,
  railMarksWidth,
  railNameLeftOf,
  railOverview,
} from "../shared/rail-map/layout";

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

/** The branch map's box (an overview's grows with its bundles). */
export const LIQUITY_GROUP_SIZE = { w: 1000, h: 480 } as const;

/** Each branch route's station on the overview and its branch map. */
export const LIQUITY_STATION: Record<(typeof LIQUITY_BRANCH_ROUTES)[number], { id: string; name: string }> = {
  borrow: { id: "troves", name: "Troves" },
  earn: { id: "stability-pool", name: "Stability Pool" },
  surplus: { id: "coll-surplus", name: "Collateral surplus" },
};

/** A branch's stretch on the overview is `branches:<key>`. */
export const LIQUITY_BRANCH_TRACK = "branches:";

/** The Redemptions row, and the room between a column and its trunks. */
const TOP_Y = 60;

/** The Redemptions trunk's stretches down its column: from the top to the
 *  first stop, then from each stop to the next, each with the groups at
 *  the stops below its top, and a last one to `end` past the last stop. */
function trunkStretches(
  stops: { y: number; groups: string[] }[],
  end: number,
): { from: number; to: number; leads: string[] }[] {
  const ys = [...stops].sort((a, b) => a.y - b.y);
  const out: { from: number; to: number; leads: string[] }[] = [];
  let from = TOP_Y;
  ys.forEach((s, i) => {
    out.push({ from, to: s.y, leads: ys.slice(i).flatMap((x) => x.groups) });
    from = s.y;
  });
  if (end > from || out.length === 0) out.push({ from, to: end, leads: [] });
  return out;
}

function overviewView(cfg: LiquityRailConfig, state: RailViewState): RailView {
  const names = { borrow: "Borrow", earn: "Earn", surplus: "Surplus claim" } as const;
  const sym = (k: string) => cfg.branches.find((b) => b.key === k)?.symbol ?? k;
  const base = railOverview({
    groups: cfg.branches.map((b) => ({ key: b.key, short: b.symbol })),
    routes: LIQUITY_BRANCH_ROUTES.map((kind) => ({ kind, name: names[kind] })),
    station: (g, kind) => {
      const st = LIQUITY_STATION[kind as keyof typeof LIQUITY_STATION];
      return { id: `${st.id}:${g}`, label: `${sym(g)} ${st.name}` };
    },
    noun: { one: "branch", many: "branches" },
    state,
    loopX: 330,
    loopR: 110,
    top: TOP_Y + 70,
    // Redeem turns level at TOP_Y, above the loop.
    loopTop: TOP_Y + 30,
    minStationX: 640,
    outside: [
      { route: "other-addresses", name: "Other addresses", leaves: true },
      { route: "pools", name: "Liquidity pools", leaves: true },
      { route: "dex-swaps", name: "DEX swaps", leaves: true },
    ],
  });
  const { loop, stationX: S0, stationW: SW, stationEnd: E, rows, stub } = base;
  const [cx, cy] = loop.c;
  const txr = E + 56;
  const tx25 = E + 180;
  const govY = base.bottom + 70;
  const pilW = 130;
  const top: Pt = [cx, cy - loop.r];
  const bottom: Pt = [cx, cy + loop.r];
  const redeem = railNameLeftOf(S0, TOP_Y, "Redeem", railMarksWidth(state.marks.redeem ?? []));
  const stake = railNameLeftOf(S0, govY, "Stake & vote", railMarksWidth(state.marks["stake-vote"] ?? []));
  const troves = rows.map((r) => ({ key: r.group, t: r.ys[0], s: r.ys[1] }));
  const shut = stub && !stub.open ? stub : null;
  const lastEnd = Math.max(TOP_Y + 40, ...troves.map((r) => r.t), ...(shut ? [shut.at[1]] : []));
  // The gathered branches' 25% leaves the stub's capsule from below.
  const stubOut = shut ? { x: S0 + shut.w - 40, y: shut.at[1] + 30 } : null;
  const ym0 = Math.min(
    ...(troves.length ? [(troves[0].t + troves[0].s) / 2] : []),
    ...(stubOut ? [stubOut.y] : []),
    govY - 60,
  );

  const lanes: RailLane[] = [
    // Redemptions take collateral from every branch, lowest rate first:
    // the trunk, a stub into each branch's Troves and one to the stub.
    // The trunk in stretches, one per branch it passes, each naming the
    // branches below it (`leads`), so each stretch draws apart.
    ...trunkStretches(
      [...troves.map((r) => ({ y: r.t, groups: [r.key] })), ...(shut ? [{ y: shut.at[1], groups: shut.groups }] : [])],
      lastEnd,
    ).map(
      (st, i): RailLane => ({
        id: "lowest-rate",
        points:
          i === 0
            ? [
                [E + 2, TOP_Y],
                [txr, TOP_Y],
                [txr, st.to],
              ]
            : [
                [txr, st.from],
                [txr, st.to],
              ],
        way: "two",
        label: i === 0 ? "lowest rate first" : "",
        labelAt: [txr + 10, TOP_Y + 28],
        leads: st.leads,
      }),
    ),
    ...troves.map(
      (r): RailLane => ({
        id: `lowest-rate:${r.key}`,
        points: [
          [txr, r.t],
          [E + 2, r.t],
        ],
        way: "two",
        label: "",
        labelAt: [txr, r.t],
        hitAt: [(txr + E + 2) / 2, r.t],
      }),
    ),
    ...(shut && S0 + shut.w + 2 < txr
      ? [
          {
            id: "lowest-rate",
            points: [
              [txr, shut.at[1]],
              [S0 + shut.w + 2, shut.at[1]],
            ] as Pt[],
            way: "two" as const,
            label: "",
            labelAt: [txr, shut.at[1]] as Pt,
            leads: shut.groups,
          },
        ]
      : []),
    // Each branch's interest: 75% down into its Stability Pool, 25% out
    // to the initiatives' trunk, under the Redemptions trunk. The stub
    // into the trunk carries no head: the trunk's says where it goes.
    ...troves.flatMap((r, i): RailLane[] => {
      const xi = E - 30;
      const ym = (r.t + r.s) / 2;
      return [
        {
          id: `interest-pool:${r.key}`,
          points: [
            [xi, r.t + 13],
            [xi, r.s - 14],
          ],
          way: "one",
          label: i === 0 ? `${cfg.interest.pool}%` : "",
          labelAt: [xi - 8, ym + 4],
          anchor: "end",
        },
        {
          id: `interest-gov:${r.key}`,
          points: [
            [xi, ym],
            [tx25, ym],
          ],
          way: "two",
          label: i === 0 ? `${cfg.interest.gov}%` : "",
          labelAt: [tx25 - 8, ym - 6],
          anchor: "end",
          ...(ym < lastEnd ? { bridges: [[txr, ym] as Pt] } : {}),
        },
      ];
    }),
    ...(stubOut
      ? [
          {
            id: "gov-interest",
            points: [
              [stubOut.x, stubOut.y - 15],
              [stubOut.x, stubOut.y],
              [tx25, stubOut.y],
            ] as Pt[],
            way: "two" as const,
            label: "",
            labelAt: [tx25, stubOut.y] as Pt,
          },
        ]
      : []),
    {
      id: "gov-interest",
      points: [
        [tx25, ym0],
        [tx25, govY - 15],
      ],
      way: "one",
      label: `${cfg.interest.gov}% of interest`,
      labelAt: [tx25 - 8, govY - 22],
      anchor: "end",
    },
    {
      id: "votes",
      points: [
        [E + 2, govY],
        [tx25 - pilW / 2 - 4, govY],
      ],
      way: "one",
      label: "votes direct it",
      labelAt: [(E + tx25 - pilW / 2) / 2, govY - 8],
      anchor: "middle",
    },
  ];

  return {
    size: { w: tx25 + pilW / 2 + 20, h: govY + 52 },
    zones: [
      { id: "stable", box: { x: S0 - 10, y: TOP_Y - 36, w: txr - S0 + 150, h: 88 } },
      ...base.zones,
      { id: "governance", box: { x: S0 - 10, y: govY - 40, w: tx25 + pilW / 2 + 14 - (S0 - 10), h: 80 } },
    ],
    loop: {
      c: loop.c,
      r: loop.r,
      dot: { at: [cx, cy - 12], r: 18 },
      label: { text: ["This address"], at: [cx, cy + 26] },
    },
    stations: [
      {
        id: "redemptions",
        at: [S0 + SW / 2, TOP_Y],
        shape: "pill",
        w: SW,
        label: "Redemptions",
        note: [`${cfg.stable} for collateral at $1`],
        noteAt: [S0 + SW / 2, TOP_Y + 32],
        noteAnchor: "middle",
      },
      ...base.stations,
      { id: "staking", at: [S0 + SW / 2, govY], shape: "pill", w: SW, label: cfg.staking },
      { id: "initiatives", at: [tx25, govY], shape: "pill", w: pilW, label: cfg.initiatives, router: true },
    ],
    tracks: [
      { route: "redeem", points: [top, [cx, TOP_Y], [S0, TOP_Y]], junction: top, pill: redeem.pill, name: redeem.name },
      ...base.tracks,
      {
        route: "stake-vote",
        points: [bottom, [cx, govY], [S0, govY]],
        junction: bottom,
        pill: stake.pill,
        name: stake.name,
      },
    ],
    lanes,
    bundles: base.bundles,
    stub: base.stub,
    tags: [],
    routeStations: { redeem: ["redemptions"], "stake-vote": ["staking"], ...base.routeStations },
  };
}

// ── The branch map, one template for every branch ───────────────────────────

const ARC_C: Pt = [-230, 270];
const ARC_R = 300;
const onArc = (y: number): Pt => [Math.round((ARC_C[0] + Math.sqrt(ARC_R ** 2 - (y - ARC_C[1]) ** 2)) * 10) / 10, y];

/** The branch map's footpath (decision 0075, ui-jobs 964): from the Troves
 *  station's top up to the batch manager's station above the zone, passing
 *  under the gas compensation flow; the station named as the model names
 *  the footpath ("Batch manager 0x…", ui-jobs 956). */
const DELEGATE_X = 560;
const DELEGATE_Y = 26;

function branchView(cfg: LiquityRailConfig, b: LiquityRailBranch, state: RailViewState): RailView {
  const delegated = state.footpaths?.includes(b.key) === true;
  const borrow = onArc(140);
  const earn = onArc(290);
  const surplus = onArc(420);
  // The zone, the names and the markers as the overview draws them: the
  // zone 10 left of the Collateral surplus, the widest capsule (ui-jobs 965).
  const left = railGroupLeft(415, ["Borrow", "Earn", "Surplus claim"], Math.max(borrow[0], earn[0], surplus[0]));
  return {
    size: LIQUITY_GROUP_SIZE,
    // Its top holds the Gas pool over the Troves; its foot 26 under the
    // last station, as the overview's.
    zones: [{ id: "branch", box: { x: left.edge, y: 52, w: 962 - left.edge, h: 446 - 52 } }],
    loop: { c: ARC_C, r: ARC_R, label: { text: ["This", "address"], at: [6, 256], anchor: "start" } },
    stations: [
      { id: "gas-pool", at: [460, 80], shape: "pill", w: 90, label: "Gas pool" },
      { id: "troves", at: [520, 140], shape: "pill", w: 200, label: `${b.symbol} ${LIQUITY_STATION.borrow.name}` },
      { id: "interest-router", at: [740, 140], shape: "pill", w: 120, label: "Interest router", router: true },
      {
        id: "stability-pool",
        at: [520, 290],
        shape: "pill",
        w: 190,
        label: `${b.symbol} ${LIQUITY_STATION.earn.name}`,
        note: ["if the pool is empty,", "other Troves take the debt"],
        noteAt: [520, 322],
        noteAnchor: "middle",
      },
      {
        id: "coll-surplus",
        at: [520, 420],
        shape: "pill",
        w: 210,
        label: `${b.symbol} ${LIQUITY_STATION.surplus.name}`,
      },
      ...(delegated
        ? [
            {
              id: "delegate",
              at: [DELEGATE_X, DELEGATE_Y] as Pt,
              shape: "dot" as const,
              label: state.footpathNames?.[b.key] ?? "Batch manager",
              party: true as const,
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
              [DELEGATE_X, 126],
              [DELEGATE_X, DELEGATE_Y + 7],
            ],
          },
        ]
      : [],
    tracks: [
      {
        route: `borrow:${b.key}`,
        points: [borrow, [420, 140]],
        junction: borrow,
        pill: left.pill(140),
        name: left.name("Borrow", 140),
      },
      {
        route: `earn:${b.key}`,
        points: [earn, [425, 290]],
        junction: earn,
        pill: left.pill(290),
        name: left.name("Earn", 290),
      },
      // Value moves one way on a surplus claim: to the address.
      {
        route: `surplus:${b.key}`,
        points: [
          [415, 420],
          [surplus[0] + 16, 420],
        ],
        junction: surplus,
        pill: left.pill(420),
        name: left.name("Surplus claim", 420),
        head: true,
      },
    ],
    lanes: [
      {
        id: "gas-deposit",
        points: [
          [440, 94],
          [440, 126],
        ],
        way: "two",
        label: "liquidation reserve, back on close",
        // Right of its line, inside the zone, clear of the batch manager's
        // footpath (ui-jobs 965).
        labelAt: [448, 106],
        labelLines: ["liquidation reserve,", "back on close"],
      },
      {
        id: "gas-comp",
        points: [
          [505, 80],
          [858, 80],
        ],
        way: "one",
        label: "gas compensation on liquidation",
        labelAt: [690, 72],
        anchor: "middle",
        // The batch manager's footpath passes beneath.
        ...(delegated ? { bridges: [[DELEGATE_X, 80] as Pt] } : {}),
      },
      {
        // Down to the Troves left of the rate mark's count (ui-jobs 965).
        id: "from-redemptions",
        points: [
          [828, 110],
          [578, 110],
          [578, 126],
        ],
        way: "two",
        label: "lowest rate first",
        labelAt: [700, 104],
        anchor: "middle",
        hitAt: [612, 110],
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
          [617, 290],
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
        hitAt: [500, 188],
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
    bundles: [],
    stub: null,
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

/** The view for a branch key, or the overview drawn for `state`. */
export function liquityRailView(
  cfg: LiquityRailConfig,
  branch: string | null,
  state: RailViewState = RAIL_VIEW_STATE_NONE,
): RailView {
  const b = branch ? cfg.branches.find((x) => x.key === branch) : undefined;
  return b ? branchView(cfg, b, state) : overviewView(cfg, state);
}
