// A Liquity deployment as a rail map family (ui-jobs 875): Liquity V2 today
// (lib/liquity-v2/rail-map.ts, LIQUITY_V2_RAIL), each fork later from its own
// config (branches, stable, interest split, chain). The branches are the
// groups (`?branch=`), each route of a branch a shade of its colour; the
// lines are Redeem (Central red), Stake & vote (Metropolitan magenta) and
// Outside (Jubilee grey); the loop is the shared neutral ink; the views are
// lib/liquity-v2/rail-map-layout.ts's, drawn on an event page's map; the map
// page draws the one map (ui-jobs 997).
//
// NOT COUNTED. Rails' rail answer does not record a surplus claim, staking
// and voting, or pool and DEX activity, so those routes are not counted in
// every view; a flow whose rule names one of them is not counted unless
// something counted touched it. Borrow's Multiply share (a second marker,
// ui-jobs 960) shows only once the answer serves it (`multiplyServed`);
// until then Borrow carries its count alone. Earn and Surplus claim never
// carry one.
//
// Pure, and imports nothing through `@/`.

import type { ChainId } from "../shared/chains";
import type { RailFamily } from "../shared/rail-map/family";
import type { RailInk, RailNotCountedRule, RailViewFacts } from "../shared/rail-map/types";
import { railShadeColour } from "../shared/rail-map/layout";
import {
  LIQUITY_BRANCH_ROUTES,
  LIQUITY_BRANCH_TRACK,
  liquityRailView,
  type LiquityRailConfig,
} from "../liquity-v2/rail-map-layout";

/** What a Liquity map is drawn over: the shared facts, and whether the
 *  answer serves which Borrow transactions came through Multiply. */
export interface LiquityViewFacts extends RailViewFacts {
  multiplyServed: boolean;
}

/** The route kinds. A branch route's id is `<kind>:<branch key>`. `rate`
 *  is no route the map draws: a rate-only Borrow hit (ui-jobs 964), which
 *  counts on the Troves station's rate mark instead. */
export type LiquityRouteKind =
  | "borrow"
  | "rate"
  | "earn"
  | "surplus"
  | "redeem"
  | "stake-vote"
  | "other-addresses"
  | "pools"
  | "dex-swaps";

export const LIQUITY_ROUTE_NAME: Record<LiquityRouteKind, string> = {
  borrow: "Borrow",
  rate: "Interest rate",
  earn: "Earn",
  surplus: "Surplus claim",
  redeem: "Redeem",
  "stake-vote": "Stake & vote",
  "other-addresses": "Other addresses",
  pools: "Liquidity pools",
  "dex-swaps": "DEX swaps",
};

/** The routes the rail answer cannot see. */
export function liquityNotCounted(
  cfg: Pick<LiquityRailConfig, "staking">,
): Partial<Record<LiquityRouteKind, RailNotCountedRule>> {
  return {
    surplus: {
      when: "always",
      short: "Rails’ ledger does not record a surplus claim yet, so this count can be short.",
      lane: "Rails’ ledger does not record a surplus claim yet, so the map can’t say whether this address touched this flow.",
    },
    "stake-vote": {
      when: "always",
      short: `Rails’ ledger does not record ${cfg.staking} or votes, so this count can be short.`,
      lane: `Rails’ ledger does not record ${cfg.staking} or votes, so the map can’t say whether this address touched this flow.`,
    },
    pools: { when: "always", short: "Rails’ ledger does not record pool deposits, so this count can be short." },
    "dex-swaps": { when: "always", short: "Rails’ ledger does not record DEX swaps, so this count can be short." },
  };
}

/** What touches each flow: route ids ("borrow:*" any branch), or a signal
 *  ("redeemed:<b>", a Trove of the address redeemed against; "liquidated:<b>";
 *  "sp-gain:<b>", a liquidation's collateral to its deposit; "interest:<b>",
 *  a Trove of the address held on the branch). `{m}` is the branch map's
 *  branch. */
