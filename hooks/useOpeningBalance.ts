"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import { type TimelineOpeningBalance, type TimelineWindow, WHOLE_HISTORY } from "@/lib/shared/timeline-opening-balance";

/** How much of its history a position page holds. A timeline read asks for the
 *  newest events; where there are older ones the answer names the block it
 *  starts at (`cutoffBlock`), and what stands before that block is read here
 *  as an opening balance. The rows show while it is out, and the figures that
 *  need the whole history wait for it. A null `cutoffBlock` reads nothing. */
export function useOpeningBalance({
  cutoffBlock,
  initial,
  path,
  params = {},
}: {
  cutoffBlock: number | null;
  /** The server's answer. Null where it had none to give, or its read failed. */
  initial: TimelineOpeningBalance | null;
  /** The timeline's summary route, and what names the position in it. A null
   *  path reads nothing. */
  path: string | null;
  params?: Record<string, string>;
}): { opening: TimelineOpeningBalance | null; window: TimelineWindow } {
  const [opening, setOpening] = useState(initial);
  const [failed, setFailed] = useState(false);
  const position = `${path}?${new URLSearchParams(params)}`;

  useEffect(() => {
    if (opening != null || path == null) return;
    setFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({ path, params, cutoffBlock, signal: ac.signal })
      .then(setOpening)
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, cutoffBlock]);

  const window = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: failed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, failed]);

  return { opening, window };
}
