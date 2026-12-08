"use client";

// SparkLend listing — client half. Holds the presentation config (card / href) + the server-driven strategy, and hands them to the shared
// ChainTruthListingPage driver along with the SSR first-paint data from page.tsx.
// The driver owns the toolbar, pagination, debounced search and the fetch
// lifecycle; this file is just the Spark-specific config.

import { sparkCountLine } from "@/lib/spark/listing-visibility";
import type { SparkPositionSummary } from "@/lib/sources/api/spark-positions";
import { fetchSparkPage, countSpark } from "@/lib/spark/list-fetch";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { SparkPositionCard, viewFromSummary } from "@/components/protocol/spark/spark-position-card";
import {
  sparkListDimensions,
  SPARK_LIST_DEFAULTS,
  SPARK_SORT_OPTIONS,
  SPARK_ITEMS_PER_PAGE,
  type SparkListFilters,
} from "@/lib/spark/list-filter-dimensions";

export interface SparkListingProps {
  initialItems?: SparkPositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function SparkListing({ initialItems, initialTotal, initialKey, initialSearch }: SparkListingProps) {
  return (
    <ChainTruthListingPage<SparkPositionSummary, SparkListFilters>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet (standard 3.2).",
        standard: "S11",
      }}
      title="SparkLend Positions"
      noun="positions"
      countLine={sparkCountLine}
      basePath="/ethereum/spark"
      defaults={SPARK_LIST_DEFAULTS}
      sortOptions={SPARK_SORT_OPTIONS}
      searchPlaceholder="Wallet address or ENS"
      renderCard={(p) => (
        // The row's Collateral leaves out the supplies that back no borrowing,
        // as the position page's card does.
        <SparkPositionCard
          v={viewFromSummary(p)}
          surface="listing"
          notCollateral={p.notCollateral ? new Set(p.notCollateral) : null}
        />
      )}
      hrefFor={(p) => `/ethereum/spark/${p.wallet}`}
      keyFor={(p) => p.wallet}
      strategy={serverStrategy<SparkPositionSummary, SparkListFilters>({
        dimensions: sparkListDimensions(),
        itemsPerPage: SPARK_ITEMS_PER_PAGE,
        fetchPage: (filters, page) => fetchSparkPage(filters, page),
        countDraft: countSpark,
      })}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
