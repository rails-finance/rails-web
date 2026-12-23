"use client";

// The f(x) position page's client reads under a fixture page
// (components/shared/page-fixture.tsx): each of them answers from the
// fixture's file and makes no request.

import { createContext, useContext, type ReactNode } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { FxRatioLog } from "@/lib/fx/ratio-log";
import type { FxStateAt } from "@/lib/sources/chain/fx-event-state";
import type { FxPoolTerms } from "@/lib/sources/chain/fx-terms";

/** The answers a fixture holds, each as its route gives it. */
export interface FxFixtureReads {
  /** /api/chain/fx/event-state's reads, by block. */
  reads: Record<string, FxStateAt>;
  /** /api/chain/fx/terms. */
  terms?: FxPoolTerms;
  /** /api/chain/fx/ratio-log. */
  ratioLog?: FxRatioLog;
}

const NO_READS: FxFixtureReads = { reads: {} };
const FxFixtureReadsContext = createContext<FxFixtureReads>(NO_READS);

export function FxFixtureReadsProvider({ value, children }: { value: FxFixtureReads; children: ReactNode }) {
  return <FxFixtureReadsContext.Provider value={value}>{children}</FxFixtureReadsContext.Provider>;
}

/** The fixture's answers, or null on a page that reads the routes. */
export function useFxFixtureReads(): FxFixtureReads | null {
  const reads = useContext(FxFixtureReadsContext);
  return usePageFixture() != null ? reads : null;
}
