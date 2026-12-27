// f(x) on the wallet page: the listing's parts, whose LTV is each pool's
// settled figure. The wallet read ranks no f(x) position, so the rows run
// by debt.

import { FX_POSITIONS_TABLE } from "@/components/protocol/fx/positions-table";
import { cardOf, overWallet, type WalletTable } from "./parts";

export const FX_WALLET_TABLE: WalletTable = {
  kind: "fx",
  heading: "Positions",
  owes: (p) => (p.notRead ? null : cardOf("fx")(p).row.settled.debts),
  parts: overWallet(FX_POSITIONS_TABLE, (p) => cardOf("fx")(p).row),
};
