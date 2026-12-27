// Frankencoin on the wallet page: the listing's parts. It runs no oracle, so a
// row has no dollars and no risk figure.

import { FRANKENCOIN_POSITIONS_TABLE } from "@/components/protocol/frankencoin/positions-table";
import { cardOf, overWallet, type WalletTable } from "./parts";

export const FRANKENCOIN_WALLET_TABLE: WalletTable = {
  kind: "frankencoin",
  heading: "Positions",
  owes: (p) => cardOf("frankencoin")(p).row.minted,
  parts: overWallet(FRANKENCOIN_POSITIONS_TABLE, (p) => cardOf("frankencoin")(p).row),
};
