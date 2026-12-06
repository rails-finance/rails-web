// Aave V3 on Ethereum as a rail map family (ui-jobs 963). Its groups are
// reserves within a market (`?reserve=<market>-<symbol>`, "core-weth"),
// each with Supply (to the reserve's supply) and Borrow (to its debt), in
// two shades of the reserve's colour; its zones are the markets, each
// titled; its fixed line is Outside (Jubilee grey); its views are
// lib/aave-v3/rail-map-layout.ts's. A reserve's colour is its asset's, the
// same in every market and, where Liquity V2 set it, the same as there:
// WETH Piccadilly blue, wstETH a DLR teal, rETH London Overground orange;
// the rest London Underground lines the map did not use yet (USDC
// Elizabeth, USDT District, weETH Bakerloo, WBTC Hammersmith & City pink,
// GHO Victoria, DAI Waterloo & City), every other reserve a Weaver maroon.
// scripts/test/rail-map.test.mjs checks each against the canvases.
//
// NOT COUNTED. Rails' rail answer does not record reward claims, flash loans
// or the address's liquidations of others, so those routes are not counted
// in every view; nor which transactions went through a swap adapter, so the
// Swap adapter carries no count.
//
// SparkLend runs the same Pool: its family is this one over its deployment
// (lib/spark/rail-map-family.ts), one market and its words.
// Aave V4 draws on it too (lib/aave-v4/rail-map-family.ts): a market per
// spoke, reserves by id, no Other addresses route, and its third party, an
// account acting for the position, in its words (`AaveRailThird`).
//
// Pure, and imports nothing through `@/`.

import type { RailFamily } from "../shared/rail-map/family";
import type { RailInk, RailNotCountedRule, RailViewFacts } from "../shared/rail-map/types";
import { railShadeColour } from "../shared/rail-map/layout";
import {
  AAVE_RESERVE_ROUTES,
  AAVE_V3_RAIL,
  AAVE_RESERVE_TRACK,
  aaveRailView,
  type AaveRailDeployment,
  type AaveRailMarket,
  type AaveRailReserve,
  type AaveRailRoster,
} from "./rail-map-layout";

const ETHEREUM_CHAIN_ID = 1;

/** The route kinds. A reserve route's id is `<kind>:<reserve key>`. */
export type AaveRouteKind = "supply" | "borrow" | "transfers" | "rewards" | "as-liquidator" | "flash-loans";

export const AAVE_ROUTE_NAME: Record<AaveRouteKind, string> = {
  supply: "Supply",
  borrow: "Borrow",
  transfers: "Other addresses",
  rewards: "Rewards",
  "as-liquidator": "As liquidator",
  "flash-loans": "Flash loans",
};

/** The routes the rail answer cannot see. */
export const AAVE_NOT_COUNTED: Partial<Record<AaveRouteKind, RailNotCountedRule>> = {
  rewards: { when: "always", short: "Rails’ ledger does not record reward claims yet, so this count can be short." },
  "as-liquidator": {
    when: "always",
    short: "Rails’ ledger does not record this address’s liquidations of others yet, so this count can be short.",
  },
  "flash-loans": {
    when: "always",
    short: "Rails’ ledger does not record flash loans yet, so this count can be short.",
  },
};

/** The Swap adapter's pop-up line while the answer does not count it. */
export const AAVE_SWAP_ADAPTER_NOT_COUNTED =
  "Rails’ ledger does not record which transactions went through a swap adapter yet, so the map gives it no count.";

/** What touches each flow: route ids ("borrow:*" any reserve), or a signal
 *  ("debt:<r>", a delegate's borrow on the address's debt; "liquidated:<r>";
 *  "bad-debt:<r>"). `{m}` is the reserve map's reserve. */
