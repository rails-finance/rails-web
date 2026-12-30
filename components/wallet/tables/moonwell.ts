// Moonwell on Ethereum on the wallet page: the listing's parts, with dollars at
// the Comptroller's oracle. Its cards state no health figure, so neither does a
// row.

import { COMPTROLLER_TABLE_NOTES } from "@/lib/comptroller/receipt-notes";
import { MOONWELL_POSITIONS_TABLE } from "@/components/protocol/moonwell/positions-table";
import { cardOf, overWallet, valued, walletUsd, type WalletTable, readNow } from "./parts";

const PRICES = "the Comptroller's oracle prices";

export const MOONWELL_WALLET_TABLE: WalletTable = {
  kind: "moonwell",
  heading: "Positions",
  owes: (p) => p.debtUsd,
  parts: readNow(
    valued(
      overWallet(MOONWELL_POSITIONS_TABLE, (p) => cardOf("moonwell")(p).row),
      walletUsd("collateralUsd", PRICES),
      walletUsd("debtUsd", PRICES),
    ),
    COMPTROLLER_TABLE_NOTES.suppliedNow,
    COMPTROLLER_TABLE_NOTES.debtNow,
  ),
};
