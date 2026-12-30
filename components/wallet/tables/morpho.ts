// Morpho Blue on the wallet page: the listing's parts and the LTV, beside the
// tag that names the market's own limit.

import { MORPHO_POSITION_NOTES } from "@/lib/morpho/receipt-notes";
import { MORPHO_POSITIONS_TABLE } from "@/components/protocol/morpho/positions-table";
import { cardOf, overWallet, risk, type WalletTable } from "./parts";

export const MORPHO_WALLET_TABLE: WalletTable = {
  kind: "morpho",
  heading: "Positions",
  parts: overWallet(MORPHO_POSITIONS_TABLE, (p) => cardOf("morpho")(p).row, {
    risk: { ...risk("LTV"), note: MORPHO_POSITION_NOTES.ltv },
  }),
};
