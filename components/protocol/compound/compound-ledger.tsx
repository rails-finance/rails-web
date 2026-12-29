"use client";

// The position's replay (lib/compound/flows.ts) as a Compound V3 event's card
// reads it, and whether it holds the event.

import { createContext, useContext } from "react";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { replayedIndex, type CompoundFlowReplay } from "@/lib/compound/flows";

/** The position's replay, for the cards' sheets; null where the page has
 *  none (the cells then stand). */
export const CompoundFlowReplayContext = createContext<CompoundFlowReplay | null>(null);

/** Whether the page's replay gives this event its sheet: "ready" where the
 *  Lifetime flows model has landed and the replay holds the event; "pending"
 *  while the model is on its way; "absent" once the read has ended without it,
 *  or where it does not hold the event; null on a page with no such panel. */
export function useCompoundLedgerState(eventId: string): "pending" | "ready" | "absent" | null {
  const focus = useFlowFocus();
  const pending = useFlowModelPending();
  const rp = useContext(CompoundFlowReplayContext);
  if (!focus) return null;
  if (pending) return "pending";
  return focus.model && rp && replayedIndex(rp.replayed, eventId) >= 0 ? "ready" : "absent";
}
