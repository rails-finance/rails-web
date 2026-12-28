"use client";

// The foot of the pane's Figures card: the selected event's explanation in
// full, under the figures, so a long one moves none of them. The event's word
// stands over the cards, in the pane's `title` slot (event-pane.tsx).

import type { ReactNode } from "react";
import { InSentence } from "@/components/shared/in-sentence";

export function EventExplanation({
  aside,
  children,
}: {
  /** At the text's right end: the event's "?". */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="mt-5 flex items-start gap-3 border-t border-edge-raised pt-5"
      data-event-explanation=""
      data-anatomy="T3"
      data-prov-exempt=""
    >
      <div className="min-w-0 flex-1 text-sm text-ink-body" data-explanation-body="">
        <InSentence>{children}</InSentence>
      </div>
      {aside && <div className="-mt-1.5 flex min-h-8 shrink-0 items-center">{aside}</div>}
    </div>
  );
}
