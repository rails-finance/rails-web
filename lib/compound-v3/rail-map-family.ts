// Compound V3 as a rail map family (ui-jobs 963), on Ethereum, Base or
// Arbitrum. Three deployments take it, each a setting (`CompoundV3RailSetting`):
// Ethereum's three Comets, Base's five and Arbitrum's four, which differ in chain, api root, markets,
// Bulkers, explorer links (by chainId) and session. Its groups are the
// markets the address used (`?market=<key>`, the catalog's slug: "usdc",
// "weth", "usdt"; on Base "usdbc", "aero", "usds" too; on Arbitrum "usdce"), each a Comet with Supply and Borrow of its base asset, a
// Collateral route per collateral asset the address used and Transfer where
// it moved a balance to or from another account there, in shades of the
// market's colour (its base asset's, from Aave V3's table, so an asset reads
// the same on every lending map); each market stands in a titled zone; its
// fixed line is Outside (Jubilee grey); its views are
// lib/compound-v3/rail-map-layout.ts's.
//
// NOT COUNTED. Rails's rail answer does not record reward claims or the
// address's absorbs of other accounts, so those routes are not counted in
// every view.
//
// Pure, and imports nothing through `@/`.

import type { RailFamily } from "../shared/rail-map/family";
import type { RailInk, RailNotCountedRule, RailViewFacts } from "../shared/rail-map/types";
import { railShadeColour } from "../shared/rail-map/layout";
import { aaveReserveColour } from "../aave-v3/rail-map-family";
import {
  COMPOUND_GROUP_TRACK,
  compoundGroupRoutes,
  compoundMarketName,
  compoundRailView,
  compoundRouteName,
  type CompoundRailMarketGroup,
} from "./rail-map-layout";

/** A Comet as the map names it: its key (the catalog's slug), base symbol,
 *  base token, base decimals and label. */
export interface CompoundV3RailMarket {
  key: string;
  baseSymbol: string;
  baseToken: string;
  baseDecimals: number;
  label: string;
}

/** One Compound V3 deployment's map: where it is read and how it is named. */
export interface CompoundV3RailSetting {
  chain: "ethereum" | "base" | "arbitrum";
  chainId: 1 | 8453 | 42161;
  /** The api root the rail answer hangs from. */
  apiRoot: "/api/compound" | "/api/compound-base" | "/api/compound-v3-arbitrum";
  /** Its Comets, in the catalog's order. */
  markets: readonly CompoundV3RailMarket[];
  /** Its Bulkers: a withdrawal to one is the owner's, with no arrow out. */
  bulkers: readonly string[];
  /** The explorer's route: its position pages are under it. */
  explorerPath: "/ethereum/compound-v3" | "/base/compound-v3" | "/arbitrum/compound-v3";
  /** The family's session on the roster. */
  session: "compound" | "compound-base" | "compound-v3-arbitrum";
  /** Where a balance in the holdings comes from: Ethereum's event view,
   *  Base's block state (the balance Rails read at the block), or
   *  Arbitrum's position read (the Comet as the position page read it). */
  holdings: "event-view" | "block-state" | "position-read";
}

/** Ethereum's three Comets, in the catalog's order (lib/compound/asset-catalog.ts
 *  `COMPOUND_MARKETS`); its Bulkers, the current one (lib/compound/bulkers.ts)
 *  and v1. */
export const COMPOUND_V3_ETHEREUM_RAIL: CompoundV3RailSetting = {
  chain: "ethereum",
  chainId: 1,
  apiRoot: "/api/compound",
  markets: [
    {
      key: "usdc",
      baseSymbol: "USDC",
      baseToken: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      baseDecimals: 6,
      label: "cUSDCv3",
    },
    {
      key: "weth",
      baseSymbol: "WETH",
      baseToken: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      baseDecimals: 18,
      label: "cWETHv3",
    },
    {
      key: "usdt",
      baseSymbol: "USDT",
      baseToken: "0xdac17f958d2ee523a2206206994597c13d831ec7",
      baseDecimals: 6,
      label: "cUSDTv3",
    },
  ],
  bulkers: ["0xa397a8c2086c554b531c02e29f3291c9704b00c7", "0x74a81f84268744a40febc48f8b812a1f188d80c3"],
  explorerPath: "/ethereum/compound-v3",
  session: "compound",
  holdings: "event-view",
};

