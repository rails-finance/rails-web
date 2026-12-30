// SparkLend on the wallet page: the listing's parts, the health factor, and
// dollars at its oracle, as Aave V3's.

import { SPARK_POSITIONS_TABLE } from "@/components/protocol/spark/positions-table";
import { ratioLabel } from "@/lib/shared/card-vocab";
import type { WalletPosition } from "@/lib/wallet/types";
import { suppliedUsd } from "./aave-v3";
import { cardOf, overWallet, risk, valued, walletUsd, type WalletTable, readNow } from "./parts";
import { AAVE_TABLE_NOTES } from "@/lib/aave-family/receipt-notes";

const rowOf = (p: WalletPosition) => cardOf("spark")(p).row;

export const SPARK_WALLET_TABLE: WalletTable = {
  kind: "spark",
  heading: "Positions",
  parts: readNow(
    valued(
      overWallet(SPARK_POSITIONS_TABLE, rowOf, {
        risk: { ...risk(ratioLabel("pooled")), note: AAVE_TABLE_NOTES.health },
      }),
      suppliedUsd(rowOf, SPARK_POSITIONS_TABLE.sides[0].held),
      walletUsd("debtUsd", "the market's oracle prices"),
    ),
    AAVE_TABLE_NOTES.suppliedNow,
    AAVE_TABLE_NOTES.debtNow,
  ),
};
