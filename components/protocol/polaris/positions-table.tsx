// What Polaris hands the shared positions table. A row is one CDP, its amounts
// as of its last event, valued at the market's last indexed oracle price.

import type { PolarisPositionSummary } from "@/lib/sources/api/polaris-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { PETH, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { MOVED_ON, NO_LATER_EVENT, NO_MEASURE, POSITION_STATUS } from "@/lib/shared/positions-table-words";

const held = (token: { symbol: string; address: string }, amount: number): HeldAsset[] =>
  amount > 0 ? [{ symbol: token.symbol, address: token.address, amount }] : [];

const priceTitle = (p: PolarisPositionSummary) =>
  `At the Polaris oracle's price at block ${p.priceBlock?.toLocaleString("en-US")}, as last stored.`;

export const POLARIS_POSITIONS_TABLE: PositionsTableParts<PolarisPositionSummary> = {
  caption: "Polaris positions",
  owner: (p) => p.owner || null,
  tags: (p) => [p.formerHold ? MOVED_ON : p.stableSymbol, `ID ${p.cdpId}`],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (p) => held(PETH, p.coll),
      value: {
        of: (p) => p.collUsd ?? null,
        title: priceTitle,
        missing: "No stored price for this market.",
      },
      peak: { label: CARD_VOCAB.peakCollateral, held: (p) => held(PETH, p.peakColl) },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      empty: "No debt",
      held: (p) => held(POLARIS_MARKET_CONFIG[p.market].stable, p.debt),
      value: {
        of: (p) => p.debtUsd ?? null,
        title: priceTitle,
        missing: "No stored price for this market.",
      },
      peak: { label: CARD_VOCAB.peakDebt, held: (p) => held(POLARIS_MARKET_CONFIG[p.market].stable, p.peakDebt) },
    },
  ],
  measure: NO_MEASURE,
  status: (p) => POSITION_STATUS[p.status],
  pastLiquidations: { none: "A liquidation ends a CDP, so an open one has none.", standard: "S23" },
  lastActivity: (p) => p.lastTs,
  changedSince: NO_LATER_EVENT,
};