export function aaveLaneRules(keys: readonly string[]): Record<string, readonly string[]> {
  return {
    // The overview.
    "reserve-factor": ["borrow:*", "debt:*"],
    ...Object.fromEntries(keys.map((k) => [`reserve-factor:${k}`, [`borrow:${k}`, `debt:${k}`]])),
    // The reserve map.
    "lent-out": ["supply:{m}"],
    interest: ["supply:{m}"],
    borrowed: ["borrow:{m}", "debt:{m}"],
    "to-treasury": ["borrow:{m}", "debt:{m}"],
    seized: ["liquidated:{m}"],
    fee: ["liquidated:{m}"],
    umbrella: ["bad-debt:{m}"],
  };
}

/** The fixed line: Outside, Jubilee grey, as Liquity V2's. */
export const AAVE_RAIL_LINES: Record<"outside", RailInk> = {
  outside: { light: "#5F6468", dark: "#A0A5A9", ink: "#5F6468" },
};

/** A reserve's colour by its asset's symbol, lower-cased. */
const COLOUR: Record<string, RailInk> = {
  weth: { light: "#003688", dark: "#5C85E0" },
  wsteth: { light: "#00A4A7", dark: "#2BC4C6", ink: "#00787A", cased: true },
  reth: { light: "#EE7C0E", dark: "#F28C28", ink: "#C2410C", cased: true },
  usdc: { light: "#6950A1", dark: "#9D88D9" },
  usdt: { light: "#00782A", dark: "#3FB868" },
  weeth: { light: "#B36305", dark: "#E08A3C", ink: "#8F4F04" },
  wbtc: { light: "#F3A9BB", dark: "#F3A9BB", ink: "#B03A5B", cased: true },
  gho: { light: "#0098D4", dark: "#3DB5E8", ink: "#00719E", cased: true },
  dai: { light: "#95CDBA", dark: "#95CDBA", ink: "#2F7A64", cased: true },
};
/** Every other reserve's colour: Weaver maroon. */
const OTHER: RailInk = { light: "#823A62", dark: "#D47AAD" };

export const aaveReserveColour = (symbol: string): RailInk => COLOUR[symbol.toLowerCase()] ?? OTHER;

/** A reserve's group key: its market and its symbol, lower-cased, kept to
 *  what a CSS custom property's name takes ("core-weth", "core-btcb"). */
