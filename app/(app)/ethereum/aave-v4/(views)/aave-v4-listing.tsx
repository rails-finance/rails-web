"use client";

// Aave V4 landing — client half. Holds the presentation config (card / href) + the server-driven strategy and hands them to the shared
// ChainTruthListingPage driver with the SSR first-paint data from page.tsx. The
// driver owns the toolbar, pagination, debounced search, URL and the fetch
// lifecycle; this file is the V4-specific config plus the interpretation the
// driver models through opt-in seams:
//   • dynamic dimensions — the facet OPTIONS depend on the selected market: spoke
//     options scope to the chosen hubs, and Supplying / Borrowing options come
//     from the asset universe fetched for that market (the `useExternalState` hook
//     below). `aaveV4ListDimensions(filters, universe)` is the dynamic builder.
//   • reconcile — once the (market-scoped) universe loads, prune any supply/borrow
//     asset selection that isn't offered there (`reconcileAaveV4Assets`).
//   • wallet-dispatch — search a wallet ⇒ header pill + recents (the `onFilters`
//     seam, resolving ENS the same way the old body did).
//
// Graduated from the old bespoke AaveV4ListingClient (decision 0009): the framer
// entrance, hand-rolled URL encode/decode + list-query, manual pagination and the
// inline asset-universe/prune effects are all gone — the shared driver + the two
// seams replace them.

import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { useCallback, useEffect, useRef, useState } from "react";
import { AAVE_V4_POSITIONS_TABLE } from "@/components/protocol/aave-v4/positions-table";
import { useWalletContext } from "@/components/nav/wallet-context";
import { POSITIONS_TABLE_ROWS } from "@/lib/shared/positions-table-words";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { type AaveV4SpokePositionRow } from "@/lib/api/fetch-aave-v4-spoke-positions";
import { fetchAaveV4Page, countAaveV4 } from "@/lib/aave-v4/list-fetch";
import { fetchAaveV4AssetUniverse, type AaveV4AssetUniverseEntry } from "@/lib/api/fetch-aave-v4-asset-universe";
import { aaveV4CountLine } from "@/lib/aave-v4/listing-visibility";
import { slugifySpoke } from "@/lib/aave-v4/spoke-meta";
import {
  aaveV4ListDimensions,
  reconcileAaveV4Assets,
  AAVE_V4_LIST_DEFAULTS,
  AAVE_V4_SORT_OPTIONS,
  type AaveV4ListFilters,
} from "@/lib/aave-v4/list-filter-dimensions";
import { resolvedEnsAddress } from "@/lib/shared/ens-owner-search";
import { parseAaveV4Search } from "@/lib/aave-v4/search";

export interface AaveV4ListingProps {
  initialItems?: AaveV4SpokePositionRow[];
  initialTotal?: number;
  initialNote?: string;
  initialKey?: string;
  initialSearch?: string;
}

/** The asset universe scoped to the selected market — the driver's external-state
 *  hook. Refetched whenever the selected spokes/hubs change; with a market
 *  selected the response carries config-truthful availability so the pills list
 *  only the assets that market actually offers. Empty until the call returns;
 *  failure is non-fatal (the asset dimensions just stay empty). */
function useAaveV4AssetUniverse(filters: AaveV4ListFilters): AaveV4AssetUniverseEntry[] {
  const [universe, setUniverse] = useState<AaveV4AssetUniverseEntry[]>([]);
  // Stable primitive deps so the effect only refires on actual market changes.
  const spokesKey = filters.spokes.join(",");
  const hubsKey = filters.hubs.join(",");
  useEffect(() => {
    let cancelled = false;
    fetchAaveV4AssetUniverse({
      spokes: spokesKey ? spokesKey.split(",") : [],
      hubs: hubsKey ? hubsKey.split(",") : [],
    })
      .then((r) => {
        if (!cancelled) setUniverse(r.assets);
      })
      .catch(() => {
        /* non-fatal — leave the asset dimensions empty */
      });
    return () => {
      cancelled = true;
    };
  }, [spokesKey, hubsKey]);
  return universe;
}

export function AaveV4Listing({
  initialItems,
  initialTotal,
  initialNote,
  initialKey,
  initialSearch,
}: AaveV4ListingProps) {
  // Wallet-view dispatch: surface the searched wallet in the header pill + recents.
  // Guarded by the last identity so a page/sort change doesn't re-dispatch/re-resolve.
  const { setWallets } = useWalletContext();
  const lastIdentityRef = useRef<string | null>(null);
  const onFilters = useCallback(
    (f: AaveV4ListFilters) => {
      const { wallet, ownerEns } = parseAaveV4Search(f.q);
      const key = wallet ?? ownerEns ?? "";
      if (lastIdentityRef.current === key) return;
      lastIdentityRef.current = key;
      if (wallet) {
        setWallets([wallet], { [wallet]: null });
        return;
      }
      if (ownerEns) {
        (async () => {
          // The listing's fetch resolves the name; this reads its answer.
          const address = await resolvedEnsAddress(ownerEns);
          if (address) setWallets([address], { [address]: ownerEns });
        })();
      }
    },
    [setWallets],
  );

  return (
    <>
      <ChainTruthListingPage<AaveV4SpokePositionRow, AaveV4ListFilters, AaveV4AssetUniverseEntry[]>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="Aave V4 Positions"
        noun="positions"
        countLine={aaveV4CountLine}
        basePath="/ethereum/aave-v4"
        defaults={AAVE_V4_LIST_DEFAULTS}
        sortOptions={AAVE_V4_SORT_OPTIONS}
        searchPlaceholder="Wallet address or ENS"
        table={AAVE_V4_POSITIONS_TABLE}
        hrefFor={(row) =>
          `/ethereum/aave-v4/spoke/${slugifySpoke(row.spokeName) ?? encodeURIComponent(row.spokeName)}/${row.wallet}`
        }
        keyFor={(row) => `${row.wallet}:${row.spoke}`}
        strategy={serverStrategy<AaveV4SpokePositionRow, AaveV4ListFilters, AaveV4AssetUniverseEntry[]>({
          dimensions: (filters, universe) => aaveV4ListDimensions(filters, universe),
          useExternalState: useAaveV4AssetUniverse,
          reconcile: reconcileAaveV4Assets,
          itemsPerPage: POSITIONS_TABLE_ROWS,
          fetchPage: (filters, page) => fetchAaveV4Page(filters, page),
          // A draft's total, one row asked (the editors' "Show N", ui-jobs 805).
          countDraft: countAaveV4,
        })}
        onFilters={onFilters}
        initialItems={initialItems}
        initialTotal={initialTotal}
        initialNote={initialNote}
        initialKey={initialKey}
        initialSearch={initialSearch}
      />
      <ProvInspectorLayer />
    </>
  );
}
