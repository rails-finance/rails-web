"use client";

// Whether an event's card may read the chain. In the pane that is while its
// row is the one shown, so a card the reader has left asks for nothing more;
// a card that opens in place stays active once opened.

import { useCallback, useState } from "react";
import { paneShowsBody, useEventPane, useEventPaneState } from "@/components/shared/event-pane";

/** `cardKey` is the card's `${family}:${event.id}`; `onOpen` goes in its slots. */
export function useCardActive(cardKey: string): { active: boolean; onOpen: () => void } {
  const pane = useEventPane();
  const shown = useEventPaneState((s) => s.card === cardKey && paneShowsBody(s));
  const [opened, setOpened] = useState(false);
  const onOpen = useCallback(() => {
    if (pane?.get().card !== cardKey) setOpened(true);
  }, [pane, cardKey]);
  return { active: opened || (pane != null && shown), onOpen };
}
