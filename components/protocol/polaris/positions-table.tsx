// What Polaris hands the shared positions table. A row is one CDP, its amounts
// as of its last event, valued at the market's last indexed oracle price.

import type { PolarisPositionSummary } from "@/lib/sources/api/polaris-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { polarisStable, polarisTokens } from "@/lib/polaris/contracts";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { polarisStoredFallbackNote } from "@/lib/polaris/price-notes";
import { POLARIS_TABLE_NOTES } from "@/lib/polaris/receipt-notes";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  NO_LATER_EVENT,
  NO_MEASURE,
  NO_REDEMPTIONS,
  passedOn,
  POSITION_STATUS,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const held = (token: { symbol: string; address: string }, amount: number): HeldAsset[] =>
  amount > 0 ? [{ symbol: token.symbol, address: token.address, amount }] : [];

const priceTitle = (p: PolarisPositionSummary) =>
  `At the Polaris oracle's price at block ${p.priceBlock?.toLocaleString("en-US")}, as Rails last read it.`;

// pETH is priced through ETH/USD on both markets, GOLDp through XAU/USD. USDp
// is $1 whichever price ETH/USD answers.
const collTitle = (p: PolarisPositionSummary) => priceTitle(p) + polarisStoredFallbackNote("eth", p.priceLive?.eth);
const debtTitle = (p: PolarisPositionSummary) =>
  priceTitle(p) + (p.market === "goldp" ? polarisStoredFallbackNote("xau", p.priceLive?.xau) : "");

export const polarisPositionsTable = (d: PolarisDeployment): PositionsTableParts<PolarisPositionSummary> => ({
  caption: "Polaris positions",
  phone: { tags: ["Market", "ID"] },
  sorts: {
    supplied: "coll",
    "supplied-usd": "collUsd",
    debt: "debt",
    "debt-usd": "debtUsd",
    "last-activity": "recent",
  },
  owner: (p) => p.formerHold?.movedTo ?? (p.owner || null),
  tags: (p) => [p.stableSymbol, `ID ${p.cdpId}`, p.formerHold && passedOn(p.formerHold.movedAt)],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      note: POLARIS_TABLE_NOTES.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (p) => held(polarisTokens(d.contracts).peth, p.coll),
      value: {
        of: (p) => p.collUsd ?? null,
        title: collTitle,
        missing: "No stored price for this market.",
      },
      peak: { label: CARD_VOCAB.peakCollateral, held: (p) => held(polarisTokens(d.contracts).peth, p.peakColl) },
    },
    {
      label: CARD_VOCAB.debt,
      note: POLARIS_TABLE_NOTES.debt,
      word: "debt",
      empty: "No debt",
      held: (p) => held(polarisStable(d.contracts, p.market), p.debt),
      value: {
        of: (p) => p.debtUsd ?? null,
        title: debtTitle,
        missing: "No stored price for this market.",
      },
      peak: { label: CARD_VOCAB.peakDebt, held: (p) => held(polarisStable(d.contracts, p.market), p.peakDebt) },
    },
  ],
  measure: NO_MEASURE,
  status: (p) => POSITION_STATUS[p.status],
  transactions: transactionCount((p) => p.txCount),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: { none: "A liquidation ends a CDP, so an open one has none.", standard: "S23" },
  lastActivity: (p) => p.lastTs,
  changedSince: NO_LATER_EVENT,
});
