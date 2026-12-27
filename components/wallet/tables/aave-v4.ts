// Aave V4 on the wallet page: the listing's parts, dollars included, and the
// health factor its own row stores.

import { AAVE_V4_POSITIONS_TABLE } from "@/components/protocol/aave-v4/positions-table";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { cardOf, overWallet, risk, type WalletTable } from "./parts";

export const AAVE_V4_WALLET_TABLE: WalletTable = {
  kind: "aave-v4",
  heading: "Positions",
  parts: overWallet(AAVE_V4_POSITIONS_TABLE, (p) => cardOf("aave-v4")(p).row, { risk: risk(ratioLabel("pooled")) }),
};
