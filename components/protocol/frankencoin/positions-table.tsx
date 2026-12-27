// What Frankencoin hands the shared positions table. A row is one position
// contract; its debt is the ZCHF minted against it.

import type { FrankencoinPositionSummary } from "@/lib/sources/api/frankencoin-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { listingTagId } from "@/lib/shared/position-name";
import { NO_LATER_EVENT, NO_REDEMPTIONS, POSITION_STATUS, transactionCount } from "@/lib/shared/positions-table-words";

const collateral = (r: FrankencoinPositionSummary, amount: number | null): HeldAsset[] =>
  amount === 0 ? [] : [{ symbol: r.collateralSymbol, address: r.collateralToken, amount }];
const zchf = (amount: number): HeldAsset[] => (amount > 0 ? [{ symbol: "ZCHF", address: null, amount }] : []);

export const FRANKENCOIN_POSITIONS_TABLE: PositionsTableParts<FrankencoinPositionSummary> = {
  caption: "Frankencoin positions",
  owner: (r) => r.owner,
  tags: (r) => [listingTagId(r.position), `Hub ${r.hub.toUpperCase()}`],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (r) => collateral(r, r.collateral),
      value: { none: "Frankencoin reads no price: each owner declares one, in ZCHF.", standard: "S41" },
      peak: {
        label: CARD_VOCAB.peakCollateral,
        held: (r) => (r.peakCollateral == null ? [] : collateral(r, r.peakCollateral)),
      },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      empty: "No debt",
      held: (r) => zchf(r.minted),
      value: { none: "The debt is counted in ZCHF, which Frankencoin does not price.", standard: "S42" },
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => zchf(r.peakMinted ?? 0) },
    },
  ],
  measure: {
    label: "Challenges",
    of: (r) => ({ text: r.challengeCount.toLocaleString("en-US") }),
  },
  status: (r) => POSITION_STATUS[r.status],
  transactions: transactionCount((r) => r.txCount),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: { none: "Frankencoin challenges a position; it has no liquidation.", standard: "S23" },
  lastActivity: (r) => r.lastActivityAt,
  changedSince: NO_LATER_EVENT,
};
