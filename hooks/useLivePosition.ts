"use client";

import { useCallback, useEffect, useState } from "react";
import { startLiveRead } from "@/lib/shared/live-read";

/** A position's live chain read, off the critical path: the indexed figures
 *  draw first, and `settled` says when the wait is over, whether the read
 *  answered, came back stale or threw. `chain` holds a fresh answer alone. */
export function useLivePosition<T extends { chainStale?: boolean }>({
  position,
  fixture,
  read,
}: {
  /** What names the position. Null reads nothing. */
  position: string | null;
  /** A page fixture's answer, which stands in for the read. Undefined on a
   *  page that has none. */
  fixture: T | null | undefined;
  read: () => Promise<T>;
}): {
  chain: T | null;
  settled: boolean;
  /** Reads it again. */
  again: () => void;
} {
  const fixtured = fixture !== undefined;
  const [chain, setChain] = useState<T | null>(fixture ?? null);
  const [settled, setSettled] = useState(fixtured);
  const [tries, setTries] = useState(0);
  const again = useCallback(() => setTries((n) => n + 1), []);

  useEffect(() => {
    if (position == null || fixtured) return;
    setChain(null);
    setSettled(false);
    return startLiveRead(read, { answer: setChain, settled: () => setSettled(true) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, fixtured, tries]);

  return { chain, settled, again };
}