/** Base's five Comets, in the catalog's order (lib/compound-base/asset-catalog.ts
 *  `BASE_MARKETS`); its Bulker (lib/compound/bulkers.ts). */
export const COMPOUND_V3_BASE_RAIL: CompoundV3RailSetting = {
  chain: "base",
  chainId: 8453,
  apiRoot: "/api/compound-base",
  markets: [
    {
      key: "usdc",
      baseSymbol: "USDC",
      baseToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      baseDecimals: 6,
      label: "cUSDCv3",
    },
    {
      key: "weth",
      baseSymbol: "WETH",
      baseToken: "0x4200000000000000000000000000000000000006",
      baseDecimals: 18,
      label: "cWETHv3",
    },
    {
      key: "usds",
      baseSymbol: "USDS",
      baseToken: "0x820c137fa70c8691f0e44dc420a5e53c168921dc",
      baseDecimals: 18,
      label: "cUSDSv3",
    },
    {
      key: "aero",
      baseSymbol: "AERO",
      baseToken: "0x940181a94a35a4569e4529a3cdfb74e38fd98631",
      baseDecimals: 18,
      label: "cAEROv3",
    },
    {
      key: "usdbc",
      baseSymbol: "USDbC",
      baseToken: "0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca",
      baseDecimals: 6,
      label: "cUSDbCv3",
    },
  ],
  bulkers: ["0x78d0677032a35c63d142a48a2037048871212a8c"],
  explorerPath: "/base/compound-v3",
  session: "compound-base",
  holdings: "block-state",
};

/** Arbitrum's four Comets, in the catalog's order (lib/compound-arbitrum/asset-catalog.ts
 *  `ARBITRUM_MARKETS`); its Bulker, compound-finance/comet@f766f51
 *  deployments/arbitrum/{usdc,usdc.e,usdt,weth}/roots.json:6. */
export const COMPOUND_V3_ARBITRUM_RAIL: CompoundV3RailSetting = {
  chain: "arbitrum",
  chainId: 42161,
  apiRoot: "/api/compound-v3-arbitrum",
  markets: [
    {
      key: "usdc",
      baseSymbol: "USDC",
      baseToken: "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
      baseDecimals: 6,
      label: "cUSDCv3",
    },
    {
      key: "usdce",
      baseSymbol: "USDC.e",
      baseToken: "0xff970a61a04b1ca14834a43f5de4533ebddb5cc8",
      baseDecimals: 6,
      label: "cUSDCev3",
    },
    {
      key: "usdt",
      baseSymbol: "USD₮0",
      baseToken: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9",
      baseDecimals: 6,
      label: "cUSDTv3",
    },
    {
      key: "weth",
      baseSymbol: "WETH",
      baseToken: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
      baseDecimals: 18,
      label: "cWETHv3",
    },
  ],
  bulkers: ["0xbde8f31d2ddda895264e27dd990fab3dc87b372d"],
  explorerPath: "/arbitrum/compound-v3",
  session: "compound-v3-arbitrum",
  holdings: "position-read",
};

/** The setting of a chain. */
export const compoundV3RailSetting = (chain: CompoundV3RailSetting["chain"] = "ethereum"): CompoundV3RailSetting =>
  chain === "base"
    ? COMPOUND_V3_BASE_RAIL
    : chain === "arbitrum"
      ? COMPOUND_V3_ARBITRUM_RAIL
      : COMPOUND_V3_ETHEREUM_RAIL;

/** The routes the rail answer cannot see. */
export const COMPOUND_NOT_COUNTED: Partial<Record<string, RailNotCountedRule>> = {
  rewards: { when: "always", short: "Rails’s ledger does not record reward claims yet, so this count can be short." },
  "as-absorber": {
    when: "always",
    short: "Rails’s ledger does not record this address’s absorbs of other accounts yet, so this count can be short.",
  },
};

/** What touches each flow: route ids, or a signal ("absorbed:<m>", the
 *  address's debt absorbed; "seized-<asset>:<m>", a collateral seized in an absorb). `{m}`
 *  is the market map's market. */
export function compoundLaneRules(groups: readonly CompoundRailMarketGroup[]): Record<string, readonly string[]> {
  const seized = [...new Set(groups.flatMap((g) => g.collateral.map((c) => c.kind.slice("collateral-".length))))];
  return {
    "lent-out": ["supply:{m}"],
    borrowed: ["borrow:{m}"],
    interest: ["supply:{m}", "borrow:{m}"],
    "to-reserves": ["borrow:{m}"],
    absorbed: ["absorbed:{m}"],
    ...Object.fromEntries(seized.map((s) => [`seized-${s}`, [`seized-${s}:{m}`]])),
  };
}

