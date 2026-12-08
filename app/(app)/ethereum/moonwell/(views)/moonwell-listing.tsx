"use client";

// Moonwell listing — client half. Holds the presentation config (card / href) + the server-driven strategy, and hands them to the shared
// ChainTruthListingPage driver along with the SSR first-paint data from
// page.tsx. The driver owns the toolbar, pagination, debounced search and the
// fetch lifecycle; this file is just the Moonwell-specific config.

import { moonwellCountLine } from "@/lib/moonwell/listing-visibility";
import type { MoonwellPositionSummary } from "@/lib/sources/api/moonwell-positions";
import { fetchMoonwellPage, countMoonwell } from "@/lib/moonwell/list-fetch";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { MoonwellPositionCard, viewFromSummary } from "@/components/protocol/moonwell/moonwell-position-card";
import {
  moonwellListDimensions,
  MOONWELL_LIST_DEFAULTS,
  MOONWELL_SORT_OPTIONS,
  MOONWELL_ITEMS_PER_PAGE,
  type MoonwellListFilters,
} from "@/lib/moonwell/list-filter-dimensions";

export interface MoonwellListingProps {
  initialItems?: MoonwellPositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function MoonwellListing({ initialItems, initialTotal, initialKey, initialSearch }: MoonwellListingProps) {
  return (
    <ChainTruthListingPage<MoonwellPositionSummary, MoonwellListFilters>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet (standard 3.2).",
        standard: "S11",
      }}
      title="Moonwell Positions"
      noun="positions"
      countLine={moonwellCountLine}
      basePath="/ethereum/moonwell"
      defaults={MOONWELL_LIST_DEFAULTS}
      sortOptions={MOONWELL_SORT_OPTIONS}
      searchPlaceholder="Wallet address or ENS"
      renderCard={(p) => <MoonwellPositionCard v={viewFromSummary(p)} surface="listing" />}
      hrefFor={(p) => `/ethereum/moonwell/${p.wallet}`}
      keyFor={(p) => p.wallet}
      strategy={serverStrategy<MoonwellPositionSummary, MoonwellListFilters>({
        dimensions: moonwellListDimensions(),
        itemsPerPage: MOONWELL_ITEMS_PER_PAGE,
        fetchPage: (filters, page) => fetchMoonwellPage(filters, page),
        countDraft: countMoonwell,
      })}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
