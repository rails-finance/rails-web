"use client";

// The part that opens under a bar at the page's top, over what follows: the
// filters or the dates under the docked strip's row (`StripPart`), and the
// share panel under the position heading (tools-menu.tsx). It grows from the
// bar's foot on a solid ground from edge to edge of the window, and scrolls
// inside the window (app/globals.css). The strip grows by the part's height,
// which `PaneStrip` (event-pane.tsx) keeps out of `--pane-strip-h`.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useEventPane } from "@/components/shared/event-pane";
import { usePageMark } from "@/lib/shared/page-marks";

const EASE = { duration: 240, easing: "cubic-bezier(0.28, 0.11, 0.32, 1)" };

/** `open` names what the part shows; null while it is shut. */
export function OpeningPart({ open, children }: { open: string | null; children: ReactNode }) {
  const ground = useRef<HTMLDivElement>(null);
  const part = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const key = useRef(open);
  key.current = open;
  // What it shows can be drawn before or after `open` turns, so its motion
  // answers to the height, read before each frame is painted.
  useLayoutEffect(() => {
    const g = ground.current;
    const p = part.current;
    const n = inner.current;
    if (!g || !p || !n) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let last = 0;
    let wide = 0;
    let run: Animation | null = null;
    const settle = () => {
      run = null;
      g.toggleAttribute("data-part-open", last > 0);
    };
    const ro = new ResizeObserver(() => {
      const to = n.offsetHeight;
      // Held with the window as it is resized.
      const resized = wide !== 0 && wide !== p.offsetWidth;
      wide = p.offsetWidth;
      const from = run ? p.offsetHeight : last;
      if (to === last) return;
      last = to;
      run?.cancel();
      run = null;
      if (to > 0) g.setAttribute("data-part-open", "");
      if ((resized && key.current != null && from > 0) || still.matches) return settle();
      run = p.animate([{ height: `${from}px` }, { height: `${to}px` }], EASE);
      run.onfinish = settle;
    });
    ro.observe(n);
    return () => {
      ro.disconnect();
      run?.cancel();
    };
  }, []);
  // Inside the page's gutter, so a focus ring at the edge is not cut.
  return (
    <div ref={ground} data-part-ground="">
      <div ref={part} className="-mx-4 overflow-hidden px-4" data-strip-part="">
        <div ref={inner} className="-mx-4 px-4" data-strip-part-scroll="">
          {children}
        </div>
      </div>
    </div>
  );
}

export function StripPart({ open, children }: { open: string | null; children: ReactNode }) {
  const pane = useEventPane();
  useLayoutEffect(() => pane?.set({ stripOpen: open != null }), [pane, open]);
  useLayoutEffect(() => () => pane?.set({ stripOpen: false }), [pane]);
  return (
    <>
      <OpeningPart open={open}>{children}</OpeningPart>
      <PageVeil on={open != null} under="strip" />
    </>
  );
}

/** The page under an open part, a little out of focus: a press on it closes the
 *  part and goes no further (Miles, 27 Dec 2026). It scrolls the page still.
 *  `under` is the bar that stays clear over it. */
export function PageVeil({ on, under }: { on: boolean; under: "heading" | "strip" }) {
  const [drawn, setDrawn] = useState(false);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    if (on) {
      setDrawn(true);
      const f = requestAnimationFrame(() => requestAnimationFrame(() => setLit(true)));
      return () => cancelAnimationFrame(f);
    }
    setLit(false);
    const t = window.setTimeout(() => setDrawn(false), EASE.duration);
    return () => window.clearTimeout(t);
  }, [on]);
  usePageMark("veilOn", drawn && on ? "" : null);
  return drawn
    ? createPortal(
        <div
          aria-hidden="true"
          data-page-veil={under}
          data-lit={lit ? "" : undefined}
          data-shut={on ? undefined : ""}
        />,
        document.body,
      )
    : null;
}
