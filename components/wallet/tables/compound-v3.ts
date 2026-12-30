// Compound V3 on the wallet page: the listing's parts, the health factor, and
// dollars at the prices each Comet read gives.

import { COMET_TABLE_NOTES } from "@/lib/compound/receipt-notes";
import { COMPOUND_POSITIONS_TABLE } from "@/components/protocol/compound/positions-table";
import { ratioLabel } from "@/lib/shared/card-vocab";
import type { WalletPosition } from "@/lib/wallet/types";
import { cardOf, overWallet, priceTitle, risk, sumUsd, valued, walletUsd, type WalletTable, readNow } from "./parts";

const PRICES = "the market's own prices";
const rowOf = (p: WalletPosition) => cardOf("compound-v3")(p).row;
const [supplied] = COMPOUND_POSITIONS_TABLE.sides;
const lends = (p: WalletPosition) => (rowOf(p).current ?? rowOf(p)).side === "lend";

export const COMPOUND_V3_WALLET_TABLE: WalletTable = {
  kind: "compound-v3",
  heading: "Accounts",
  parts: readNow(
    valued(
      overWallet(COMPOUND_POSITIONS_TABLE, rowOf, {
        risk: { ...risk(ratioLabel("pooled")), note: COMET_TABLE_NOTES.health },
      }),
      {
        // The wallet read's collateral leaves out what an account lends.
        of: (p) =>
          lends(p)
            ? sumUsd(supplied.held(rowOf(p)), rowOf(p).priceByAddress)
            : walletUsd("collateralUsd", PRICES).of(p),
        title: priceTitle(PRICES),
        missing: "An asset here has no price.",
      },
      walletUsd("debtUsd", PRICES),
    ),
    COMET_TABLE_NOTES.suppliedNow,
    COMET_TABLE_NOTES.debtNow,
  ),
};
