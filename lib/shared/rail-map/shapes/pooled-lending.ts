// The pooled lending shape (rails-ops standards/rail-map-shapes.md section
// 4.2): a band per account under one health factor; Supply above Debt, joined
// as one account; Supply, Borrow (two strands, ending on Debt) and repay with
// aTokens between them; interest from Debt to a split, on to Supply and the
// treasury, as service lines; a liquidator repaying Debt and taking Supply through its trunk;
// rewards dotted from Supply; a credit delegate's line into Debt beneath
// its routes. Pure, and imports only types.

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
      },
      { kind: "repay-atokens", label: "repay with aTokens", to: "supply", back: "debt", sides: ["collateral", "debt"] },
    ],
    split: "debt",
    flows: [
      { id: "interest", from: { slot: "debt" }, to: { split: true }, label: "interest", service: true },
      { id: "to-suppliers", from: { split: true }, to: { slot: "supply" }, label: "to suppliers", service: true },
      { id: "reserve-factor", from: { split: true }, to: { trunk: "treasury" }, label: "", service: true },
      { id: "rewards", from: { slot: "supply" }, to: { trunk: "rewards" }, label: "rewards", dotted: true },
    ],
    taps: [
      { actor: "liquidator", slot: "supply", cased: true, label: "seized" },
      { actor: "liquidator", slot: "debt", cased: true, label: "repaid", inward: true },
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
    positions: [{ id: "account", label: `${band.name ?? band.symbol} account`, slots: ["supply", "debt"] }],
  };
}
