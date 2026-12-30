// Fluid on the wallet page: the listing's parts and the ratio its liquidations
// compare with the vault's threshold. No Fluid price is read here, so no
// dollars.

import { FLUID_POSITIONS_TABLE } from "@/components/protocol/fluid/positions-table";
import { FLUID_POSITION_NOTES } from "@/lib/fluid/receipt-notes";
import { cardOf, overWallet, risk, type WalletTable } from "./parts";

export const FLUID_WALLET_TABLE: WalletTable = {
  kind: "fluid",
  heading: "Positions",
  parts: overWallet(FLUID_POSITIONS_TABLE, (p) => cardOf("fluid")(p).row, {
    risk: { ...risk("Debt to collateral ratio"), note: FLUID_POSITION_NOTES.ratio },
  }),
};
