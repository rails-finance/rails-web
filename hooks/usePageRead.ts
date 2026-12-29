"use client";

// Draws one kept read (lib/shared/page-read.ts). With `rest`, a page with a
// pane starts it once the reader has stood on the event for `READ_REST_MS`:
// moving on, or leaving the event's card, before then starts none. An answer
// already kept is drawn at once and a read under way is joined.

import type { ReadWords } from "@/lib/shared/card-reads";
import { useEffect, useMemo, useState } from "react";
import { useCardRead } from "@/components/shared/event-copy-context";
import { paneShowsBody, useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import { startAtRest, type PageRead } from "@/lib/shared/page-read";

/** How long the reader stands on an event before its chain read starts. */
export const READ_REST_MS = 1000;

export type PageReadState<T> = { status: "loading" } | { status: "miss" } | { status: "ok"; value: T };

const LOADING = { status: "loading" } as const;
const MISS = { status: "miss" } as const;

const NO_WORDS: ReadWords = ["", ""];
const COPY_STATE = { loading: "out", ok: "held", miss: "failed" } as const;

/** `url` null asks for nothing and reads as a miss. `words` tell the card's copy of the read. */
export function usePageRead<T>(
  read: PageRead<T>,
  url: string | null,
  rest = false,
  words?: ReadWords,
): PageReadState<T> {
  const pane = useEventPane();
  const waits = rest && pane != null && !pane.still;
  const shown = useEventPaneState(paneShowsBody);
  const held = !waits || shown;
  const [answer, setAnswer] = useState<{ url: string; value: T | null } | null>(null);
  useEffect(() => {
    if (!url || !held || read.get(url) !== undefined) return;
    let live = true;
    let stop = () => {};
    const start = () => {
      void read.load(url).then((value) => {
        if (live) setAnswer({ url, value });
      });
    };
    if (!waits || read.pending(url)) start();
    // The body stands until a scroll rests, so each row the scroll reaches
    // starts the wait again.
    else stop = startAtRest({ at: () => pane.get().at, subscribe: pane.subscribe }, start, READ_REST_MS);
    return () => {
      live = false;
      stop();
    };
  }, [read, url, held, waits, pane]);
  const settled = answer != null && answer.url === url;
  const value = url == null ? null : (read.get(url) ?? (settled ? answer.value : null));
  const state: PageReadState<T>["status"] = value != null ? "ok" : url == null || settled ? "miss" : "loading";
  useCardRead(words ?? NO_WORDS, url && words ? COPY_STATE[state] : null);
  return useMemo(
    () => (value != null ? { status: "ok", value } : url == null || settled ? MISS : LOADING),
    [value, url, settled],
  );
}
