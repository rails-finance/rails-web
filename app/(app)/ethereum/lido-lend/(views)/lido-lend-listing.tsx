"use client";

// Lido Lend listing — client half: the card, the href and the server
// strategy, handed to the shared listing driver.

import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { LidoLendPositionCard } from "@/components/protocol/lido-lend/lido-lend-position-card";
import {
  LidoLendFixtureNote,
  LidoLendHistoryLoadingNote,
} from "@/components/protocol/lido-lend/lido-lend-fixture-note";
import { LidoLendHistoryLoading } from "@/lib/lido-lend/loading";
import {
  fetchLidoLendListingPage,
  lidoLendCountLine,
  LIDO_LEND_ITEMS_PER_PAGE,
  LIDO_LEND_LIST_DEFAULTS,
  lidoLendListDimensions,
  lidoLendSortOptions,
  type LidoLendListFilters,
} from "@/lib/lido-lend/listing";
import { LIDO_LEND_BASE_PATH, lidoLendPositionHref } from "@/lib/lido-lend/deployment";
import type { LidoLendPositionSummary } from "@/lib/lido-lend/rows";

export interface LidoLendListingProps {
  initialItems?: LidoLendPositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
  fixtures?: boolean;
}

export function LidoLendListing({
  initialItems,
  initialTotal,
  initialKey,
  initialSearch,
  fixtures,
}: LidoLendListingProps) {
  return (
    <ChainTruthListingPage<LidoLendPositionSummary, LidoLendListFilters>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet (standard 3.2).",
        standard: "S11",
      }}
      title="Lido Lend positions on Ethereum"
      noun="positions"
      countLine={lidoLendCountLine}
      basePath={LIDO_LEND_BASE_PATH}
      defaults={LIDO_LEND_LIST_DEFAULTS}
      sortOptions={lidoLendSortOptions}
      searchPlaceholder="Address or ENS"
      headerExtra={fixtures ? <LidoLendFixtureNote /> : undefined}
      renderCard={(p) => <LidoLendPositionCard p={p} surface="listing" />}
      hrefFor={(p) => lidoLendPositionHref(p.marketId, p.account)}
      keyFor={(p) => `${p.positionId}:${p.sides.join(",")}`}
      strategy={serverStrategy<LidoLendPositionSummary, LidoLendListFilters>({
        dimensions: lidoLendListDimensions(),
        itemsPerPage: LIDO_LEND_ITEMS_PER_PAGE,
        search: { takesId: false },
        fetchPage: (filters, page) => fetchLidoLendListingPage(filters, page),
        countDraft: (filters) => fetchLidoLendListingPage(filters, 1, { limit: 1 }).then((r) => r.total),
      })}
      renderError={(err) => (err instanceof LidoLendHistoryLoading ? <LidoLendHistoryLoadingNote /> : null)}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