export const aaveRailGroupKey = (market: string, symbol: string): string =>
  `${market}-${symbol.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;

/** A reserve's id in its market, where the deployment names reserves by
 *  id (the map's reserve "main/4" is 4). */
export const aaveReserveIdOf = (reserve: string): string => reserve.slice(reserve.indexOf("/") + 1);

/** The map's reserves: the roster's (the markets page's read), market by
 *  market, then each one `extra` names that the roster does not hold (an
 *  answer's reserve, or every reserve where the roster did not load), in
 *  its market. A symbol a market already uses takes its address's head as
 *  well. `delegates`: each reserve key's delegates, short. */
export function aaveRailReserves(
  roster: AaveRailRoster | null,
  extra: readonly { market: AaveRailMarket; address: string; symbol: string }[] = [],
  delegates: Readonly<Record<string, string[]>> = {},
  dep: AaveRailDeployment = AAVE_V3_RAIL,
): AaveRailReserve[] {
  const out: AaveRailReserve[] = [];
  for (const m of dep.markets) {
    const rows = [
      ...(roster?.reserves[m.key] ?? []),
      ...extra.filter((x) => x.market === m.key).map((x) => ({ ...x, bonus: null, reserveFactor: null })),
    ];
    // Reserves by id take the spoke's order, so a twin's key is stable.
    if (dep.reserveIds === "id")
      rows.sort((x, y) => Number(aaveReserveIdOf(x.address)) - Number(aaveReserveIdOf(y.address)));
    for (const { symbol, address, bonus, reserveFactor } of rows) {
      const a = address.toLowerCase();
      if (out.some((r) => r.market === m.key && r.address === a)) continue;
      let key = aaveRailGroupKey(m.key, symbol);
      if (out.some((r) => r.key === key))
        key = `${key}-${dep.reserveIds === "id" ? `r${aaveReserveIdOf(a)}` : a.slice(2, 8)}`;
      out.push({ key, market: m.key, address: a, symbol, bonus, reserveFactor });
    }
  }
  // A market whose one symbol names two reserves tags each with its id.
  if (dep.reserveIds === "id")
    for (const r of out)
      if (out.some((x) => x !== r && x.market === r.market && x.symbol === r.symbol))
        r.tag = `reserve ${aaveReserveIdOf(r.address)}`;
  for (const r of out) if (delegates[`${r.market}:${r.address}`]) r.delegates = delegates[`${r.market}:${r.address}`];
  return out;
}

/** A route's colour: a reserve route takes its reserve's shade for its
 *  place (Supply the colour, Borrow lighter), the same in every view. */
export function aaveRouteColour(kind: string, reserve: string | null): string {
  if (kind === "supply" || kind === "borrow")
    return railShadeColour(reserve ?? "", (AAVE_RESERVE_ROUTES as readonly string[]).indexOf(kind));
  return "outside";
}

/** The Aave V3 rail map family over these reserves; `dep` another
 *  deployment of the Pool (SparkLend's). */
export function aaveRailFamily(
  reserves: readonly AaveRailReserve[],
  dep: AaveRailDeployment = AAVE_V3_RAIL,
): RailFamily<RailViewFacts> {
  const marketName = (m: string) => dep.markets.find((x) => x.key === m)?.name ?? m;
  /** A reserve's name: its market and symbol, and its tag where it has one. */
  const nameOf = (r: AaveRailReserve) => `${marketName(r.market)} · ${r.symbol}${r.tag ? ` · ${r.tag}` : ""}`;
  return {
    notCounted: AAVE_NOT_COUNTED,
    laneRules: aaveLaneRules(reserves.map((r) => r.key)),
    id: dep.id,
    chainId: (dep.chainId ?? ETHEREUM_CHAIN_ID) as RailFamily["chainId"],
    protocol: { icon: dep.id, name: dep.name },
    groupParam: "reserve",
    groupTrackPrefix: AAVE_RESERVE_TRACK,
    groups: reserves.map((r) => ({
      key: r.key,
      name: nameOf(r),
      short: r.symbol,
      noun: "reserve",
      heading: nameOf(r),
      colour: aaveReserveColour(r.symbol),
    })),
    groupRoutes: AAVE_RESERVE_ROUTES,
    lines: AAVE_RAIL_LINES,
    view: (group, state) => aaveRailView(reserves, group, state, dep),
    keySwatches: (group) => {
      const own = reserves
        .filter((r) => group == null || r.key === group)
        .map((r) => ({
          colour: `market:${r.key}`,
          name: `${nameOf(r)}: Supply, Borrow`,
          stack: AAVE_RESERVE_ROUTES.map((_, i) => railShadeColour(r.key, i)),
        }));
      if (group) return own;
      return [...own, { colour: "outside", name: `Outside ${dep.house}` }];
    },
    words: {
      groups: "reserves",
      mapLabel: `${dep.name} rail map`,
      openGroup: "Open a reserve for its full map.",
      keyOpens: "A reserve’s box opens its map",
      keyParty: dep.third?.key ?? {
        badge: "Person badge: another party borrowed on this address’s credit",
        where: "the delegate’s line is on the reserve map",
      },
      holderAria: "open this address",
      holderEmpty: `This map shows how this address used ${dep.name}; its positions are on its wallet page.`,
      partialNoun: "transactions",
      ...(dep.swapAdapter
        ? {
            router: {
              name: "Swap adapter",
              line: `${dep.house}’s swap adapters move a position from one reserve to another in one transaction: a collateral swap, a debt swap or a repay with collateral.`,
              unrouted: (n: number, count: number) =>
                `${n.toLocaleString("en-US")} of the ${count.toLocaleString("en-US")} reached no route.`,
            },
          }
        : {}),
    },
  };
}
