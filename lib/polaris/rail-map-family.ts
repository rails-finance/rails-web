// Polaris as a rail map family (ui-jobs 875): its markets as the groups
// (`?market=`), its fixed lines and two views (rail-map-layout.ts), its
// route-state rules (rail-map.ts, POLARIS_RULES) and the words its map says.
// The svpETH route runs on two stretches: its Swap router stretch
// ("svpeth:zap") carries the pill where every one of its transactions came
// through the Swap router, else the direct stretch does.

import type { RailFamily } from "../shared/rail-map/family";
import { SEPOLIA_CHAIN_ID } from "../shared/chains";
import { RAIL_LINE_COLOURS, RAIL_MARKET_ROUTES, RAIL_MARKETS, railKeySwatches, railView } from "./rail-map-layout";
import {
  POLARIS_RULES,
  RAIL_ROUTER_LINE,
  RAIL_ROUTER_NAME,
  RAIL_TX_ZAP_POOLS_LINE,
  polarisTrackState,
  railRouterUnroutedLine,
  type RailViewFacts,
} from "./rail-map";

export const POLARIS_RAIL: RailFamily<RailViewFacts> = {
  ...POLARIS_RULES,
  id: "polaris",
  chainId: SEPOLIA_CHAIN_ID,
  protocol: { icon: "polaris", name: "Polaris" },
  groupParam: "market",
  groupTrackPrefix: "markets:",
  groups: RAIL_MARKETS.map((m) => ({
    key: m.key,
    name: `${m.stable} market`,
    short: m.stable,
    noun: "market",
    colour: m.colour,
  })),
  groupRoutes: RAIL_MARKET_ROUTES,
  lines: RAIL_LINE_COLOURS,
  view: railView,
  keySwatches: railKeySwatches,
  trackRouteId: (t) => (t === "svpeth:zap" ? "svpeth" : t),
  trackState: polarisTrackState,
  pillOn: (t, r) => {
    const zapOnly = r.id === "svpeth" && r.state === "used" && r.direct === 0;
    return t === "svpeth:zap" ? zapOnly : !zapOnly;
  },
  words: {
    groups: "markets",
    mapLabel: "Polaris rail map",
    openGroup: "Open a market for its full map.",
    keyOpens: "A market’s box opens its map",
    holderAria: "open this address: what it holds now and the curve’s price",
    holderEmpty: "Rails could not read what this address holds or the curve’s price.",
    partialNoun: "ledger transactions",
    txZapLine: RAIL_TX_ZAP_POOLS_LINE,
    router: { name: RAIL_ROUTER_NAME, line: RAIL_ROUTER_LINE, unrouted: railRouterUnroutedLine },
  },
};
