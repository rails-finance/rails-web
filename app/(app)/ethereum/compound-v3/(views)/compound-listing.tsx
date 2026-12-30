"use client";

// Compound V3 listing — client half. Holds the presentation config + the
// server-driven strategy and hands them to the shared ChainTruthListingPage driver
// with the SSR first-paint data from page.tsx.

import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { compoundCountLine } from "@/lib/compound/listing-visibility";
import { useCallback, useRef } from "react";
import type { CompoundPositionSummary } from "@/lib/sources/api/compound-positions";
import { fetchCompoundPage, countCompound } from "@/lib/compound/list-fetch";
import { useWalletContext } from "@/components/nav/wallet-context";
import { POSITIONS_TABLE_ROWS } from "@/lib/shared/positions-table-words";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { COMPOUND_POSITIONS_TABLE } from "@/components/protocol/compound/positions-table";
import {
  compoundListDimensions,
  COMPOUND_LIST_DEFAULTS,
  COMPOUND_SORT_OPTIONS,
  type CompoundListFilters,
} from "@/lib/compound/list-filter-dimensions";

export interface CompoundListingProps {
  initialItems?: CompoundPositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function CompoundListing({ initialItems, initialTotal, initialKey, initialSearch }: CompoundListingProps) {
  // Wallet-view dispatch: surface the searched wallet in the header pill + recents,
  // the same seam Aave V4's listing uses. Guarded by the last identity so a
  // page/sort change doesn't re-dispatch. It dispatches on a well-formed 0x
  // address only: an ENS search resolves inside the fetch (lib/compound/list-fetch.ts),
  // and the box keeps the name.
  const { setWallets } = useWalletContext();
  const lastIdentityRef = useRef<string | null>(null);
  const onFilters = useCallback(
    (f: CompoundListFilters) => {
      const q = f.q.trim().toLowerCase();
      const wallet = /^0x[a-f0-9]{40}$/.test(q) ? q : "";
      if (lastIdentityRef.current === wallet) return;
      lastIdentityRef.current = wallet;
      if (wallet) setWallets([wallet], { [wallet]: null });
    },
    [setWallets],
  );

  return (
    <>
      <ChainTruthListingPage<CompoundPositionSummary, CompoundListFilters>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="Compound V3 Accounts"
        noun="accounts"
        countLine={compoundCountLine}
        basePath="/ethereum/compound-v3"
        defaults={COMPOUND_LIST_DEFAULTS}
        sortOptions={COMPOUND_SORT_OPTIONS}
        searchPlaceholder="Wallet address or ENS"
        table={COMPOUND_POSITIONS_TABLE}
        hrefFor={(p) => `/ethereum/compound-v3/${p.market}/${p.account}`}
        keyFor={(p) => `${p.market}:${p.account}`}
        strategy={serverStrategy<CompoundPositionSummary, CompoundListFilters>({
          dimensions: compoundListDimensions(),
          itemsPerPage: POSITIONS_TABLE_ROWS,
          fetchPage: (filters, page) => fetchCompoundPage(filters, page),
          countDraft: countCompound,
        })}
        onFilters={onFilters}
        initialItems={initialItems}
        initialTotal={initialTotal}
        initialKey={initialKey}
        initialSearch={initialSearch}
      />
      <ProvInspectorLayer />
    </>
  );
}
