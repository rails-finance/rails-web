"use client";

// Draws one kept read (lib/shared/page-read.ts). With `rest`, a page with a
// pane starts it once the reader has stood on the event for `READ_REST_MS`:
// moving on, or leaving the event's card, before then starts none. An answer
// already kept is drawn at once and a read under way is joined.

import { useEffect, useMemo, useState } from "react";
import { paneShowsBody, useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import type { PageRead } from "@/lib/shared/page-read";

/** How long the reader stands on an event before its chain read starts. */
export const READ_REST_MS = 1000;

export type PageReadState<T> = { status: "loading" } | { status: "miss" } | { status: "ok"; value: T };

const LOADING = { status: "loading" } as const;
const MISS = { status: "miss" } as const;

/** `url` null asks for nothing and reads as a miss. */
export function usePageRead<T>(read: PageRead<T>, url: string | null, rest = false): PageReadState<T> {
  const pane = useEventPane();
  const waits = rest && pane != null && !pane.still;
  const shown = useEventPaneState(paneShowsBody);
  const held = !waits || shown;
  const [answer, setAnswer] = useState<{ url: string; value: T | null } | null>(null);
  useEffect(() => {
    if (!url || !held || read.get(url) !== undefined) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let leave = () => {};
    const start = () => {
      leave();
      void read.load(url).then((value) => {
        if (live) setAnswer({ url, value });
      });
    };
    if (!waits || read.pending(url)) start();
    else {
      timer = setTimeout(start, READ_REST_MS);
      // The body stands until a scroll rests, so each row the scroll reaches
      // starts the wait again.
      let at = pane.get().at;
      leave = pane.subscribe(() => {
        if (pane.get().at === at) return;
        at = pane.get().at;
        clearTimeout(timer);
        timer = setTimeout(start, READ_REST_MS);
      });
    }
    return () => {
      live = false;
      leave();
      clearTimeout(timer);
    };
  }, [read, url, held, waits, pane]);
  const settled = answer != null && answer.url === url;
  const value = url == null ? null : (read.get(url) ?? (settled ? answer.value : null));
  return useMemo(
    () => (value != null ? { status: "ok", value } : url == null || settled ? MISS : LOADING),
    [value, url, settled],
  );
}
