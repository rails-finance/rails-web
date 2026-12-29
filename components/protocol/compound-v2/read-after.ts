"use client";

// The Chart tab's read after a Compound V2 event. A page that holds its history
// replays it, with no request (components/shared/replay-read-after.ts). One
// that opened on its days asks for the account at the event, the read its
// figures make (hooks/useCompoundV2Stretches.ts), and starts it for a pressed
// event alone: not for the event a link landed on, nor while the list's scroll
// chooses the event. The totals are its figures'.

import { useEffect, useMemo, useRef, useState } from "react";
import { UNASKED, type ReadAfter } from "@/components/shared/chart-after";
import { useEventPaneState } from "@/components/shared/event-pane";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import { replayAfter, replayAfterOnce, type ReplayStates } from "@/components/shared/replay-read-after";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import type { CompoundV2Stretches } from "@/hooks/useCompoundV2Stretches";
import { decodeEventId } from "@/lib/shared/page-metadata";

const landedOn = (): string | null => {
  const at = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("at");
  return at ? decodeEventId(at) : null;
};

export function useCompoundV2ReadAfter(
  states: ReplayStates | null,
  focus: FlowFocusValue,
  stretches: CompoundV2Stretches | null,
): ReadAfter {
  // The timeline drops `at` once it has landed, so it is read on the first render.
  const [landing] = useState(landedOn);
  const landed = useRef(landing);
  return useMemo(
    () => ({
      held: (event) => !stretches || typeof stretches.at(event.id) === "object",
      useRead: (event) => {
        const debtMissing = useUnseenDebt() != null;
        const synced = useEventPaneState((s) => s.synced);
        const read = stretches?.read;
        useEffect(() => {
          if (!event || !read || synced || event.id === landed.current) return;
          landed.current = null;
          read(event);
        }, [event, read, synced]);
        const got = event && stretches ? stretches.at(event.id) : null;
        // As the effect above asks: not for a scroll's event, or the landing's.
        const unasked =
          event != null && stretches?.asked(event.id) === false && (synced || event.id === landed.current);
        return useMemo(() => {
          if (!event) return null;
          if (!got) return replayAfterOnce(event, states, focus, debtMissing);
          if (got === "failed") return { status: "none", why: "the position after this event was not read" };
          if (typeof got === "string" || !got.ledger.states) return unasked ? UNASKED : null;
          return replayAfter(event.id, got.ledger.states, got.focus, debtMissing);
          // The replay can land, or grow, with the event already chosen.
        }, [event, got, unasked, debtMissing, states, focus]);
      },
    }),
    [states, focus, stretches],
  );
}
