"use client";

// The head of the pane's Figures card: the selected event's explanation, over
// the figures. The event's word stands over the cards, in the pane's `title`
// slot (event-pane.tsx). The explanation is held to a few lines, so the
// figures stand still from event to event, and opens in full on "More".

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export function EventLead({
  aside,
  children,
}: {
  /** At the text's right end: the event's "?". */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || open) return;
    const read = () => setLong(el.scrollHeight > el.clientHeight + 2);
    const ro = new ResizeObserver(read);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [open]);
  return (
    <div data-event-lead="" data-anatomy="T3" data-prov-exempt="">
      <div className="flex items-start gap-3">
        {/* A link the clamp hides opens it as the Tab key reaches it. */}
        <div
          ref={body}
          onFocus={(e) => {
            const el = body.current;
            if (el && !open && e.target.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom)
              setOpen(true);
          }}
          className="min-w-0 flex-1 text-sm"
          data-explanation-body=""
          data-lead-body={open ? "open" : long ? "cut" : "whole"}
        >
          <div>{children}</div>
        </div>
        <div className="-mt-1.5 flex min-h-8 shrink-0 items-center gap-3 empty:hidden">
          {(long || open) && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="min-h-8 shrink-0 cursor-pointer rounded-sm text-xs font-medium text-rb-500 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] pointer-coarse:min-h-11"
            >
              {open ? "Less" : "More"}
              <span className="sr-only"> of the explanation</span>
            </button>
          )}
          {aside}
        </div>
      </div>
    </div>
  );
}
