"use client";

// A fixture page's context. A page that drew its answer from a
// fixture (lib/shared/rail-map/fixture.ts, lib/lido/history-fixture.ts, Lido
// Lend's LIDO_LEND_FIXTURES) wraps its view in the provider, and only once the
// file was read. Every client read keyed on the page's address or chain asks
// `usePageFixture()` first and, under a fixture, answers with its missing
// state and makes no request: the head (useChainHead), ENS names
// (useEnsName), an address's kind (fetchAddressKind), the wallet summary
// (WalletPositionsMenu), the holder label (useHolderLabel) and the asset
// panel's Prices list, Pendle market and BOLD price. The banner that says the
// rows are made up reads it too where a family's view does.
// scripts/verify/verify-fixture-no-live-reads.ts opens every fixture page and
// fails on any request it makes.

import { createContext, useContext, type ReactNode } from "react";
import type { AaveV3PositionState } from "@/lib/aave-v3/position-state";
import type { MorphoMarketAtBlockResponse } from "@/lib/sources/chain/morpho-position";
import type { BranchShutdownLive } from "@/lib/liquity-fork/shutdown";
import type { LiquityV2BranchCcrResponse } from "@/lib/liquity-v2/branch-ccr";
import type { TroveQueueAnswer } from "@/hooks/useDebtInFront";
import type { ReachAnswer } from "@/lib/liquity-v2/redemption-reach";
import type { WalletCounts } from "@/lib/wallet/summary-counts";
import type { PendleHeld, WalletElsewhere } from "@/lib/wallet/elsewhere";

export interface PageFixture {
  /** The fixture's name: its file's, or the made-up address's. */
  name: string;
  /** What an Aave V3 event's read answers (useAaveV3PositionState), by
   *  transaction; one left out fails. Unset, the cards read nothing. */
  positionStates?: Record<string, AaveV3PositionState>;
  /** What a Morpho event's market read answers (useMorphoAtBlock), by block;
   *  one left out fails. */
  morphoBlocks?: Record<number, MorphoMarketAtBlockResponse>;
  /** What a Liquity V2 Trove's redemption queue read answers
   *  (useDebtInFront). Unset, the read has no answer. */
  troveQueue?: TroveQueueAnswer;
  /** What a Trove's branch shutdown read answers (useBranchShutdown). Unset,
   *  the catalog's record draws alone. */
  shutdown?: BranchShutdownLive;
  /** What a Liquity V2 page's branch read answers (useLiquityV2BranchCcr).
   *  Unset, no branch settles. */
  branchCcr?: LiquityV2BranchCcrResponse;
  /** What a Liquity V2 Trove's Redemptions tab reads (ui-jobs 1233): the
   *  branch's redemptions a day (/api/liquity-v2/redemption-pace), the highest
   *  rate each day, and BOLD's price (/api/liquity-v2/bold-prices/daily).
   *  Unset, the page has no such tab. */
  redemptions?: { pace: unknown; rates: ReachAnswer; price: [number, number, ...unknown[]][] };
  /** What the wallet's summary read answers (useWalletTrail). Unset, the address
   *  menu lists no positions. */
  walletCounts?: WalletCounts;
  /** What the panel's read of liquidity and trades answers (ElsewhereRows).
   *  Unset, it lists none. */
  elsewhere?: WalletElsewhere;
  /** What the panel's Pendle read answers. Unset, the wallet holds none. */
  pendle?: PendleHeld;
}

const PageFixtureContext = createContext<PageFixture | null>(null);

export function PageFixtureProvider({ value, children }: { value: PageFixture | null; children: ReactNode }) {
  return <PageFixtureContext.Provider value={value}>{children}</PageFixtureContext.Provider>;
}

/** The page's fixture, or null on a page that reads the routes. */
export function usePageFixture(): PageFixture | null {
  return useContext(PageFixtureContext);
}
