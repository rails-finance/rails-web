"use client";

// The reads an open card's hooks report to its copy (Copy for LLM, ui-jobs
// 1244; components/shared/event-copy-context.tsx). Apart from the components,
// for the families' read hooks in lib.

import { createContext, useContext, useEffect, useId } from "react";
import type { ReadWords } from "@/lib/shared/card-reads";
import type { CardRead } from "@/lib/shared/event-copy";

/** The reads a card's hooks report, by the hook. */
export const ReadsContext = createContext<Map<string, CardRead> | null>(null);

/** Tells the card's copy of a read made for the open card, from whichever hook
 *  makes it: the copy waits for it and names it where it failed. A null
 *  `state` reads nothing. */
export function useCardRead([what, gives]: ReadWords, state: CardRead["state"] | null): void {
  const reads = useContext(ReadsContext);
  const key = useId();
  useEffect(() => {
    if (!reads || !state) return;
    reads.set(key, { what, gives, state });
    return () => void reads.delete(key);
  }, [reads, key, what, gives, state]);
}

/** The reads told so far, each once however many of the card's parts make it. */
export function useToldReads(): () => CardRead[] {
  const reads = useContext(ReadsContext);
  return () => [...new Map([...(reads?.values() ?? [])].map((r) => [r.what, r])).values()];
}
