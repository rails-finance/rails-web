// The CDP shape (rails-ops standards/rail-map-shapes.md section 4.1): a band
// per collateral branch; the position (one station, both sides), the earning
// pool, the leftover collateral; Borrow, Earn and the surplus claim; the
// liquidation offset, the surplus and the interest split east of them, the
// interest's lines service lines; the liquidation reserve's service line to
// the gas pool, under the Trove's wheel, on to the liquidator where one took
// it; Redemptions and
// Liquidators tapping the position; the rate delegate's line and the batch
// manager's, into the position beneath its routes; a band's `unread` roles
// dotted, else the batch manager's (Rails stores no batch rate change,
// "rate-delegate:batch"). Pure, and imports only types.

import type { RailShapeBand, RailShapePartyDef, RailShapeSlot, RailShapeTemplate } from "./types";

const SLOTS: RailShapeSlot[] = [
  { id: "position", label: "Trove" },
  { id: "pool", label: "Stability Pool" },
  { id: "surplus", label: "Collateral surplus" },
];

export function railCdpTemplate(band: RailShapeBand): RailShapeTemplate {
  const has = (id: string) => !band.stations || band.stations.includes(id);
  const slots = SLOTS.filter((s) => has(s.id)).map((s) => ({ ...s, label: band.words?.[s.id] ?? s.label }));
  const name = band.name ?? band.symbol;
  return {
    slots,
    routes: [
      {
        kind: "borrow",
        label: "Borrow",
        to: "position",
        sides: ["collateral", "debt"],
        rails: { collateral: "Collateral", debt: "Debt" },
      },
      {
        kind: "earn",
        label: "Earn",
        to: "pool",
        sides: ["collateral", "paid-in"],
        rails: { collateral: "Gains", "paid-in": "Deposit" },
      },
      { kind: "claim", label: "Surplus claim", to: "surplus", sides: ["collateral"], toWallet: true },
    ],
    split: "position",
    flows: [
      { id: "interest", from: { slot: "position" }, to: { split: true }, label: "Interest", service: true },
      { id: "pool-share", from: { split: true }, to: { slot: "pool" }, label: "Interest share", service: true },
      { id: "fee-share", from: { split: true }, to: { trunk: "fees" }, label: "", service: true },
      { id: "offset", from: { slot: "position" }, to: { slot: "pool" }, label: "Liquidations", act: "liquidator" },
      { id: "surplus", from: { slot: "position" }, to: { slot: "surplus" }, label: "Surplus" },
    ],
    services: [
      {
        kind: "reserve",
        label: "Liquidation reserve",
        slot: "position",
        // Wallet to gas pool at the open; the Trove never holds it.
        passes: true,
        trunk: "gas-pool",
        act: { actor: "liquidator", label: "Gas compensation" },
      },
    ],
    taps: [
      { actor: "redeemer", slot: "position", cased: true, label: "Redeemed" },
      // The collateral part of the liquidator's compensation.
      { actor: "liquidator", slot: "position", cased: true, label: "Collateral compensation", small: true },
    ],
    actors: { redeemer: "redemptions", liquidator: "liquidators" },
    settings: ["position"],
    parties: (
      [
        { role: "Rate delegate", slot: "position", label: "Delegate", does: "sets this Trove's interest rate" },
        {
          role: "Batch manager",
          slot: "position",
          label: "Batch manager",
          does: "sets the interest rate of the Troves in its batch",
          dotted: true,
        },
      ] as RailShapePartyDef[]
    ).map(({ dotted, ...d }) =>
      (band.unread ? band.unread.includes(d.role) : dotted) ? { ...d, dotted: true as const } : d,
    ),
    wheels: ["position"],
    // The branch's symbol before the position's word: "Show the whole WETH Trove".
    wheelWhole: {
      position: `Show the whole ${band.symbol} ${slots.find((s) => s.id === "position")?.label ?? "Trove"}`,
    },
    positions: slots
      .filter((s) => s.id !== "surplus")
      .map((s) => ({ id: s.id, label: `${name} ${s.label}`, slots: [s.id] })),
  };
}
