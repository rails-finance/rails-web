"use client";

// A phone's table that scrolls sideways in its frame (D3; `.dt-phone-scroll` in
// app/globals.css), its header row with it. This says which way there is more:
// `data-moved` draws the pinned column's edge, `data-more` the fade at the
// right. From sm it draws its children alone.

import { useEffect, useRef, type ReactNode } from "react";

export function PhoneScroll({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = root.current;
    const frame = box?.querySelector<HTMLElement>("[data-dt-frame]");
    const table = frame?.querySelector("table");
    if (!box || !frame || !table) return;
    const place = () => {
      const left = frame.scrollLeft;
      box.toggleAttribute("data-moved", left > 1);
      box.toggleAttribute("data-more", left + frame.clientWidth < frame.scrollWidth - 1);
    };
    const seen = new ResizeObserver(place);
    seen.observe(table);
    seen.observe(frame);
    frame.addEventListener("scroll", place, { passive: true });
    return () => {
      seen.disconnect();
      frame.removeEventListener("scroll", place);
    };
  }, []);
  return (
    <div ref={root} className="dt-phone-scroll" data-more="">
      {children}
    </div>
  );
}
