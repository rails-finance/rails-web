"use client";

// Basedollar Trove listing — client half. One row per Trove (across 5 collateral branches),
// replayed straight from the Basedollar TroveUpdated events — chain-direct values only
// (branch collateral + BD debt, user-set interest rate, status). There is no
// collateral ratio, no USD (interpreted layers, off by default). Holds the
// presentation config + the in-memory strategy and hands them to the shared
// ChainTruthListingPage driver with the SSR first-paint data from page.tsx.
// The count names the Status choice ("open Troves"); the in-memory tier draws
// the listing's noun, so the noun follows the filters (ui-jobs 805).

import { useState } from "react";
import type { BasedollarTroveSummary } from "@/lib/sources/api/basedollar-troves";
import { fetchBasedollarTroves } from "@/lib/api/fetch-basedollar-troves";
import { ChainTruthListingPage, memoryStrategy } from "@/components/shared/chain-truth-listing-page";
import { decodeListFilters } from "@/lib/shared/list-filter";
import { troveCountLine } from "@/lib/liquity-v2/listing-visibility";
import { BasedollarPositionCard, viewFromSummary } from "@/components/protocol/basedollar/basedollar-position-card";
import {
  basedollarListDimensions,
  BASEDOLLAR_LIST_DEFAULTS,
  BASEDOLLAR_SORT_OPTIONS,
  BASEDOLLAR_APPLY,
  type BasedollarListFilters,
} from "@/lib/basedollar/list-filter-dimensions";

import type { EnsOwner } from "@/lib/shared/ens-owner-search";

export interface BasedollarListingProps {
  initialItems?: BasedollarTroveSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
  initialEnsOwner?: EnsOwner;
}

export function BasedollarListing({
  initialItems,
  initialTotal,
  initialKey,
  initialSearch,
  initialEnsOwner,
}: BasedollarListingProps) {
  const [noun, setNoun] = useState(
    () =>
      troveCountLine(
        decodeListFilters(
          basedollarListDimensions([]),
          new URLSearchParams(initialSearch ?? ""),
          BASEDOLLAR_LIST_DEFAULTS,
        ),
      ).noun,
  );
  return (
    <ChainTruthListingPage<BasedollarTroveSummary, BasedollarListFilters>
      title="Basedollar Troves"
      noun={noun}
      onFilters={(f) => setNoun(troveCountLine(f).noun)}
      basePath="/base/basedollar"
      defaults={BASEDOLLAR_LIST_DEFAULTS}
      sortOptions={BASEDOLLAR_SORT_OPTIONS}
      searchPlaceholder="Trove id or collateral; an address or ENS opens the wallet"
      renderCard={(t) => <BasedollarPositionCard v={viewFromSummary(t)} compact />}
      walletSearch="basedollar"
      hrefFor={(t) => `/base/basedollar/${t.collateralType}/${t.id}`}
      keyFor={(t) => `${t.collateralType}-${t.id}`}
      strategy={memoryStrategy<BasedollarTroveSummary, BasedollarListFilters>({
        fetchAll: () =>
          fetchBasedollarTroves({ sortBy: "debt", sortOrder: "desc", limit: 500, former: true }).then((r) => r.data),
        dimensions: basedollarListDimensions,
        apply: BASEDOLLAR_APPLY,
        // A searched ENS name narrows to its owner (ui-jobs 906).
        ownerSearch: true,
      })}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
      initialEnsOwner={initialEnsOwner}
    />
  );
}
