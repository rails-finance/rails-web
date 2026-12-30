"use client";

// Fluid listing — client half. Holds the presentation config (card / href) + the server-driven strategy, and hands them to the shared
// ChainTruthListingPage driver along with the SSR first-paint data from
// page.tsx. Positions are NFTs — the wallet search filters by current owner,
// and each card links to /fluid/<nftId>.

import { useEffect, useState } from "react";
import { oneTokenSortNote } from "@/lib/shared/one-token-sorts";
import { fluidCountLine } from "@/lib/fluid/listing-visibility";
import type { FluidPositionSummary } from "@/lib/sources/api/fluid-positions";
import { fetchFluidPage, countFluid, readFluidTokens } from "@/lib/fluid/list-fetch";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { FLUID_POSITIONS_TABLE } from "@/components/protocol/fluid/positions-table";
import {
  fluidListDimensions,
  FLUID_LIST_DEFAULTS,
  FLUID_ITEMS_PER_PAGE,
  FLUID_TOKENS_LOADING,
  fluidOneToken,
  fluidSortOptions,
  settleFluidSort,
  type FluidListFilters,
  type FluidTokensState,
} from "@/lib/fluid/list-filter-dimensions";

export interface FluidListingProps {
  initialItems?: FluidPositionSummary[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

// One read of the tokens a browser session, shared by the filters' options and
// the page fetch.
let tokensState: FluidTokensState = FLUID_TOKENS_LOADING;
let tokensPromise: Promise<FluidTokensState> | null = null;

function ensureTokens(): Promise<FluidTokensState> {
  tokensPromise ??= readFluidTokens().then((s) => (tokensState = s));
  return tokensPromise;
}

function useFluidTokens(): FluidTokensState {
  const [state, setState] = useState<FluidTokensState>(tokensState);
  useEffect(() => {
    let cancelled = false;
    ensureTokens().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

export function FluidListing({ initialItems, initialTotal, initialKey, initialSearch }: FluidListingProps) {
  return (
    <>
      <ChainTruthListingPage<FluidPositionSummary, FluidListFilters, FluidTokensState>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="Fluid Positions"
        noun="positions"
        countLine={fluidCountLine}
        basePath="/ethereum/fluid"
        defaults={FLUID_LIST_DEFAULTS}
        sortOptions={fluidSortOptions}
        // Without the tokens there is no filter to send a reader to.
        sortNote={(f, tokens) => (tokens.status === "unavailable" ? null : oneTokenSortNote(fluidOneToken(f, tokens)))}
        searchPlaceholder="Owner address, ENS or NFT id"
        table={FLUID_POSITIONS_TABLE}
        hrefFor={(p) => `/ethereum/fluid/${p.nftId}`}
        keyFor={(p) => p.nftId}
        strategy={serverStrategy<FluidPositionSummary, FluidListFilters, FluidTokensState>({
          dimensions: fluidListDimensions,
          useExternalState: useFluidTokens,
          reconcile: settleFluidSort,
          itemsPerPage: FLUID_ITEMS_PER_PAGE,
          fetchPage: (filters, page) => fetchFluidPage(filters, page, undefined, undefined, undefined, ensureTokens),
          // A draft's total, one row asked (the editors' "Show N", ui-jobs 805).
          countDraft: countFluid,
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
