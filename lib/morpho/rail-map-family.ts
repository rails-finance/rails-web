// Morpho on Ethereum as a rail map family (ui-jobs 963). Its groups are the
// markets the address used (`?market=<key>`, "usdc-wsteth-86"), each with
// Supply, Borrow and Collateral, and the MetaMorpho vaults it holds
// ("vault-steakusdc"), each with Deposit and Withdraw, in shades of the
// group's colour; each group stands in a titled zone of its own; its fixed
// line is Outside (Jubilee grey); its views are
// lib/morpho/rail-map-layout.ts's. A market's colour is its collateral's and
// a vault's its asset's, from Aave V3's table, so an asset reads the same on
// every lending map, but for an asset too pale for three shades (WBTC).
//
// NOT COUNTED. Rails stores no Morpho Blue FlashLoan events, so Flash loans
// is never counted; Other addresses (vault share transfers) is not counted
// until the answer carries them. A vault whose history the answer does not
// store (its `counts`, "not stored") has no Deposit or Withdraw: its zone
// says so. A vault's zone is never gathered into a stub (`keepsOpen`).
//
// Pure, and imports nothing through `@/`.

import type { RailFamily } from "../shared/rail-map/family";
import type { RailInk, RailNotCountedRule, RailViewFacts } from "../shared/rail-map/types";
import { railShadeColour } from "../shared/rail-map/layout";
import { aaveReserveColour } from "../aave-v3/rail-map-family";
import {
  MORPHO_GROUP_ROUTES,
  MORPHO_GROUP_TRACK,
  MORPHO_ROUTE_NAMES,
  morphoGroupDrawn,
  morphoGroupRoutes,
  morphoRailView,
  type MorphoRailGroup,
} from "./rail-map-layout";

const ETHEREUM_CHAIN_ID = 1;

/** The view facts Morpho's rules read: whether the answer counts vault routes. */
export interface MorphoRailFacts extends RailViewFacts {
  vaultsServed: boolean;
}

export type MorphoRouteKind =
  | "supply"
  | "borrow"
  | "collateral"
  | "settle"
  | "deposit"
  | "withdraw"
  | "transfers"
  | "as-liquidator"
  | "flash-loans";

export const MORPHO_ROUTE_NAME: Record<MorphoRouteKind, string> = {
  ...(MORPHO_ROUTE_NAMES as Record<"supply" | "borrow" | "collateral" | "settle" | "deposit" | "withdraw", string>),
  transfers: "Other addresses",
  "as-liquidator": "As liquidator",
  "flash-loans": "Flash loans",
};

/** The pop-up words that name the protocol. Morpho's map writes Morpho's;
 *  a family drawn on it (Lido Lend) passes its own, on the model's context
 *  and to `morphoRailFamily`. */
export interface MorphoRailCopy {
  /** The Flash loans station. */
  flashLoans: string;
  /** The Flash loans route's not-counted line. */
  flashLoansNotCounted: string;
  /** The line a footpath's pop-up and its mark open their closing note with. */
  authorizationsNotCounted: string;
  /** A vault's station; `family` null where the answer names none (an
   *  older Morpho answer, whose vaults are MetaMorpho's). */
  vault: (g: { curator: string | null; family: "metamorpho" | "vault-v2" | null }) => string;
  /** A vault's Allocated flow. */
  allocated: (assetSymbol: string) => string;
  /** A market's station; `lltv` in words ("86%"). */
  market: (lltv: string) => string;
  /** The route the flow receipts cite as their source. */
  via: string;
}

/** The routes the rail answer cannot see. */
export const MORPHO_NOT_COUNTED: Partial<Record<MorphoRouteKind, RailNotCountedRule>> = {
  "flash-loans": {
    when: "always",
    short: "Rails’ ledger does not record Morpho flash loans yet, so this count can be short.",
  },
  transfers: {
    when: "always",
    short: "Rails’ ledger does not record vault share transfers yet, so this count can be short.",
  },
  deposit: {
    when: "vaults-unserved",
    short: "Rails does not count this vault’s deposits yet, so this count can be short.",
  },
  withdraw: {
    when: "vaults-unserved",
    short: "Rails does not count this vault’s withdrawals yet, so this count can be short.",
  },
};

/** Morpho's pop-up words. */
export const MORPHO_RAIL_COPY: MorphoRailCopy = {
  flashLoans: "Loans taken from Morpho and repaid in one transaction.",
  flashLoansNotCounted: MORPHO_NOT_COUNTED["flash-loans"]!.short,
  authorizationsNotCounted: "Rails does not record Morpho authorizations yet.",
  vault: (g) =>
    `${g.family === "vault-v2" ? "A Morpho Vault V2" : "A MetaMorpho vault"}: its depositors share what it holds, which its curator${g.curator ? `, ${g.curator},` : ""} spreads over Morpho markets.`,
  allocated: (sym) =>
    `The vault supplies its ${sym} to the Morpho markets its curator chose, and takes it back for withdrawals.`,
  market: (lltv) =>
    `The Morpho market itself: one loan token, one collateral token, one oracle, one interest rate model and one LLTV (${lltv}).`,
  via: "GET /api/morpho/rail/<address>",
};

