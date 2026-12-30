// Aave V3 and SparkLend on the wallet page: the listing's parts, the health
// factor, and the dollars at the oracle prices read for the page.

import type { HeldAsset } from "@/components/shared/positions-table";
import { AAVE_V3_POSITIONS_TABLE } from "@/components/protocol/aave-v3/positions-table";
import { ratioLabel } from "@/lib/shared/card-vocab";
import type { WalletPosition } from "@/lib/wallet/types";
import { formatUsdValue } from "@/lib/utils/format";
import { cardOf, overWallet, priceTitle, risk, sumUsd, valued, walletUsd, type WalletTable } from "./parts";
import { AAVE_TABLE_NOTES } from "@/lib/aave-family/receipt-notes";

interface PooledRow {
  priceByAddress: Record<string, number>;
  notCollateral?: string[];
}

/** Every supply in dollars. The Pool's own figure, which the total above the
 *  table adds up, counts the supplies that back the borrowing; where the row
 *  holds another, the column's figure is the sum of them all and its tip says
 *  how much backs nothing. */
export function suppliedUsd<T extends PooledRow>(rowOf: (p: WalletPosition) => T, held: (row: T) => HeldAsset[]) {
  const price = "the market's oracle prices";
  const apart = (row: T) => {
    const off = new Set(row.notCollateral);
    return held(row).filter((a) => a.address != null && off.has(a.address.toLowerCase()));
  };
  return {
    of: (p: WalletPosition) => {
      const row = rowOf(p);
      return p.headRead === "read" && row.notCollateral && apart(row).length === 0 && p.collateralUsd != null
        ? p.collateralUsd
        : sumUsd(held(row), row.priceByAddress);
    },
    title: (p: WalletPosition) => {
      const row = rowOf(p);
      const off = sumUsd(apart(row), row.priceByAddress);
      return `${priceTitle(price)(p)}${off ? ` ${formatUsdValue(off)} of it backs no borrowing.` : ""}`;
    },
    missing: "An asset here has no price.",
  };
}

/** The listing's parts with their headings' words said of the page's reads. */
export const readNow = (parts: WalletTable["parts"]): WalletTable["parts"] => ({
  ...parts,
  sides: [
    { ...parts.sides[0], note: AAVE_TABLE_NOTES.suppliedNow },
    { ...parts.sides[1], note: AAVE_TABLE_NOTES.debtNow },
  ],
});

const rowOf = (p: WalletPosition) => cardOf("aave-v3")(p).row;

export const AAVE_V3_WALLET_TABLE: WalletTable = {
  kind: "aave-v3",
  heading: "Positions",
  parts: readNow(
    valued(
      overWallet(AAVE_V3_POSITIONS_TABLE, rowOf, {
        risk: { ...risk(ratioLabel("pooled")), note: AAVE_TABLE_NOTES.health },
      }),
      suppliedUsd(rowOf, AAVE_V3_POSITIONS_TABLE.sides[0].held),
      walletUsd("debtUsd", "the market's oracle prices"),
    ),
  ),
};
