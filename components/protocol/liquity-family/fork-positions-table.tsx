// What a Liquity V2 fork hands the shared positions table. A row is one Trove,
// its amounts as of its last event and its collateral at the branch's stored
// feed price, where that is under two days old
// (lib/liquity-fork/stored-price.ts).

import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { liquityForkTableNotes } from "@/lib/shared/liquity-fork-notes";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { shutdownDay } from "@/lib/shared/liquity-family-shutdown";
import { listingTagId } from "@/lib/shared/position-name";
import {
  NO_LATER_EVENT,
  NO_REDEMPTIONS_OR_LIQUIDATIONS,
  POSITION_STATUS,
  transactionCount,
} from "@/lib/shared/positions-table-words";

interface ForkTrove {
  id: string;
  status: "open" | "closed" | "liquidated";
  collateralType: string;
  collateral: number;
  debt: number;
  peakCollateral: number;
  peakDebt: number;
  collateralUsd: number | null;
  priceBlock?: number | null;
  interestRate: number;
  owner: string | null;
  lastOwner: string | null;
  lastActivityAt: number;
  txCount: number;
  redemptionCount: number;
}

const held = (symbol: string, amount: number): HeldAsset[] => (amount > 0 ? [{ symbol, address: null, amount }] : []);

export function forkPositionsTable<T extends ForkTrove>(fork: {
  family: "asymmetry" | "ebisu";
  name: string;
  stable: string;
  /** Unix seconds every branch was shut down, where the fork was. */
  shutDownAt?: number;
  /** An open Trove under the minimum debt. */
  dormant: (t: T) => boolean;
}): PositionsTableParts<T> {
  const terms = liquityFamilyTerms(fork.family);
  const { dormant } = terms;
  const TABLE_NOTES = liquityForkTableNotes(fork.stable, terms);
  return {
    caption: `${fork.name} Troves`,
    phone: { tags: [null, "ID"] },
    sorts: { supplied: "collateral", debt: "debt", measure: "rate", "last-activity": "recent" },
    owner: (t) => t.owner ?? t.lastOwner,
    tags: (t) => [t.collateralType, listingTagId(t.id)],
    sides: [
      {
        label: CARD_VOCAB.collateral,
        note: TABLE_NOTES.collateral,
        word: "collateral",
        empty: "No collateral",
        held: (t) => held(t.collateralType, t.collateral),
        value: {
          of: (t) => t.collateralUsd,
          title: (t) =>
            t.priceBlock == null
              ? "At the branch's price, as Rails last read it."
              : `At the branch's price at block ${t.priceBlock.toLocaleString("en-US")}, as Rails last read it.`,
          missing:
            fork.shutDownAt != null
              ? `${fork.name} was shut down on ${shutdownDay(fork.shutDownAt)}, so Rails has no recent price for this branch.`
              : "Rails has no price for this branch from the last two days.",
        },
        peak: { label: CARD_VOCAB.peakCollateral, held: (t) => held(t.collateralType, t.peakCollateral) },
      },
      {
        label: CARD_VOCAB.debt,
        note: TABLE_NOTES.debt,
        word: "debt",
        empty: "No debt",
        held: (t) => held(fork.stable, t.debt),
        value: {
          of: (t) => t.debt,
          title: `At $1 each, the face ${fork.name} redeems ${fork.stable} at.`,
          missing: "The debt did not load.",
        },
        peak: { label: CARD_VOCAB.peakDebt, held: (t) => held(fork.stable, t.peakDebt) },
      },
    ],
    measure: {
      label: "Interest rate",
      note: TABLE_NOTES.rate,
      of: (t) => (t.status === "open" ? { text: `${t.interestRate.toFixed(2)}%` } : null),
    },
    status: (t) => (fork.dormant(t) ? { ...POSITION_STATUS.dormant, word: dormant } : POSITION_STATUS[t.status]),
    transactions: transactionCount((t) => t.txCount, NO_REDEMPTIONS_OR_LIQUIDATIONS),
    redemptions: (t) => t.redemptionCount,
    pastLiquidations: { none: "A liquidation ends a Trove, so an open one has none.", standard: "S23" },
    lastActivity: (t) => t.lastActivityAt,
    changedSince: NO_LATER_EVENT,
  };
}
