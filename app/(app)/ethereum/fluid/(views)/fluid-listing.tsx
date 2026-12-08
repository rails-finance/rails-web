"use client";

// Fluid listing — client half. Holds the presentation config (card / href) + the server-driven strategy, and hands them to the shared
// ChainTruthListingPage driver along with the SSR first-paint data from
// page.tsx. Positions are NFTs — the wallet search filters by current owner,
// and each card links to /fluid/<nftId>.

import { fluidCountLine } from "@/lib/fluid/listing-visibility";
import type { FluidPositionSummary } from "@/lib/sources/api/fluid-positions";
import { fetchFluidPage, countFluid } from "@/lib/fluid/list-fetch";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { FluidPositionCard, viewFromSummary } from "@/components/protocol/fluid/fluid-position-card";
import {
  fluidListDimensions,
  FLUID_LIST_DEFAULTS,
  FLUID_SORT_OPTIONS,
  FLUID_ITEMS_PER_PAGE,
  type FluidListFilters,
} from "@/lib/fluid/list-filter-dimensions";

export interface FluidListingProps {
  initialItems?: FluidPositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function FluidListing({ initialItems, initialTotal, initialKey, initialSearch }: FluidListingProps) {
  return (
    <ChainTruthListingPage<FluidPositionSummary, FluidListFilters>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet (standard 3.2).",
        standard: "S11",
      }}
      title="Fluid Positions"
      noun="positions"
      countLine={fluidCountLine}
      basePath="/ethereum/fluid"
      defaults={FLUID_LIST_DEFAULTS}
      sortOptions={FLUID_SORT_OPTIONS}
      searchPlaceholder="Owner address, ENS or NFT id"
      renderCard={(p) => <FluidPositionCard v={viewFromSummary(p)} surface="listing" />}
      hrefFor={(p) => `/ethereum/fluid/${p.nftId}`}
      keyFor={(p) => p.nftId}
      strategy={serverStrategy<FluidPositionSummary, FluidListFilters>({
        dimensions: (f) => fluidListDimensions(f),
        itemsPerPage: FLUID_ITEMS_PER_PAGE,
        fetchPage: (filters, page) => fetchFluidPage(filters, page),
        // A draft's total, one row asked (the editors' "Show N", ui-jobs 805).
        countDraft: countFluid,
      })}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
