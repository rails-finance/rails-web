"use client";

// The part of the docked strip that opens under its filter row: the filters'
// card, or the dates on the strip's ground (`ground`). The strip grows over the
// rows by the part's height, which `PaneStrip` (event-pane.tsx) keeps out of
// `--pane-strip-h`, and the part scrolls inside the window (app/globals.css).

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useEventPane } from "@/components/shared/event-pane";

const EASE = { duration: 240, easing: "cubic-bezier(0.28, 0.11, 0.32, 1)" };

export function StripPart({ open, ground, children }: { open: string | null; ground: boolean; children: ReactNode }) {
  const pane = useEventPane();
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(0);
  useLayoutEffect(() => {
    pane?.set({ stripOpen: ground });
    const el = ref.current;
    if (!el) return;
    const from = was.current;
    const to = el.offsetHeight;
    if (from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const run = el.animate([{ height: `${from}px` }, { height: `${to}px` }], EASE);
    return () => run.cancel();
  }, [pane, open, ground]);
  useLayoutEffect(() => () => pane?.set({ stripOpen: false }), [pane]);
  // The height drawn last, which the next change sets out from.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => (was.current = el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Inside the page's gutter, so a focus ring at the edge is not cut.
  return (
    <div ref={ref} className="-mx-4 overflow-hidden px-4" data-strip-part="">
      <div className="-mx-4 px-4" data-strip-part-scroll="">
        {children}
      </div>
    </div>
  );
}