/** The fixed line: Outside, Jubilee grey, as Aave V3's. */
export const COMPOUND_RAIL_LINES: Record<"outside", RailInk> = {
  outside: { light: "#5F6468", dark: "#A0A5A9", ink: "#5F6468" },
};

/** Base's and Arbitrum's base assets the shared table does not name, each its
 *  own line's colour so no two markets share the maroon every other asset
 *  takes: USDbC and USDC.e, each a bridged USDC, the Central line's red; AERO
 *  the Trams' green; USDS the Circle line's yellow; USD₮0, Tether's
 *  Arbitrum USDT, USDT's green. */
const COMPOUND_BASE_COLOUR: Record<string, RailInk> = {
  usdbc: { light: "#DC241F", dark: "#F0504B" },
  "usdc.e": { light: "#DC241F", dark: "#F0504B" },
  "usd₮0": aaveReserveColour("usdt"),
  aero: { light: "#84B817", dark: "#A3D13B", ink: "#4F7A0A", cased: true },
  usds: { light: "#FFD300", dark: "#FFD300", ink: "#8A6D00", cased: true },
};

/** A market's colour: its base asset's, from Aave V3's table, or Base's own
 *  for an asset that table does not name. */
export const compoundGroupColour = (g: Pick<CompoundRailMarketGroup, "baseSymbol">): RailInk =>
  COMPOUND_BASE_COLOUR[g.baseSymbol.toLowerCase()] ?? aaveReserveColour(g.baseSymbol);

/** A route's colour: a market route takes its market's shade for its place
 *  in that market's routes, the same in every view. */
export function compoundRouteColour(
  groups: readonly CompoundRailMarketGroup[],
  kind: string,
  key: string | null,
): string {
  const g = groups.find((x) => x.key === key);
  const i = compoundGroupRoutes(g).indexOf(kind);
  return g && i >= 0 ? railShadeColour(g.key, i) : "outside";
}

/** The Compound V3 rail map family over these markets, on its deployment. */
export function compoundRailFamily(
  groups: readonly CompoundRailMarketGroup[],
  setting: CompoundV3RailSetting = COMPOUND_V3_ETHEREUM_RAIL,
): RailFamily<RailViewFacts> {
  const by = (k: string) => groups.find((g) => g.key === k);
  return {
    notCounted: COMPOUND_NOT_COUNTED,
    laneRules: compoundLaneRules(groups),
    id: "compound-v3",
    chainId: setting.chainId,
    protocol: { icon: "compound", name: "Compound V3" },
    groupParam: "market",
    groupTrackPrefix: COMPOUND_GROUP_TRACK,
    groups: groups.map((g) => ({
      key: g.key,
      name: compoundMarketName(g),
      short: g.baseSymbol,
      noun: "market",
      heading: compoundMarketName(g),
      colour: compoundGroupColour(g),
    })),
    groupRoutes: [...new Set(groups.flatMap((g) => compoundGroupRoutes(g)))],
    groupRoutesOf: (k) => compoundGroupRoutes(by(k)),
    lines: COMPOUND_RAIL_LINES,
    view: (group, state) => compoundRailView(groups, group, state),
    keySwatches: (group) => {
      const own = groups
        .filter((g) => group == null || g.key === group)
        .map((g) => {
          const kinds = compoundGroupRoutes(g);
          const names = kinds.map((k) =>
            k.startsWith("collateral-")
              ? `${g.collateral.find((c) => c.kind === k)?.symbol ?? "Asset"} collateral`
              : compoundRouteName(k),
          );
          return {
            colour: `market:${g.key}`,
            name: `${compoundMarketName(g)}: ${names.join(", ")}`,
            stack: kinds.map((_, i) => railShadeColour(g.key, i)),
          };
        });
      if (group) return own;
      return [...own, { colour: "outside", name: "Outside Compound" }];
    },
    words: {
      groups: "markets",
      mapLabel: "Compound V3 rail map",
      openGroup: "Open a market for its full map.",
      keyOpens: "A market’s box opens its map",
      holderAria: "open this address",
      holderEmpty: "This map shows how this address used Compound V3; its positions are on its wallet page.",
      partialNoun: "transactions",
    },
  };
}
