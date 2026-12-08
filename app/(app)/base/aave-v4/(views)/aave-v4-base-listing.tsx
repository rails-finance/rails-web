"use client";

// Aave V4 Base listing — client half. The shared listing driver with the
// Ethereum Aave V4 listing card, pointed at /api/aave-v4-base. One hub and one
// spoke, so no hub or spoke facet; the asset facets are the spoke's reserves.
// Each row's balances are the spoke's own read at the block after the
// account's last event (rails-ops decision 0018), valued at the lane's latest
// oracle prices.

import { useEffect, useState } from "react";
import { AaveV4PositionListingCard } from "@/components/aave-v4/AaveV4PositionListingCard";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { type AaveV4SpokePositionRow } from "@/lib/api/fetch-aave-v4-spoke-positions";
import { fetchAaveV4BasePage, countAaveV4Base } from "@/lib/aave-v4-base/list-fetch";
import { aaveV4CountLine } from "@/lib/aave-v4/listing-visibility";
import { slugifySpoke } from "@/lib/aave-v4/spoke-meta";
import {
  aaveV4BaseListDimensions,
  AAVE_V4_BASE_LIST_DEFAULTS,
  AAVE_V4_BASE_SORT_OPTIONS,
} from "@/lib/aave-v4-base/list-filter-dimensions";
import {
  AAVE_V4_ITEMS_PER_PAGE,
  reconcileAaveV4Assets,
  type AaveV4ListFilters,
} from "@/lib/aave-v4/list-filter-dimensions";
import type { AaveV4AssetUniverseEntry } from "@/lib/api/fetch-aave-v4-asset-universe";
import { fetchAaveV4BaseAssetUniverse } from "@/lib/api/fetch-aave-v4-base-asset-universe";

export interface AaveV4BaseListingProps {
  initialItems?: AaveV4SpokePositionRow[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

/** The Equities hub's roster, fetched once. A failure is non-fatal: the asset
 *  facets stay empty and the listing still loads. */
function useAaveV4BaseAssetUniverse(): AaveV4AssetUniverseEntry[] {
  const [universe, setUniverse] = useState<AaveV4AssetUniverseEntry[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetchAaveV4BaseAssetUniverse()
      .then((u) => {
        if (!cancelled) setUniverse(u);
      })
      .catch(() => {
        /* non-fatal: leave the asset dimensions empty */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return universe;
}

export function AaveV4BaseListing({ initialItems, initialTotal, initialKey, initialSearch }: AaveV4BaseListingProps) {
  return (
    <ChainTruthListingPage<AaveV4SpokePositionRow, AaveV4ListFilters, AaveV4AssetUniverseEntry[]>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet (standard 3.2).",
        standard: "S11",
      }}
      title="Aave V4 Positions"
      noun="positions"
      countLine={aaveV4CountLine}
      basePath="/base/aave-v4"
      defaults={AAVE_V4_BASE_LIST_DEFAULTS}
      sortOptions={AAVE_V4_BASE_SORT_OPTIONS}
      searchPlaceholder="Wallet address or ENS"
      renderCard={(row) => <AaveV4PositionListingCard row={row} />}
      hrefFor={(row) =>
        `/base/aave-v4/spoke/${slugifySpoke(row.spokeName) ?? encodeURIComponent(row.spokeName)}/${row.wallet}`
      }
      keyFor={(row) => `${row.wallet}:${row.spoke}`}
      strategy={serverStrategy<AaveV4SpokePositionRow, AaveV4ListFilters, AaveV4AssetUniverseEntry[]>({
        dimensions: (_filters, universe) => aaveV4BaseListDimensions(universe),
        useExternalState: useAaveV4BaseAssetUniverse,
        reconcile: reconcileAaveV4Assets,
        itemsPerPage: AAVE_V4_ITEMS_PER_PAGE,
        fetchPage: (filters, page) => fetchAaveV4BasePage(filters, page),
        // A draft's total, one row asked (the editors' "Show N", ui-jobs 805).
        countDraft: countAaveV4Base,
      })}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
