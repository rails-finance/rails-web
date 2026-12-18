// The swaps shape (rails-ops standards/rail-map-shapes.md section 4.5): a
// band per token the wallet traded; a station per path the protocol keeps
// apart (direct trades, ETH sells, trades for Aave); trades in the wallet's
// ink both ways, no strands; every path meeting the settlement contract's
// trunk. Pure, and imports only types.

import type { RailShapeBand, RailShapeTemplate } from "./types";

const PATHS = [
  { id: "direct", label: "Direct trades" },
  { id: "eth-flow", label: "ETH sells" },
  { id: "aave", label: "Trades for Aave" },
];

export function railSwapsTemplate(band: RailShapeBand): RailShapeTemplate {
  const paths = PATHS.filter((p) => !band.stations || band.stations.includes(p.id));
  return {
    slots: paths.map((p) => ({ id: p.id, label: band.words?.[p.id] ?? p.label })),
    routes: paths.map((p) => ({ kind: `trade-${p.id}`, label: "Trades", to: p.id, sides: [] })),
    flows: paths.map((p) => ({ id: `settle-${p.id}`, from: { slot: p.id }, to: { trunk: "settlement" }, label: "" })),
    taps: [],
    actors: {},
    // No position page: a trade leaves nothing held.
    positions: [],
  };
}
