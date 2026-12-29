"use client";

// Liquity V1 Trove listing — client half. One row per Trove, replayed straight from
// the Liquity V1 TroveUpdated events — chain-direct values only (ETH collateral +
// LUSD debt, status). Liquity V1 is interest-free, so the debt shown is exact; the
// detail page adds the live-read risk surfaces (ratio, runway, queue). Holds the
// presentation config + the server-driven strategy and hands them to the shared
// ChainTruthListingPage driver with the SSR first-paint data from page.tsx; the
// driver owns the toolbar, pagination, debounced search and the fetch lifecycle.

import type { LiquityV1PositionSummary } from "@/lib/sources/api/liquity-v1-positions";
import { useUrlSearchParams } from "@/lib/shared/use-url-search-params";
import { readListQuery } from "@/lib/shared/list-filter";
import { parseListingSearch } from "@/lib/shared/listing-search";
import { fetchLiquityV1Page, countLiquityV1 } from "@/lib/liquity-v1/list-fetch";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { LIQUITY_V1_POSITIONS_TABLE } from "@/components/protocol/liquity-v1/positions-table";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { HolderStrip } from "@/components/shared/holder-strip";
import { HolderKinds, useHolderKinds, type HolderKindPage } from "@/components/shared/holder-kinds";
import type { LiquityV1DepositRow } from "@/lib/sources/api/liquity-v1-sp";
import type { LiquityV1StakeRow } from "@/lib/sources/api/liquity-v1-staking";
import { liquityV1HolderStrip } from "@/lib/liquity-v1/holder-strip";
import {
  LIQUITY_V1_DEPOSITS,
  LIQUITY_V1_STAKES,
  liquityV1TroveHref,
  liquityV1TroveKey,
} from "@/lib/liquity-v1/holder-kinds";
import {
  liquityV1ListDimensions,
  LIQUITY_V1_LIST_DEFAULTS,
  LIQUITY_V1_SORT_OPTIONS,
  LIQUITY_V1_ITEMS_PER_PAGE,
  type LiquityV1ListFilters,
} from "@/lib/liquity-v1/list-filter-dimensions";
import { liquityV1CountLine, statusChoice } from "@/lib/liquity-v1/listing-visibility";

export interface LiquityV1ListingProps {
  initialItems?: LiquityV1PositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

const OTHER_KINDS = [LIQUITY_V1_DEPOSITS, LIQUITY_V1_STAKES];
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function LiquityV1Listing({ initialItems, initialTotal, initialKey, initialSearch }: LiquityV1ListingProps) {
  const q = readListQuery(useUrlSearchParams(initialSearch ?? ""));
  // The wallet's deposit and stake, under the rows and counted in the strip
  // (§1b, §6).
  const { wallet, reads } = useHolderKinds(OTHER_KINDS, q);
  const deposits = reads[LIQUITY_V1_DEPOSITS.id];
  const stakes = reads[LIQUITY_V1_STAKES.id];

  // The strip states the wallet, so it mounts only where the page is the
  // wallet's whole set of Troves: the search names an address, or an ENS name
  // resolved to one (`wallet`), and no pill narrows the rows. It waits for the
  // deposit's and the stake's reads; a failed one leaves its kind unsaid.
  const holderStrip = (items: LiquityV1PositionSummary[], total: number, f: LiquityV1ListFilters) =>
    wallet != null &&
    (ADDRESS.test(f.q.trim()) || parseListingSearch(f.q, false).kind === "ens") &&
    statusChoice(f) === "all" &&
    !f.liquidations.length &&
    !f.redemptions.length &&
    !f.debt.length &&
    !f.coll.length &&
    !f.tx.length &&
    deposits !== undefined &&
    stakes !== undefined ? (
      <HolderStrip
        {...liquityV1HolderStrip(
          { rows: items, total },
          deposits === "failed" ? undefined : (deposits as HolderKindPage<LiquityV1DepositRow>),
          LIQUITY_V1_ITEMS_PER_PAGE,
          wallet,
          stakes === "failed" ? undefined : (stakes as HolderKindPage<LiquityV1StakeRow>),
        )}
      />
    ) : null;

  return (
    <>
      <ChainTruthListingPage<LiquityV1PositionSummary, LiquityV1ListFilters>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="Liquity V1 Troves"
        noun="Troves"
        countLine={liquityV1CountLine}
        basePath="/ethereum/liquity-v1"
        defaults={LIQUITY_V1_LIST_DEFAULTS}
        sortOptions={LIQUITY_V1_SORT_OPTIONS}
        searchPlaceholder="Wallet address or ENS"
        table={LIQUITY_V1_POSITIONS_TABLE}
        hrefFor={liquityV1TroveHref}
        keyFor={liquityV1TroveKey}
        strategy={serverStrategy<LiquityV1PositionSummary, LiquityV1ListFilters>({
          dimensions: liquityV1ListDimensions(),
          itemsPerPage: LIQUITY_V1_ITEMS_PER_PAGE,
          fetchPage: (filters, page) => fetchLiquityV1Page(filters, page),
          countDraft: countLiquityV1,
        })}
        renderAbove={({ items, total, filters }) => holderStrip(items, total, filters)}
        renderBelow={() => <HolderKinds kinds={OTHER_KINDS} reads={reads} wallet={wallet} />}
        initialItems={initialItems}
        initialTotal={initialTotal}
        initialKey={initialKey}
        initialSearch={initialSearch}
      />
      <ProvInspectorLayer />
    </>
  );
}
