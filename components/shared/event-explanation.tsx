"use client";

// The foot of the pane's Figures card: the selected event's explanation in
// full, under the figures, so a long one moves none of them. The event's word
// stands over the cards, in the pane's `title` slot (event-pane.tsx).

import { useRef, type ReactNode } from "react";
import { CopyProse } from "@/components/shared/copy-prose";
import { useEventPaneState } from "@/components/shared/event-pane";
import { InSentence } from "@/components/shared/in-sentence";
import { proseText } from "@/lib/shared/drawn-words";

export function EventExplanation({
  aside,
  when,
  children,
}: {
  /** The event's date and time in words. A copy of the text opens on the word
   *  over the cards, then this. */
  when?: string | null;
  /** At the text's right end: the event's "?". */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const prose = useRef<HTMLDivElement>(null);
  const title = useEventPaneState((s) => s.slots.title);
  return (
    <div
      className="mt-5 flex items-start gap-3 border-t border-edge-raised pt-5"
      data-event-explanation=""
      data-anatomy="T3"
      data-prov-exempt=""
    >
      <div className="min-w-0 flex-1">
        <div ref={prose} className="text-sm text-ink-body" data-explanation-body="">
          <InSentence>{children}</InSentence>
        </div>
        <CopyProse prose={prose} head={() => [title && proseText(title), when]} />
      </div>
      {aside && <div className="-mt-1.5 flex min-h-8 shrink-0 items-center">{aside}</div>}
    </div>
  );
}
