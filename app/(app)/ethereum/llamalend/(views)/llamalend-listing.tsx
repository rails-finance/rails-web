"use client";

// LlamaLend listing — client half. Holds the presentation config (card / href) + the server-driven strategy, and hands them to the shared
// ChainTruthListingPage driver along with the SSR first-paint data from
// page.tsx. The driver owns the toolbar, pagination, debounced search and the
// fetch lifecycle; this file is just the LlamaLend-specific config.
//
// hrefFor is TWO segments — /llamalend/[controller]/[user] — because that is
// literally the protocol's grain: each controller is an isolated market
// liquidated independently. keyFor is the pair for the same reason.

import { llamalendCountLine } from "@/lib/llamalend/listing-visibility";
import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";
import { fetchLlamalendPage, countLlamalend } from "@/lib/llamalend/list-fetch";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { LLAMALEND_POSITIONS_TABLE } from "@/components/protocol/llamalend/positions-table";
import {
  llamalendListDimensions,
  LLAMALEND_LIST_DEFAULTS,
  LLAMALEND_SORT_OPTIONS,
  LLAMALEND_ITEMS_PER_PAGE,
  type LlamalendListFilters,
} from "@/lib/llamalend/list-filter-dimensions";

export interface LlamalendListingProps {
  initialItems?: LlamalendPositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function LlamalendListing({ initialItems, initialTotal, initialKey, initialSearch }: LlamalendListingProps) {
  return (
    <>
      <ChainTruthListingPage<LlamalendPositionSummary, LlamalendListFilters>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="LlamaLend Positions"
        noun="positions"
        countLine={llamalendCountLine}
        basePath="/ethereum/llamalend"
        defaults={LLAMALEND_LIST_DEFAULTS}
        sortOptions={LLAMALEND_SORT_OPTIONS}
        searchPlaceholder="User address or ENS"
        table={LLAMALEND_POSITIONS_TABLE}
        hrefFor={(p) => `/ethereum/llamalend/${p.controller}/${p.user}`}
        keyFor={(p) => `${p.controller}-${p.user}`}
        strategy={serverStrategy<LlamalendPositionSummary, LlamalendListFilters>({
          dimensions: llamalendListDimensions(),
          itemsPerPage: LLAMALEND_ITEMS_PER_PAGE,
          fetchPage: (filters, page) => fetchLlamalendPage(filters, page),
          countDraft: countLlamalend,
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
