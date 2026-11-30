// The Polaris map's layout (ui-jobs 873): every place and every possible
// edge, the same for each address. lib/polaris/peth-map-fill.ts fills it per
// address. The map draws a box for each place the address transacted with
// directly (ui-jobs 927): ETH and WETH paid into or out of the zap count in
// the zap router's box. The bonding curve, which the zaps trade through, has
// its box under the zap router's, with the curve's fee to the fee router a
// line in it (Miles, 30 Nov 2026). A zap between
// ETH and another token makes no pETH row (ui-jobs 881), so no box stands for
// USDp, GOLDp or POLAR. Pure, and imports nothing through `@/`, so
// scripts/test loads it directly.

import { MAP_HOLDER, type MapEdge, type MapLayout, type MapNode } from "../shared/protocol-map/types";

const P = "polaris";

/** The node ids the fill writes to. */
export const PM = {
  eth: `${P}:eth`,
  fee: `${P}:fee`,
  zap: `${P}:zap`,
  curve: `${P}:curve`,
  outside: `${P}:outside`,
  cdp: `${P}:cdp`,
  sp: `${P}:sp`,
  loan: `${P}:loan`,
  splitter: `${P}:splitter`,
  pools: `${P}:pools`,
  svpeth: `${P}:svpeth`,
  morpho: `${P}:morpho`,
} as const;

/** The name of the stablecoin deposit pools, on the map's box and in its
 *  explanation (Ruled 28 Nov 2026: Polaris's docs say "Earn Pool"; the rest of
 *  the explorer says it too since ui-jobs 876). */
export const POLARIS_POOL_NAME = "Earn Pools";

/** The name of the loans against fpETH, on the map's box and in its
 *  explanation (Ruled 28 Nov 2026: Polaris's docs say "Floor Loans",
 *  docs.polaris.finance/architecture/reserve-loans). The loan pages say it too
 *  since ui-jobs 879; their route stays `/reserve-loans`. */
export const POLARIS_LOAN_NAME = "Floor Loans";

/** One loan: "Floor Loan". */
export const POLARIS_LOAN_ONE = POLARIS_LOAN_NAME.replace(/s$/, "");

/** The edge between two nodes, by its one spelling. */
export const pmEdge = (from: string, to: string): string => `${from}->${to}`;

const nodes: MapNode[] = [
  { id: PM.eth, band: "source", title: "ETH and WETH", blurb: "outside Polaris" },
  {
    id: PM.fee,
    band: "source",
    title: "Fee router",
    blurb: "burns bonding-curve fees and rebuys reward pETH for CDP minters and svpETH holders",
  },
  {
    id: PM.zap,
    band: "source",
    title: "Zap router",
    throughWords: "zap router",
    blurb: "one-click trades between ETH and Polaris tokens",
  },
  {
    id: PM.curve,
    band: "source",
    title: "Bonding curve",
    blurb: "mints and burns pETH against ETH",
    via: PM.zap,
  },
  {
    id: PM.outside,
    band: "source",
    title: "Other addresses",
    blurb: "wallets and contracts outside Polaris that sent or received pETH, fpETH or vpETH",
  },
  { id: MAP_HOLDER, band: "holder", title: "This address", blurb: "", nowLabel: "holds now" },
  { id: PM.cdp, band: "mechanism", title: "CDPs", blurb: "lock pETH, mint USDp or GOLDp", nowLabel: "collateral now" },
  {
    id: PM.sp,
    band: "mechanism",
    title: POLARIS_POOL_NAME,
    blurb: "deposit USDp or GOLDp, earn pETH",
    nowLabel: "deposited now",
  },
  {
    id: PM.loan,
    band: "mechanism",
    title: POLARIS_LOAN_NAME,
    blurb: "borrow reserve ETH against fpETH",
    nowLabel: "collateral now",
  },
  {
    id: PM.splitter,
    band: "mechanism",
    title: "Splitter",
    blurb: "splits pETH into fpETH and vpETH, and merges them back",
  },
  {
    id: PM.pools,
    band: "mechanism",
    // "Liquidity pools", so the box reads apart from the Earn Pools.
    title: "Liquidity pools",
    blurb: "Curve pETH/fpETH/vpETH, Uniswap pETH/POLAR and pETH/WETH",
    // The address's share of each pool's pETH reserve only: the other side
    // of each pair is not counted.
    nowLabel: "its share of the pools' pETH",
  },
  {
    id: PM.svpeth,
    band: "mechanism",
    title: "svpETH vault",
    blurb: "stake vpETH; the vault supplies it to Morpho",
    nowLabel: "held now",
  },
  {
    id: PM.morpho,
    band: "mechanism",
    title: "Morpho Blue",
    blurb: "vpETH market; only its vpETH moves are shown",
  },
];

const edge = (from: string, to: string, places: string[], box?: MapEdge["box"]): MapEdge => ({
  id: pmEdge(from, to),
  protocol: P,
  from,
  to,
  places,
  ...(box !== undefined ? { box } : {}),
});

/** Both directions between the address and a place, from the address first. */
const pair = (node: string, places: string[]): MapEdge[] => [
  edge(MAP_HOLDER, node, places),
  edge(node, MAP_HOLDER, places),
];

/** Where each place kind (ui-jobs 872's `place.kind`) sits on the map. Rows
 *  with no place that moved pETH to or from another address count under
 *  "transfer". */
export const PM_NODE_OF_PLACE: Record<string, string> = {
  zap: PM.zap,
  curve: PM.curve,
  transfer: PM.outside,
  cdp: PM.cdp,
  sp_deposit: PM.sp,
  loan: PM.loan,
  splitter: PM.splitter,
  venue: PM.pools,
  svpeth: PM.svpeth,
  morpho: PM.morpho,
};

export const POLARIS_MAP_LAYOUT: MapLayout = {
  id: P,
  nodes,
  // A vpETH or svpETH is not about one ETH: the side sum leaves them out
  // (star.ts, THE SIDE RULE; Miles, 30 Nov 2026).
  sideUncounted: ["vpETH", "svpETH"],
  edges: [
    // The address's ETH and WETH paid into the zap, and paid back out.
    edge(PM.eth, PM.zap, ["zap"], { node: PM.zap, toHolder: false }),
    edge(PM.zap, PM.eth, ["zap"], { node: PM.zap, toHolder: true }),
    // The zap router's trades through the curve run both ways: WETH into
    // its reserve and pETH back, or pETH in and WETH back.
    { ...edge(PM.zap, PM.curve, ["zap"]), twoWay: true },
    edge(PM.curve, PM.fee, ["zap", "curve"]),
    ...pair(PM.zap, ["zap"]),
    ...pair(PM.curve, ["curve"]),
    ...pair(PM.outside, ["transfer"]),
    ...pair(PM.cdp, ["cdp"]),
    ...pair(PM.sp, ["sp_deposit"]),
    ...pair(PM.loan, ["loan"]),
    ...pair(PM.splitter, ["splitter"]),
    ...pair(PM.pools, ["venue"]),
    ...pair(PM.svpeth, ["svpeth"]),
    ...pair(PM.morpho, ["morpho"]),
  ],
};

/** The address's box's accessible name, in the short form the page's heading
 *  uses: "This address, 0xc513…acc2". */
export const pethMapHolderName = (address: string): string =>
  `This address, ${address.slice(0, 6)}…${address.slice(-4)}`;
