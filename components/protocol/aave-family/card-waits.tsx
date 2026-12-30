"use client";

// The waits of an Aave V3 or SparkLend event's card on a page that holds part
// of its history (hooks/useAaveFamilyHistory.ts).

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { paneShowsBody, useEventPaneState } from "@/components/shared/event-pane";
import { FlowFocusContext, useFlowFocus, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import { WaitLine } from "@/components/shared/ask-again";
import { notYet, waitHook, type ReadWait } from "@/lib/shared/read-wait";
import { TryAgain } from "@/components/shared/try-again";
import type { AskedRead } from "@/hooks/useAskedRead";
import type { PlacedTimeline } from "@/hooks/usePlacedTimeline";

/** What the cards of such a page wait on. */
export interface CardWaits {
  /** The read of the history that a page opened on its newest rows makes when a
   *  card's Figures ask for it; null where the page holds those events. */
  history: Pick<AskedRead<unknown>, "read" | "ask" | "retry"> | null;
  /** The events whose running totals the page can state. */
  counted: ReadonlySet<string>;
  /** Those it opened on, whose rate notes it has. */
  noted: ReadonlySet<string>;
  /** Reads the rows before an event the page holds, by its number; "group"
   *  where that event is in one, which the reader opens, and "tooLong" where
   *  the backend no longer reads the history by place. */
  readBefore: (number: number) => (() => ReturnType<PlacedTimeline["readBefore"]>) | "group" | "tooLong";
}

const useCardShown = (id: string) => useEventPaneState((s) => s.card?.endsWith(`:${id}`) === true && paneShowsBody(s));

/** A card whose event before it the page does not hold: opened, it reads that
 *  one, and says so where it cannot. */
export function BeforeUnread({ id, read }: { id: string; read: ReturnType<CardWaits["readBefore"]> }) {
  const shown = useCardShown(id);
  const [at, setAt] = useState<{ failed: boolean; wait?: ReadWait }>({ failed: false });
  const [tries, setTries] = useState(0);
  const press = useRef<(() => void) | null>(null);
  const never = typeof read === "string" ? read : null;
  // `read` is a new function every render; the event is what it is made for.
  useEffect(() => {
    if (!shown || typeof read === "string") return;
    const one = read();
    press.current = one.press;
    let live = true;
    const hear = () => live && setAt({ failed: false, wait: one.wait() });
    hear();
    const leaveWords = one.hear(hear);
    void one.done.then((ok) => live && setAt({ failed: !ok, wait: one.wait() }));
    return () => {
      live = false;
      leaveWords();
      one.leave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, never, id, tries]);
  const wait = at.wait && notYet(at.wait) ? at.wait : undefined;
  return (
    <p
      className="text-sm text-rb-500"
      data-before-unread={never ?? (wait ? waitHook(wait) : at.failed ? "failed" : "reading")}
    >
      {never === "group" ? (
        "The event before this one is in a group and is not loaded, so what changed since it is left out."
      ) : never ? (
        "The event before this one cannot be loaded here, so what changed since it is left out."
      ) : wait ? (
        <WaitLine wait={wait} ask={() => (at.failed ? setTries((n) => n + 1) : press.current?.())}>
          The event before this one is not read yet, so what changed since it is left out.
        </WaitLine>
      ) : at.failed ? (
        <TryAgain ask={() => setTries((n) => n + 1)}>
          The event before this one was not read, so what changed since it is left out.
        </TryAgain>
      ) : (
        <span role="status">Reading the event before this one…</span>
      )}
    </p>
  );
}

/** A card that needs events the page has not read: opened, it asks for the
 *  history, and its Figures wait where they need it. */
export function AfterHistory({
  id,
  history: asked,
  counted,
  noted,
  children,
}: {
  id: string;
  children: ReactNode;
} & Pick<CardWaits, "history" | "counted" | "noted">) {
  const waits = !counted.has(id);
  const history = waits || !noted.has(id) ? asked : null;
  const page = useFlowFocus();
  const shown = useCardShown(id);
  const { read = "done", ask } = history ?? {};
  useEffect(() => {
    if (shown) ask?.();
  }, [shown, ask]);
  const store = page?.store;
  const waiting = useMemo<FlowFocusValue | null>(
    () =>
      waits && read !== "done" && store
        ? { store, model: null, events: [], read: read === "failed" ? "failed" : "reading" }
        : null,
    [waits, read, store],
  );
  return <FlowFocusContext.Provider value={waiting ?? page}>{children}</FlowFocusContext.Provider>;
}
