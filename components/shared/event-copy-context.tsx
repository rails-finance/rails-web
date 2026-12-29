"use client";

// What an event's card needs from its page to copy the event (Copy for LLM,
// ui-jobs 1244): the family's words for one event, which the position's copy
// uses too, and the position's name. The card adds what it draws
// (components/shared/event-card.tsx; lib/shared/event-copy.ts `eventCopy`).

import { createContext, useContext, useEffect, useId, useMemo, type ReactNode } from "react";
import type { ReadWords } from "@/lib/shared/card-reads";
import type { CardRead } from "@/lib/shared/event-copy";
import type { TellEvent } from "@/lib/shared/export-page";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

export interface EventTelling {
  /** Left out where the cards' own words are read (`explanationWords`). */
  tell?: TellEvent;
  /** "MakerDAO · ETH-C vault 31324". */
  position: () => string;
}

/** The page's telling, for a card its rows draw outside `renderCard`. */
const TellingContext = createContext<EventTelling | null>(null);
export const CopyTelling = TellingContext.Provider;

const EventContext = createContext<
  (EventTelling & { event: BaseActivityEvent; n: number; last?: number; legs?: readonly BaseActivityEvent[] }) | null
>(null);

type RenderCard = (event: BaseActivityEvent, meta: { eventNumber: number; isLast: boolean }) => ReactNode;

/** The reads a card's hooks report, by the hook. */
const ReadsContext = createContext<Map<string, CardRead> | null>(null);

function CopiedEvent({
  event,
  n,
  last,
  legs,
  telling,
  children,
}: {
  event: BaseActivityEvent;
  n: number;
  last?: number;
  legs?: readonly BaseActivityEvent[];
  telling: EventTelling;
  children: ReactNode;
}) {
  const reads = useMemo(() => new Map<string, CardRead>(), []);
  return (
    <EventContext.Provider value={{ ...telling, event, n, last, legs }}>
      <ReadsContext.Provider value={reads}>{children}</ReadsContext.Provider>
    </EventContext.Provider>
  );
}

/** A page's cards, each with a Copy for LLM of the event its row stands for,
 *  numbered as the row is (0 where it has none). */
export const copiedCards =
  (telling: EventTelling, renderCard: RenderCard): RenderCard =>
  (event, meta) => (
    <CopiedEvent event={event} n={meta.eventNumber} telling={telling}>
      {renderCard(event, meta)}
    </CopiedEvent>
  );

/** One card for several events of a transaction (an `asOneEvent` run), with a
 *  Copy for LLM of them all, under the page's `CopyTelling`. */
export function CopiedRun({
  run,
  eventNumbers,
  children,
}: {
  run: readonly BaseActivityEvent[];
  eventNumbers: readonly number[];
  children: ReactNode;
}) {
  const telling = useContext(TellingContext);
  if (!telling) return children;
  const numbered = eventNumbers.every((n) => n > 0);
  return (
    <CopiedEvent
      event={run[0]}
      n={numbered ? Math.min(...eventNumbers) : 0}
      last={numbered ? Math.max(...eventNumbers) : undefined}
      legs={run}
      telling={telling}
    >
      {children}
    </CopiedEvent>
  );
}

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

/** Null where the page gives its events no copy. */
export const useCopiedEvent = () => useContext(EventContext);
