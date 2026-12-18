// The savings vaults shape (rails-ops standards/rail-map-shapes.md section
// 4.4): a band per vault; the shares; Deposit both ways; allocation out to
// the vault's markets, dotted where Rails does not count it, yield back in
// and fees out to the curator (or a fee trunk the vaults share), the yield
// and fees as service lines. Pure, and imports only types.

import type { RailShapeBand, RailShapeSection, RailShapeTemplate } from "./types";

export function railVaultsTemplate(band: RailShapeBand, section: RailShapeSection): RailShapeTemplate {
  const shared = section.trunks.includes("fees");
  return {
    slots: [{ id: "shares", label: band.words?.shares ?? "Shares" }],
    routes: [{ kind: "deposit", label: "Deposit", to: "shares", sides: ["collateral"] }],
    mechs: [
      { id: "markets", label: band.words?.markets ?? "Markets", row: "shares" },
      ...(shared ? [] : [{ id: "curator", label: band.words?.curator ?? "Curator", row: "shares" }]),
    ],
    flows: [
      { id: "allocation", from: { slot: "shares" }, to: { mech: "markets" }, label: "allocation", dotted: true },
      { id: "yield", from: { mech: "markets" }, to: { slot: "shares" }, label: "yield", under: true, service: true },
      {
        id: "fees",
        from: { mech: "markets" },
        to: shared ? { trunk: "fees" } : { mech: "curator" },
        label: "fees",
        service: true,
      },
    ],
    taps: [],
    actors: {},
    settings: ["shares"],
    positions: [{ id: "vault", label: band.name ?? band.symbol, slots: ["shares"] }],
  };
}
