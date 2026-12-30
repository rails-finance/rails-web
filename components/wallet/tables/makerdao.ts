// MakerDAO on the wallet page: the listing's parts over the vault as the page
// read it, so the amounts, the dollars and the ratio are of one block.

import { MAKER_POSITIONS_TABLE } from "@/components/protocol/makerdao/positions-table";
import type { MakerVaultSummary } from "@/lib/sources/api/makerdao-vaults";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { MAKER_VAULT_NOTES } from "@/lib/makerdao/receipt-notes";
import type { WalletPosition } from "@/lib/wallet/types";
import { cardOf, overWallet, risk, valued, walletUsd, type WalletTable } from "./parts";

const rowOf = (p: WalletPosition): MakerVaultSummary => {
  const { row, chain } = cardOf("makerdao")(p);
  if (!chain) return row;
  return {
    ...row,
    collateral: { ...row.collateral, amount: chain.ink, valueUsd: chain.collateralUsd },
    debt: { dai: chain.debtDai, artRaw: chain.artRaw },
  };
};

export const MAKERDAO_WALLET_TABLE: WalletTable = {
  kind: "makerdao",
  heading: "Vaults",
  parts: valued(
    overWallet(MAKER_POSITIONS_TABLE, rowOf, {
      risk: { ...risk(ratioLabel("cdp")), note: MAKER_VAULT_NOTES.ratio },
    }),
    walletUsd(
      "collateralUsd",
      "the price MakerDAO holds for this collateral type",
      "No price for this collateral type.",
    ),
  ),
};
