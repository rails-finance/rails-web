"use client";

// The vault page's client reads under a fixture page
// (components/shared/page-fixture.tsx): each of them answers from the
// fixture's file and makes no request.

import { createContext, useContext, type ReactNode } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { DailyAnswer } from "@/lib/api/fetch-daily-prices";
import type { MakerRateLogResponse } from "@/lib/api/fetch-makerdao-rate-log";
import type { MakerAuctionRead, MakerIlkAt, MakerMatChange } from "@/lib/makerdao/chain-history-types";
import type { MakerFeedLog } from "@/lib/makerdao/feed-log";

/** The answers a fixture holds, each as its route gives it. */
export interface MakerFixtureReads {
  /** /api/prices/daily for the ilk's series; absent, that read failed. */
  daily?: DailyAnswer;
  /** /api/chain/makerdao/feed-log. */
  feedLog?: MakerFeedLog;
  /** /api/makerdao/ilks/<ilk>/rate-log. */
  rateLog?: MakerRateLogResponse;
  /** /api/chain/makerdao/ilk-at's reads, by block. */
  ilkAt?: Record<string, MakerIlkAt>;
  /** /api/chain/makerdao/mat-changes over the vault's whole life. */
  matChanges?: MakerMatChange[];
  /** /api/chain/makerdao/auction, one for each liquidation. */
  auctions?: MakerAuctionRead[];
}

const NO_READS: MakerFixtureReads = {};
const MakerFixtureReadsContext = createContext<MakerFixtureReads>(NO_READS);

export function MakerFixtureReadsProvider({
  value,
  children,
}: {
  value: MakerFixtureReads | null;
  children: ReactNode;
}) {
  return <MakerFixtureReadsContext.Provider value={value ?? NO_READS}>{children}</MakerFixtureReadsContext.Provider>;
}

/** The fixture's answers, or null on a page that reads the routes. */
export function useMakerFixtureReads(): MakerFixtureReads | null {
  const reads = useContext(MakerFixtureReadsContext);
  return usePageFixture() != null ? reads : null;
}
