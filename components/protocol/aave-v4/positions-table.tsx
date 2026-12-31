// What Aave V4 on Ethereum hands the shared positions table. A row is one
// wallet on one spoke, its balances from the chain refresher and each reserve
// valued at its last stored oracle price. "Supplied" is every supply, whether
// or not it backs the borrowing. A side with a reserve that has no recent
// stored price states no dollars.

import { V4_TABLE_NOTES } from "@/lib/aave-v4/receipt-notes";
import type { AaveV4SpokePositionRow, AaveV4SpokeReserveSummary } from "@/lib/api/fetch-aave-v4-spoke-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { holdsNothingOnChain, scaleChainBalance } from "@/lib/api/fetch-aave-v4-spoke-position";
import { aaveV4RowAtLastEvent, aaveV4StaleRow } from "@/lib/aave-v4/stale-row";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  NO_LATER_EVENT,
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const NO_PEAK = { none: "The index holds an ended position's peaks in dollars alone.", standard: "S3" } as const;

const side = (raw: "supplyBalanceRaw" | "debtBalanceRaw") => {
  const on = (r: AaveV4SpokePositionRow): (AaveV4SpokeReserveSummary & { amount: number })[] =>
    aaveV4RowAtLastEvent(r)
      .reserves.map((x) => ({ ...x, amount: scaleChainBalance(x[raw], x.decimals) }))
      .filter((x) => x.amount > 0);
  return {
    leavesOut: (r: AaveV4SpokePositionRow) => aaveV4StaleRow(r, "aave-v4")?.short ?? null,
    // A token held on two hubs is one asset, both balances added.
    held: (r: AaveV4SpokePositionRow): HeldAsset[] => {
      const by = new Map<string, HeldAsset & { amount: number }>();
      for (const { symbol, address, amount } of on(r)) {
        const had = by.get(symbol);
        by.set(symbol, { symbol, address: had?.address ?? address, amount: (had?.amount ?? 0) + amount });
      }
      return [...by.values()];
    },
    value: {
      of: (r: AaveV4SpokePositionRow): number | null =>
        on(r).reduce<number | null>(
          (sum, x) => (sum == null || x.usdPrice == null ? null : sum + x.amount * x.usdPrice),
          0,
        ),
      title: (r: AaveV4SpokePositionRow): string => {
        const blocks = on(r).flatMap((x) => x.priceBlock ?? []);
        if (blocks.length === 0) return "At the oracle price Rails last read for each asset.";
        const oldest = Math.min(...blocks).toLocaleString("en-US");
        return new Set(blocks).size === 1
          ? `At the oracle price at block ${oldest}.`
          : `At the oracle price Rails last read for each asset, the oldest at block ${oldest}.`;
      },
      missing: "Rails has no recent price for an asset here.",
    },
  };
};

export const AAVE_V4_POSITIONS_TABLE: PositionsTableParts<AaveV4SpokePositionRow> = {
  caption: "Aave V4 positions",
  phone: { tags: ["Spoke"] },
  sorts: { "supplied-usd": "supplyUsd", "debt-usd": "debtUsd", "last-activity": "lastActivity" },
  owner: (r) => r.wallet,
  tags: (r) => [r.spokeName],
  sides: [
    {
      label: "Supplied",
      note: V4_TABLE_NOTES.supplied,
      word: "supplied",
      empty: "Nothing supplied",
      ...side("supplyBalanceRaw"),
      peak: NO_PEAK,
    },
    {
      label: CARD_VOCAB.debt,
      note: V4_TABLE_NOTES.debt,
      word: "debt",
      empty: "No debt",
      ...side("debtBalanceRaw"),
      peak: NO_PEAK,
    },
  ],
  measure: NO_MEASURE,
  // Where the chain's balances are on the row they decide, since the index's
  // word can lag them both ways.
  status: (r) => {
    const open = r.chainHfStale ? r.status === "open" : !holdsNothingOnChain(r.reserves);
    return POSITION_STATUS[open ? "open" : r.liquidationCount > 0 ? "liquidated" : "closed"];
  },
  transactions: transactionCount((r) => r.txCount, NO_LIQUIDATIONS),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.liquidationCount,
  lastActivity: (r) => r.lastActivityAt,
  changedSince: NO_LATER_EVENT,
};
