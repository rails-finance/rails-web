"use client";

// Aave V3 listing — client half. Holds the presentation config + the server-driven
// strategy and hands them to the shared ChainTruthListingPage driver with the SSR
// first-paint data from page.tsx.

import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { aaveV3CountLine } from "@/lib/aave-v3/listing-visibility";
import { type AaveV3PositionRow } from "@/lib/api/fetch-aave-v3-positions";
import { fetchAaveV3Page, countAaveV3 } from "@/lib/aave-v3/list-fetch";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { AAVE_V3_POSITIONS_TABLE } from "@/components/protocol/aave-v3/positions-table";
import { AaveV3ListingStamp } from "@/components/protocol/aave-v3/aave-v3-listing-stamp";
import { POSITIONS_TABLE_ROWS } from "@/lib/shared/positions-table-words";
import {
  aaveV3ListDimensions,
  AAVE_V3_LIST_DEFAULTS,
  AAVE_V3_SORT_OPTIONS,
  type AaveV3ListFilters,
} from "@/lib/aave-v3/list-filter-dimensions";

export interface AaveV3ListingProps {
  initialItems?: AaveV3PositionRow[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function AaveV3Listing({ initialItems, initialTotal, initialKey, initialSearch }: AaveV3ListingProps) {
  return (
    <>
      <ChainTruthListingPage<AaveV3PositionRow, AaveV3ListFilters>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="Aave V3 Positions"
        noun="positions"
        countLine={aaveV3CountLine}
        basePath="/ethereum/aave-v3"
        defaults={AAVE_V3_LIST_DEFAULTS}
        sortOptions={AAVE_V3_SORT_OPTIONS}
        searchPlaceholder="Wallet address or ENS"
        table={AAVE_V3_POSITIONS_TABLE}
        hrefFor={(p) => `/ethereum/aave-v3/${p.wallet}?market=${p.market}`}
        keyFor={(p) => `${p.wallet}|${p.market}`}
        // The rows are the hourly refresh's: the stamp states it (ui-jobs 806).
        stamp={<AaveV3ListingStamp />}
        strategy={serverStrategy<AaveV3PositionRow, AaveV3ListFilters>({
          dimensions: aaveV3ListDimensions(),
          itemsPerPage: POSITIONS_TABLE_ROWS,
          fetchPage: (filters, page) => fetchAaveV3Page(filters, page),
          countDraft: countAaveV3,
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