/** What touches each flow: route ids ("borrow:*" any group), or a signal
 *  ("debt:<k>", a delegate's borrow on the address's debt; "liquidated:<k>";
 *  "bad-debt:<k>"). `{m}` is the group map's group. */
export const MORPHO_LANE_RULES: Record<string, readonly string[]> = {
  "lent-out": ["supply:{m}"],
  interest: ["supply:{m}", "borrow:{m}", "debt:{m}"],
  borrowed: ["borrow:{m}", "debt:{m}"],
  "bad-debt": ["bad-debt:{m}"],
  seized: ["liquidated:{m}"],
  repaid: ["liquidated:{m}"],
  deposited: ["deposit:{m}"],
  withdrawn: ["withdraw:{m}"],
  allocated: ["deposit:{m}", "withdraw:{m}"],
};

/** The fixed line: Outside, Jubilee grey, as Aave V3's. */
export const MORPHO_RAIL_LINES: Record<"outside", RailInk> = {
  outside: { light: "#5F6468", dark: "#A0A5A9", ink: "#5F6468" },
};

/** The assets whose Aave V3 colour is too pale for a market's three
 *  shades to stay apart: WBTC takes the Metropolitan line's magenta. */
const THREE_SHADES: Record<string, RailInk> = {
  wbtc: { light: "#9B0056", dark: "#DA6FA8" },
};

/** A group's colour: a market's collateral's, a vault's asset's. */
export const morphoGroupColour = (g: MorphoRailGroup): RailInk => {
  const sym = g.kind === "vault" ? g.assetSymbol : g.collateralSymbol;
  return (g.kind === "market" ? THREE_SHADES[sym.toLowerCase()] : undefined) ?? aaveReserveColour(sym);
};

/** A route's colour: a group route takes its group's shade for its place
 *  in that group's routes, the same in every view. */
export function morphoRouteColour(groups: readonly MorphoRailGroup[], kind: string, key: string | null): string {
  const g = groups.find((x) => x.key === key);
  const i = morphoGroupRoutes(g).indexOf(kind);
  return g && i >= 0 ? railShadeColour(g.key, i) : "outside";
}

/** A group's name in words: a market's title, a vault's name. */
export const morphoGroupName = (g: MorphoRailGroup): string => (g.kind === "vault" ? g.name : g.title);

/** The Morpho rail map family over these groups. */
export function morphoRailFamily(
  groups: readonly MorphoRailGroup[],
  copy: MorphoRailCopy = MORPHO_RAIL_COPY,
): RailFamily<MorphoRailFacts> {
  const by = (k: string) => groups.find((g) => g.key === k);
  return {
    notCounted:
      copy === MORPHO_RAIL_COPY
        ? MORPHO_NOT_COUNTED
        : { ...MORPHO_NOT_COUNTED, "flash-loans": { when: "always", short: copy.flashLoansNotCounted } },
    notCountedApplies: (rule, view) => rule.when === "vaults-unserved" && !view.vaultsServed,
    laneRules: MORPHO_LANE_RULES,
    id: "morpho",
    chainId: ETHEREUM_CHAIN_ID,
    protocol: { icon: "morpho", name: "Morpho" },
    groupParam: "market",
    groupTrackPrefix: MORPHO_GROUP_TRACK,
    // A vault with no routes is a zone alone, with no map of its own.
    groups: groups.filter(morphoGroupDrawn).map((g) => ({
      key: g.key,
      name: morphoGroupName(g),
      short: morphoGroupName(g),
      noun: g.kind,
      heading: g.kind === "vault" ? `${g.name} vault` : `${g.title} market`,
      colour: morphoGroupColour(g),
      // A vault's zone draws its routes, counted or not.
      ...(g.kind === "vault" ? { keepsOpen: true } : {}),
    })),
    groupRoutes: MORPHO_GROUP_ROUTES,
    groupRoutesOf: (k) => morphoGroupRoutes(by(k)),
    lines: MORPHO_RAIL_LINES,
    view: (group, state) => morphoRailView(groups, group, state),
    keySwatches: (group) => {
      const own = groups
        .filter((g) => morphoGroupDrawn(g) && (group == null || g.key === group))
        .map((g) => {
          const kinds = morphoGroupRoutes(g);
          return {
            colour: `market:${g.key}`,
            name: `${morphoGroupName(g)}: ${kinds.map((k) => MORPHO_ROUTE_NAMES[k]).join(", ")}`,
            stack: kinds.map((_, i) => railShadeColour(g.key, i)),
          };
        });
      if (group) return own;
      return [...own, { colour: "outside", name: "Outside Morpho" }];
    },
    words: {
      groups: "markets and vaults",
      mapLabel: "Morpho rail map",
      openGroup: "Open a market or a vault for its full map.",
      keyOpens: "A market’s or a vault’s box opens its map",
      keyParty: {
        badge: "Person badge: a delegate acted on this address’s position",
        where: "the delegate’s line is on the market map",
      },
      keyMark: "Delegate mark: another account acted on this address’s position",
      holderAria: "open this address",
      holderEmpty: "This map shows how this address used Morpho.",
      partialNoun: "transactions",
    },
  };
}
