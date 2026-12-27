// Dolomite on the wallet page: the listing's parts, with dollars at its oracle.
// Its cards state no margin here, so neither does a row.

import { DOLOMITE_POSITIONS_TABLE } from "@/components/protocol/dolomite/positions-table";
import { cardOf, overWallet, valued, walletUsd, type WalletTable } from "./parts";

const PRICES = "Dolomite's oracle prices";
/** The read states dollars where it priced both sides. */
const MISSING = "An asset in this account has no price.";

export const DOLOMITE_WALLET_TABLE: WalletTable = {
  kind: "dolomite",
  heading: "Accounts",
  owes: (p) => p.debtUsd,
  parts: valued(
    overWallet(DOLOMITE_POSITIONS_TABLE, (p) => cardOf("dolomite")(p).row),
    walletUsd("collateralUsd", PRICES, MISSING),
    walletUsd("debtUsd", PRICES, MISSING),
  ),
};
