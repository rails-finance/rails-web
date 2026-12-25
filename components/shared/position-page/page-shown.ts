"use client";

// What a part of a position page had when the page was shown: a line still
// unread then is stated as unread, and what lands after is not added
// (position-wait.tsx).

import { createContext, useCallback, useContext, useState } from "react";

/** Whether the page still waits unseen behind its placeholder. */
export const PageWaitingContext = createContext(true);

/** `now` as it stood when the page was shown, where `reading` was still true
 *  then; null else, and once the reader asks for it again (`release`). */
export function useUnreadAtShow<T>(reading: boolean, now: T): { kept: T | null; release: () => void } {
  const waiting = useContext(PageWaitingContext);
  const [was, setWas] = useState(waiting);
  const [kept, setKept] = useState<{ value: T } | null>(null);
  if (was !== waiting) {
    setWas(waiting);
    if (!waiting && reading) setKept({ value: now });
  }
  return { kept: kept && kept.value, release: useCallback(() => setKept(null), []) };
}

/** The flows as a page shown without them has them. */
export const UNREAD_FLOWS = { read: "failed" as const, timeline: null, replay: null };
