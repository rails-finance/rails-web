"use client";

// Compound V2 listing — client half. Holds the presentation config (card / href) + the server-driven strategy, and hands them to the shared
// ChainTruthListingPage driver along with the SSR first-paint data from
// page.tsx. The driver owns the toolbar, pagination, debounced search and the
// fetch lifecycle; this file is just the Compound-V2-specific config.

import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { compoundV2CountLine } from "@/lib/compound-v2/listing-visibility";
import type { CompoundV2PositionSummary } from "@/lib/sources/api/compound-v2-positions";
import { fetchCompoundV2Page, countCompoundV2 } from "@/lib/compound-v2/list-fetch";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { COMPOUND_V2_POSITIONS_TABLE } from "@/components/protocol/compound-v2/positions-table";
import {
  compoundV2ListDimensions,
  COMPOUND_V2_LIST_DEFAULTS,
  COMPOUND_V2_SORT_OPTIONS,
  COMPOUND_V2_ITEMS_PER_PAGE,
  type CompoundV2ListFilters,
} from "@/lib/compound-v2/list-filter-dimensions";

export interface CompoundV2ListingProps {
  initialItems?: CompoundV2PositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function CompoundV2Listing({ initialItems, initialTotal, initialKey, initialSearch }: CompoundV2ListingProps) {
  return (
    <>
      <ChainTruthListingPage<CompoundV2PositionSummary, CompoundV2ListFilters>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="Compound V2 Positions"
        noun="positions"
        countLine={compoundV2CountLine}
        basePath="/ethereum/compound-v2"
        defaults={COMPOUND_V2_LIST_DEFAULTS}
        sortOptions={COMPOUND_V2_SORT_OPTIONS}
        searchPlaceholder="Wallet address or ENS"
        table={COMPOUND_V2_POSITIONS_TABLE}
        hrefFor={(p) => `/ethereum/compound-v2/${p.wallet}`}
        keyFor={(p) => p.wallet}
        strategy={serverStrategy<CompoundV2PositionSummary, CompoundV2ListFilters>({
          dimensions: compoundV2ListDimensions(),
          itemsPerPage: COMPOUND_V2_ITEMS_PER_PAGE,
          fetchPage: (filters, page) => fetchCompoundV2Page(filters, page),
          countDraft: countCompoundV2,
        })}
        initialItems={initialItems}
        initialTotal={initialTotal}
        initialKey={initialKey}
        initialSearch={initialSearch}
      />
      <ProvInspectorLayer />
    </>
  );
}
