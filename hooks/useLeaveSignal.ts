"use client";

// The stop signal a page hands to its grouped reads (lib/shared/level-reads.ts):
// aborted when the page is left, or when `reads`, the name of what it reads for,
// changes. New rows on the same name let the group under way finish.

import { useEffect, useRef, type RefObject } from "react";

/** Call it above the effects that read `.current`. */
export function useLeaveSignal(reads: string): RefObject<AbortSignal | undefined> {
  const signal = useRef<AbortSignal | undefined>(undefined);
  useEffect(() => {
    const ac = new AbortController();
    signal.current = ac.signal;
    return () => ac.abort();
  }, [reads]);
  return signal;
}
