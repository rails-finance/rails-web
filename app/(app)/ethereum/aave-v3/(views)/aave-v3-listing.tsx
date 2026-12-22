"use client";

// Aave V3 listing — client half. Holds the presentation config + the server-driven
// strategy and hands them to the shared ChainTruthListingPage driver with the SSR
// first-paint data from page.tsx.

import { aaveV3CountLine } from "@/lib/aave-v3/listing-visibility";
import { type AaveV3PositionRow } from "@/lib/api/fetch-aave-v3-positions";
import { fetchAaveV3Page, fetchAaveV3TablePage, countAaveV3 } from "@/lib/aave-v3/list-fetch";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { AaveV3PositionsTable } from "@/components/protocol/aave-v3/aave-v3-positions-table";
import { AaveV3ListingStamp } from "@/components/protocol/aave-v3/aave-v3-listing-stamp";
import {
  AaveV3PositionCard,
  notCollateralOf,
  viewFromSummary,
} from "@/components/protocol/aave-v3/aave-v3-position-card";
import {
  aaveV3ListDimensions,
  AAVE_V3_LIST_DEFAULTS,
  AAVE_V3_SORT_OPTIONS,
  AAVE_V3_ITEMS_PER_PAGE,
  AAVE_V3_TABLE_ROWS,
  type AaveV3ListFilters,
} from "@/lib/aave-v3/list-filter-dimensions";

export interface AaveV3ListingProps {
  initialItems?: AaveV3PositionRow[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

const hrefFor = (p: AaveV3PositionRow) => `/ethereum/aave-v3/${p.wallet}?market=${p.market}`;

export function AaveV3Listing({ initialItems, initialTotal, initialKey, initialSearch }: AaveV3ListingProps) {
  return (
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
      renderCard={(p) => <AaveV3PositionCard v={viewFromSummary(p)} notCollateral={notCollateralOf(p)} />}
      hrefFor={hrefFor}
      table={{
        itemsPerPage: AAVE_V3_TABLE_ROWS,
        fetchPage: (filters, page) => fetchAaveV3TablePage(filters, page),
        renderRows: (items) => <AaveV3PositionsTable rows={items} hrefFor={hrefFor} />,
      }}
      keyFor={(p) => `${p.wallet}|${p.market}`}
      // The rows are the hourly refresh's: the stamp states it (ui-jobs 806).
      stamp={<AaveV3ListingStamp />}
      strategy={serverStrategy<AaveV3PositionRow, AaveV3ListFilters>({
        dimensions: aaveV3ListDimensions(),
        itemsPerPage: AAVE_V3_ITEMS_PER_PAGE,
        fetchPage: (filters, page) => fetchAaveV3Page(filters, page),
        countDraft: countAaveV3,
      })}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
