"use client";

// The page's holder facts for its client half (lib/shared/holder-facts.ts).
// A component that would read the holder's name, kind or label asks here
// first, and under the provider makes no request for that address: what the
// server did not have in time stays off the page for this visit.

import { createContext, useContext, type ReactNode } from "react";
import type { HolderFacts } from "@/lib/shared/holder-facts";

const HolderFactsContext = createContext<HolderFacts | null>(null);

export function HolderFactsProvider({ value, children }: { value: HolderFacts | null; children: ReactNode }) {
  return <HolderFactsContext.Provider value={value}>{children}</HolderFactsContext.Provider>;
}

/** The facts the page came with for `address`, or null where it came with
 *  none for that address (or, given `chainId`, that chain). */
export function useHolderFacts(address: string | null | undefined, chainId?: number | null): HolderFacts | null {
  const facts = useContext(HolderFactsContext);
  if (!facts || facts.address !== address?.toLowerCase()) return null;
  return chainId != null && facts.chainId !== chainId ? null : facts;
}
