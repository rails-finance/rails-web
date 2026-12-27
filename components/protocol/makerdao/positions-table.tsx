// What MakerDAO hands the shared positions table. A row is one vault. The
// collateral's dollars are at the price MakerDAO holds for the collateral
// type, as the server last stored it; the debt is in DAI (USDS on a LockStake
// vault), at the $1 par the Vat counts it at.

import type { MakerVaultSummary } from "@/lib/sources/api/makerdao-vaults";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { ilkVaultShare, shareText } from "@/lib/makerdao/ilk-page";
import { listingTagId } from "@/lib/shared/position-name";
import {
  NO_LATER_EVENT,
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const collateral = (r: MakerVaultSummary, amount: number): HeldAsset[] =>
  amount > 0 ? [{ symbol: r.collateralSymbol, address: null, amount }] : [];
const debt = (r: MakerVaultSummary, amount: number | null): HeldAsset[] =>
  amount === 0 ? [] : [{ symbol: r.lse ? "USDS" : "DAI", address: null, amount }];

export const MAKER_POSITIONS_TABLE: PositionsTableParts<MakerVaultSummary> = {
  caption: "MakerDAO vaults",
  owner: (r) => r.owner,
  tags: (r) => [listingTagId(r.cdpId ?? r.urn), r.ilk],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (r) => collateral(r, r.collateral.amount),
      value: {
        of: (r) => r.collateral.valueUsd,
        title: "At the price MakerDAO holds for this collateral type, as last stored.",
        missing: "No stored price for this collateral type.",
      },
      peak: { label: CARD_VOCAB.peakCollateral, held: (r) => collateral(r, r.peak.collateral) },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      empty: "No debt",
      held: (r) => debt(r, r.debt.artRaw === "0" ? 0 : r.debt.dai),
      value: {
        of: (r) => r.debt.dai,
        title: "At $1 each, the par MakerDAO counts its debt at.",
        missing: "The debt did not load.",
      },
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => (r.peak.debtDai == null ? [] : debt(r, r.peak.debtDai)) },
    },
  ],
  measure: NO_MEASURE,
  status: (r) => POSITION_STATUS[r.status],
  transactions: transactionCount((r) => r.activity.txCount, NO_LIQUIDATIONS),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.everLiquidated,
  lastActivity: (r) => r.activity.lastEventAt,
  changedSince: NO_LATER_EVENT,
};

/** One collateral type's page: each open vault's share of the type's debt.
 *  Over 100%, the vault's record is older than the read of its type, and the
 *  row gives no share. `ilkArt` is the type's total normalized debt. */
export const makerIlkPositionsTable = (ilkArt: string | null): PositionsTableParts<MakerVaultSummary> => ({
  ...MAKER_POSITIONS_TABLE,
  tags: (r) => [listingTagId(r.cdpId ?? r.urn)],
  measure: {
    label: "Share of collateral type debt",
    of: (r) => {
      const share = r.status === "open" ? ilkVaultShare(r.debt.artRaw, ilkArt) : null;
      if (share == null) return null;
      return share > 1
        ? { text: "—", title: "The vault's record is older than its collateral type's, so no share is given." }
        : { text: shareText(share) };
    },
  },
});