export function liquityLaneRules(branchKeys: readonly string[]): Record<string, readonly string[]> {
  return {
    // The overview.
    "lowest-rate": ["redeem", "redeemed:*"],
    ...Object.fromEntries(branchKeys.map((k) => [`lowest-rate:${k}`, ["redeem", `redeemed:${k}`]])),
    "gov-interest": ["borrow:*", "interest:*"],
    votes: ["stake-vote"],
    // The branch map.
    "gas-deposit": ["borrow:{m}"],
    "gas-comp": ["liquidated:{m}"],
    "from-redemptions": ["redeemed:{m}"],
    interest: ["borrow:{m}", "interest:{m}"],
    "interest-gov": ["borrow:{m}", "interest:{m}"],
    "interest-pool": ["borrow:{m}", "earn:{m}", "interest:{m}"],
    liquidations: ["liquidated:{m}", "sp-gain:{m}"],
    surplus: ["liquidated:{m}", "surplus:{m}"],
  };
}

/** The fixed lines (London Underground): Redeem Central red, Stake & vote
 *  Metropolitan magenta, Outside Jubilee grey. scripts/test/rail-map.test.mjs
 *  checks each against the canvases. */
export const LIQUITY_RAIL_LINES: Record<"redeem" | "stake" | "outside", RailInk> = {
  redeem: { light: "#DC241F", dark: "#F0504B" },
  stake: { light: "#9B0056", dark: "#E36AA5" },
  outside: { light: "#5F6468", dark: "#A0A5A9", ink: "#5F6468" },
};

/** A route's colour: a branch route takes its branch's shade for its
 *  place in the bundle (Borrow the colour, Earn and Surplus claim lighter),
 *  the same in every view. */
export function liquityRouteColour(kind: string, branch: string | null): string {
  switch (kind) {
    case "borrow":
    case "earn":
    case "surplus":
      return railShadeColour(branch ?? "", LIQUITY_BRANCH_ROUTES.indexOf(kind));
    case "redeem":
      return "redeem";
    case "stake-vote":
      return "stake";
    default:
      return "outside";
  }
}

/** A Liquity deployment's rail map family. */
export function liquityRailFamily(
  cfg: LiquityRailConfig & { id: string; chainId: ChainId; protocolIcon?: string },
): RailFamily<LiquityViewFacts> {
  return {
    notCounted: liquityNotCounted(cfg),
    laneRules: liquityLaneRules(cfg.branches.map((b) => b.key)),
    id: cfg.id,
    chainId: cfg.chainId,
    protocol: cfg.protocolIcon ? { icon: cfg.protocolIcon, name: cfg.protocol } : undefined,
    groupParam: "branch",
    groupTrackPrefix: LIQUITY_BRANCH_TRACK,
    groups: cfg.branches.map((b) => ({
      key: b.key,
      name: `${b.symbol} branch`,
      short: b.symbol,
      noun: "branch",
      colour: b.colour,
    })),
    groupRoutes: LIQUITY_BRANCH_ROUTES,
    lines: LIQUITY_RAIL_LINES,
    view: (group, state) => liquityRailView(cfg, group, state),
    keySwatches: (group) => {
      const branches = cfg.branches
        .filter((b) => group == null || b.key === group)
        .map((b) => ({
          colour: `market:${b.key}`,
          name: `${b.symbol}: Borrow, Earn, Surplus claim`,
          stack: LIQUITY_BRANCH_ROUTES.map((_, i) => railShadeColour(b.key, i)),
        }));
      if (group) return branches;
      return [
        ...branches,
        { colour: "redeem", name: "Redeem" },
        { colour: "stake", name: "Stake & vote" },
        { colour: "outside", name: `Outside ${cfg.short}` },
      ];
    },
    words: {
      groups: "branches",
      mapLabel: `${cfg.protocol} rail map`,
      openGroup: "Open a branch for its full map.",
      keyOpens: "A branch’s box opens its map",
      keyParty: {
        badge: "Person badge: a batch manager sets this rate",
        where: "the batch manager’s line is on the branch map",
      },
      holderAria: "open this address",
      holderEmpty: `This map shows how this address used ${cfg.protocol}; its positions are on its wallet page.`,
      partialNoun: "transactions",
    },
  };
}
