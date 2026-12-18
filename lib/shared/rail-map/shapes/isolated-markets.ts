// The isolated markets shape (rails-ops standards/rail-map-shapes.md section
// 4.3): a band per market; Supply, then a station per collateral asset, then
// Debt, the collateral and Debt joined as one account; Supply, a collateral
// route per asset and Borrow (two strands, ending on Debt); interest from
// Debt to a split, back to Supply and on to the market's Reserves where it
// keeps them, as service lines. An absorb (Compound V3) takes the collateral into Reserves,
// which clear the debt, the Absorbers' thin trunk tapping each collateral; a
// liquidation (Morpho, Lido Lend) moves value between the stations and the
// Liquidators' trunk. Pure, and imports only types.

import type { RailShapeBand, RailShapeFlowDef, RailShapeSection, RailShapeTapDef, RailShapeTemplate } from "./types";

export function railIsolatedTemplate(band: RailShapeBand, section: RailShapeSection): RailShapeTemplate {
  const assets = band.assets?.length ? band.assets : [{ key: "collateral", symbol: "" }];
  const reserves = section.trunks.includes("absorbers");
  const coll = assets.map((a) => ({
    id: `coll-${a.key}`,
    label: a.symbol ? `${a.symbol} collateral` : "Collateral",
    account: "account",
  }));
  const flows: RailShapeFlowDef[] = [
    { id: "interest", from: { slot: "debt" }, to: { split: true }, label: "interest", service: true },
    { id: "supply-rate", from: { split: true }, to: { slot: "supply" }, label: "supply rate", service: true },
  ];
  // Rewards where the section draws their trunk: dotted, Rails does not
  // count reward claims (Compound V3's COMPOUND_NOT_COUNTED).
  if (section.trunks.includes("rewards"))
    flows.push({ id: "rewards", from: { slot: "supply" }, to: { trunk: "rewards" }, label: "rewards", dotted: true });
  const taps: RailShapeTapDef[] = [];
  if (reserves) {
    flows.push({ id: "spread", from: { split: true }, to: { mech: "reserves" }, label: "", service: true });
    for (const c of coll)
      flows.push({ id: `seized-${c.id}`, from: { slot: c.id }, to: { mech: "reserves" }, label: "", act: "absorber" });
    flows.push({
      id: "absorbed",
      from: { mech: "reserves" },
      to: { slot: "debt" },
      label: "absorbed",
      act: "absorber",
    });
    for (const c of coll) taps.push({ actor: "absorber", slot: c.id, cased: false, label: "" });
  } else {
    for (const c of coll) taps.push({ actor: "liquidator", slot: c.id, cased: true, label: "seized" });
    taps.push({ actor: "liquidator", slot: "debt", cased: true, label: "repaid", inward: true });
  }
  const slots = [
    { id: "supply", label: band.words?.supply ?? "Supply" },
    ...coll,
    { id: "debt", label: "Debt", account: "account" },
  ];
  return {
    slots,
    routes: [
      { kind: "supply", label: "Supply", to: "supply", sides: ["collateral"] },
      ...assets.map((a, i) => ({
        kind: `collateral-${a.key}`,
        label: a.symbol || "Collateral",
        to: coll[i].id,
        sides: ["collateral" as const],
      })),
      {
        kind: "borrow",
        label: "Borrow",
        to: "debt",
        sides: ["collateral", "debt"],
        rails: { collateral: "Collateral", debt: "Debt" },
      },
    ],
    split: "debt",
    ...(reserves ? { mechs: [{ id: "reserves", label: "Reserves", row: "debt" }] } : {}),
    flows,
    taps,
    actors: reserves ? { absorber: "absorbers" } : { liquidator: "liquidators" },
    positions: [{ id: "market", label: band.name ?? band.symbol, slots: slots.map((s) => s.id) }],
  };
}
