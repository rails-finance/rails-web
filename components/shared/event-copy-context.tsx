"use client";

// What an event's card needs from its page to copy the event (Copy for LLM,
// ui-jobs 1244): the family's words for one event, which the position's copy
// uses too, and the position's name. The card adds what it draws
// (components/shared/event-card.tsx; lib/shared/event-copy.ts `eventCopy`).

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { TellEvent } from "@/lib/shared/export-page";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

export interface EventTelling {
  tell: TellEvent;
  /** "MakerDAO · ETH-C vault 31324". */
  position: () => string;
}

const TellingContext = createContext<EventTelling | null>(null);
const EventContext = createContext<{ event: BaseActivityEvent; n: number } | null>(null);

export const EventTellingProvider = TellingContext.Provider;

/** The event a row's card stands for, and its number: 0 where it has none. */
export function CopiedEvent({ event, n, children }: { event: BaseActivityEvent; n: number; children: ReactNode }) {
  const value = useMemo(() => ({ event, n }), [event, n]);
  return <EventContext.Provider value={value}>{children}</EventContext.Provider>;
}

/** Null where the page tells no event, or the card stands for none. */
export function useCopiedEvent(): (EventTelling & { event: BaseActivityEvent; n: number }) | null {
  const telling = useContext(TellingContext);
  const of = useContext(EventContext);
  return telling && of ? { ...telling, ...of } : null;
}
