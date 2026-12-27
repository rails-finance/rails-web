// Compound V2 on the wallet page: the listing's parts, with dollars at the
// Comptroller's oracle. Its cards state no health figure, so neither does a row.

import { COMPOUND_V2_POSITIONS_TABLE } from "@/components/protocol/compound-v2/positions-table";
import { cardOf, overWallet, valued, walletUsd, type WalletTable } from "./parts";

const PRICES = "the Comptroller's oracle prices";

export const COMPOUND_V2_WALLET_TABLE: WalletTable = {
  kind: "compound-v2",
  heading: "Positions",
  owes: (p) => p.debtUsd,
  parts: valued(
    overWallet(COMPOUND_V2_POSITIONS_TABLE, (p) => cardOf("compound-v2")(p).row),
    walletUsd("collateralUsd", PRICES),
    walletUsd("debtUsd", PRICES),
  ),
};
