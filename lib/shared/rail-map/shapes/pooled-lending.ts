// The pooled lending shape (rails-ops standards/rail-map-shapes.md section
// 4.2): a band per account under one health factor; Supply above Debt, joined
// as one account. Supply for a reserve supplied with collateral off; Borrow
// (two strands, ending on Debt), its Collateral rail carrying every reserve
// supplied as collateral, since a debt stands on collateral; repay with
// aTokens into Debt from the supply, named on the debt side, drawn whether
// or not the wallet used it. Service lines: the interest the debt owes from
// Debt to a split, on up to the suppliers and on to the treasury as the
// reserve factor; the interest earned from the suppliers into Supply, apart
// from the debt's. A liquidator seizing the collateral and repaying Debt
// through its trunk, its line into the wheel from under it, on the side the
// collateral comes in; rewards dotted from Supply; a credit delegate's line
// into Debt beneath its routes. Pure, and imports only types.

import type { RailShapeBand, RailShapeTemplate } from "./types";

export function railPooledTemplate(band: RailShapeBand): RailShapeTemplate {
  const w = (id: string, d: string) => band.words?.[id] ?? d;
  return {
    slots: [
      { id: "supply", label: w("supply", "Supply"), account: "account" },
      { id: "debt", label: w("debt", "Debt"), account: "account" },
    ],
    routes: [
      { kind: "supply", label: "Supply", to: "supply", sides: ["collateral"] },
      {
        kind: "borrow",
        label: "Borrow",
        to: "debt",
        sides: ["collateral", "debt"],
        rails: { collateral: "Collateral", debt: "Debt" },
        holds: { collateral: "supply" },
      },
      { kind: "repay-atokens", label: "Repay with aTokens", to: "debt", back: "supply", sides: ["collateral", "debt"] },
    ],
    split: "debt",
    mechs: [{ id: "suppliers", label: "Suppliers", row: "supply", atSplit: true }],
    flows: [
      {
        id: "interest-earned",
        from: { mech: "suppliers" },
        to: { slot: "supply" },
        label: "Interest earned",
        service: true,
      },
      { id: "interest", from: { slot: "debt" }, to: { split: true }, label: "Interest charged", service: true },
      { id: "to-suppliers", from: { split: true }, to: { mech: "suppliers" }, label: "", service: true },
      {
        id: "reserve-factor",
        from: { split: true },
        to: { trunk: "treasury" },
        label: "Reserve factor",
        service: true,
      },
      { id: "rewards", from: { slot: "supply" }, to: { trunk: "rewards" }, label: "Rewards", dotted: true },
    ],
    taps: [
      { actor: "liquidator", slot: "supply", cased: true, label: "Seized", below: true },
      { actor: "liquidator", slot: "debt", cased: true, label: "Repaid", inward: true, below: true },
    ],
    actors: { liquidator: "liquidators" },
    settings: ["supply"],
    parties: [
      {
        role: "Credit delegate",
        slot: "debt",
        label: "Credit delegate",
        does: "borrows against this address's supply",
      },
    ],
    wheels: ["account"],
    // Supply and Borrow's Debt rail name its two holdings.
    bareWheels: ["account"],
    wheelNames: { account: w("account", "Position") },
    wheelWhole: { account: w("account:whole", "Show the whole position") },
    positions: [{ id: "account", label: `${band.name ?? band.symbol} account`, slots: ["supply", "debt"] }],
  };
}
