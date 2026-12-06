// Compound V3 on Ethereum as a rail map family (ui-jobs 963). Its groups are
// the markets the address used (`?market=<key>`, the catalog's slug: "usdc",
// "weth", "usdt"), each a Comet with Supply and Borrow of its base asset, a
// Collateral route per collateral asset the address used and Transfer where
// it moved a balance to or from another account there, in shades of the
// market's colour (its base asset's, from Aave V3's table, so an asset reads
// the same on every lending map); each market stands in a titled zone of its
// own; its fixed line is Outside (Jubilee grey); its views are
// lib/compound-v3/rail-map-layout.ts's.
//
// NOT COUNTED. Rails' rail answer does not record reward claims or the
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

const ETHEREUM_CHAIN_ID = 1;

/** The routes the rail answer cannot see. */
export const COMPOUND_NOT_COUNTED: Partial<Record<string, RailNotCountedRule>> = {
  rewards: { when: "always", short: "Rails’ ledger does not record reward claims yet, so this count can be short." },
  "as-absorber": {
    when: "always",
    short: "Rails’ ledger does not record this address’s absorbs of other accounts yet, so this count can be short.",
  },
};

/** What touches each flow: route ids, or a signal ("funded:<m>", another
 *  account's supply to the address's base; "absorbed:<m>", its debt
 *  absorbed; "seized-<asset>:<m>", a collateral seized in an absorb). `{m}`
 *  is the market map's market. */
export function compoundLaneRules(groups: readonly CompoundRailMarketGroup[]): Record<string, readonly string[]> {
  const seized = [...new Set(groups.flatMap((g) => g.collateral.map((c) => c.kind.slice("collateral-".length))))];
  return {
    "lent-out": ["supply:{m}", "funded:{m}"],
    borrowed: ["borrow:{m}"],
    interest: ["supply:{m}", "funded:{m}", "borrow:{m}"],
    "to-reserves": ["borrow:{m}"],
    absorbed: ["absorbed:{m}"],
    ...Object.fromEntries(seized.map((s) => [`seized-${s}`, [`seized-${s}:{m}`]])),
  };
}

/** The fixed line: Outside, Jubilee grey, as Aave V3's. */
export const COMPOUND_RAIL_LINES: Record<"outside", RailInk> = {
  outside: { light: "#5F6468", dark: "#A0A5A9", ink: "#5F6468" },
};

/** A market's colour: its base asset's. */
export const compoundGroupColour = (g: Pick<CompoundRailMarketGroup, "baseSymbol">): RailInk =>
  aaveReserveColour(g.baseSymbol);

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

/** The Compound V3 rail map family over these markets. */
export function compoundRailFamily(groups: readonly CompoundRailMarketGroup[]): RailFamily<RailViewFacts> {
  const by = (k: string) => groups.find((g) => g.key === k);
  return {
    notCounted: COMPOUND_NOT_COUNTED,
    laneRules: compoundLaneRules(groups),
    id: "compound-v3",
    chainId: ETHEREUM_CHAIN_ID,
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
      keyParty: {
        badge: "Person badge: another account supplied to this address’s position",
        where: "its line is on the market map",
      },
      holderAria: "open this address",
      holderEmpty: "This map shows how this address used Compound V3; its positions are on its wallet page.",
      partialNoun: "transactions",
    },
  };
}
