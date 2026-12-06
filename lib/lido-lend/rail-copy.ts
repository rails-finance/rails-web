// Lido Lend's words in the rail map's pop-ups: Morpho's map draws Lido
// Lend's market and vault, and these replace the lines that name Morpho
// (lib/morpho/rail-map-family.ts MorphoRailCopy). Pure, relative imports
// only, so the unit tests read it.

import type { MorphoRailCopy } from "../morpho/rail-map-family";

export const LIDO_LEND_RAIL_COPY: MorphoRailCopy = {
  flashLoans: "Loans taken from the Lido Lend market and repaid in one transaction.",
  flashLoansNotCounted: "Rails’ ledger does not record Lido Lend flash loans yet, so this count can be short.",
  authorizationsNotCounted: "Rails does not record Lido Lend authorizations yet.",
  vault: () => "Lido Lend’s lender vault: an ERC-4626 vault whose depositors share one supply position in the market.",
  allocated: (sym) => `The vault supplies its ${sym} to the Lido Lend market and takes it back for withdrawals.`,
  market: (lltv) =>
    `The Lido Lend market: one loan token, one collateral token, one oracle, one interest rate model and one LLTV (${lltv}), with a controller that times collateral activation and picks the borrowers a settlement reaches.`,
  via: "GET /api/lido-lend/rail/<address>",
};
