// The CDP shape (rails-ops standards/rail-map-shapes.md section 4.1): a band
// per collateral branch; the position (one station, both sides), the earning
// pool, the leftover collateral; Borrow, Earn and the surplus claim; the
// liquidation offset, the surplus and the interest split east of them, the
// interest's lines service lines; the liquidation reserve's service line to
// the gas pool, on to the liquidator where one took it; Redemptions and
// Liquidators tapping the position. Pure, and imports only types.

import type { RailShapeBand, RailShapeSlot, RailShapeTemplate } from "./types";

const SLOTS: RailShapeSlot[] = [
  { id: "position", label: "Troves" },
  { id: "pool", label: "Stability Pool" },
  { id: "surplus", label: "Collateral surplus" },
];

export function railCdpTemplate(band: RailShapeBand): RailShapeTemplate {
  const has = (id: string) => !band.stations || band.stations.includes(id);
  return {
    slots: SLOTS.filter((s) => has(s.id)).map((s) => ({ ...s, label: band.words?.[s.id] ?? s.label })),
    routes: [
      { kind: "borrow", label: "Borrow", to: "position", sides: ["collateral", "debt"] },
      { kind: "earn", label: "Earn", to: "pool", sides: ["collateral", "paid-in"] },
      { kind: "claim", label: "Surplus claim", to: "surplus", sides: ["collateral"], toWallet: true },
    ],
    split: "position",
    flows: [
      { id: "interest", from: { slot: "position" }, to: { split: true }, label: "interest", service: true },
      { id: "pool-share", from: { split: true }, to: { slot: "pool" }, label: "", service: true },
      { id: "fee-share", from: { split: true }, to: { trunk: "fees" }, label: "", service: true },
      { id: "offset", from: { slot: "position" }, to: { slot: "pool" }, label: "liquidations", act: "liquidator" },
      { id: "surplus", from: { slot: "position" }, to: { slot: "surplus" }, label: "surplus" },
    ],
    services: [
      {
        kind: "reserve",
        label: "Liquidation reserve",
        trunk: "gas-pool",
        act: { actor: "liquidator", label: "gas compensation" },
      },
    ],
    taps: [
      { actor: "redeemer", slot: "position", cased: true, label: "redeemed" },
      // The collateral part of the liquidator's compensation.
      { actor: "liquidator", slot: "position", cased: true, label: "", small: true },
    ],
    actors: { redeemer: "redemptions", liquidator: "liquidators" },
  };
}
