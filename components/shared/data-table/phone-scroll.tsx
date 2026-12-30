"use client";

// A phone's table that scrolls sideways in its frame (D3; `.dt-phone-scroll` in
// app/globals.css), its header row with it. This says which way there is more:
// `data-moved` draws the pinned column's edge, `data-more` the fade at the
// right. From sm it draws its children alone.
//
// It also answers a finger on a row that opens a page (`data-pressed`, the
// row's hover fill): once the finger has rested, or at the tap where that is
// sooner, and until the page opens. A finger that moves scrolls, and the row
// it began on is not drawn pressed.

import { useEffect, useRef, type ReactNode } from "react";

/** How long a finger rests before its row answers: a scroll moves sooner. */
const REST_MS = 80;
/** How far it moves before it is a scroll. */
const MOVED_PX = 8;

/** The row a press would open: none where it is on a control of its own. */
const rowOf = (target: EventTarget | null) =>
  (target as Element | null)?.closest?.("[data-row-cover], [data-row-link]")?.closest("tr") ?? null;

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

    let pressed: Element | null = null;
    let from: { x: number; y: number } | null = null;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const draw = (row: Element | null) => {
      if (row !== pressed) pressed?.removeAttribute("data-pressed");
      pressed = row;
      row?.setAttribute("data-pressed", "");
      box.toggleAttribute("data-pressing", row != null);
    };
    const drop = () => {
      clearTimeout(rest);
      from = null;
      draw(null);
    };
    const down = (e: PointerEvent) => {
      drop();
      const row = e.pointerType !== "mouse" && e.isPrimary ? rowOf(e.target) : null;
      if (!row) return;
      from = { x: e.clientX, y: e.clientY };
      rest = setTimeout(() => draw(row), REST_MS);
    };
    const move = (e: PointerEvent) => {
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > MOVED_PX) drop();
    };
    // A lift no click follows (a long press) opens nothing.
    const up = () => {
      clearTimeout(rest);
      rest = setTimeout(drop, 350);
    };
    // The tap's click, which follows its lift: the page is on its way.
    const click = (e: MouseEvent) => {
      const row = from && !e.metaKey && !e.ctrlKey ? rowOf(e.target) : null;
      clearTimeout(rest);
      from = null;
      draw(row);
    };
    frame.addEventListener("pointerdown", down);
    frame.addEventListener("pointermove", move);
    frame.addEventListener("pointerup", up);
    frame.addEventListener("pointercancel", drop);
    frame.addEventListener("click", click);
    window.addEventListener("pageshow", drop);
    return () => {
      seen.disconnect();
      frame.removeEventListener("scroll", place);
      frame.removeEventListener("pointerdown", down);
      frame.removeEventListener("pointermove", move);
      frame.removeEventListener("pointerup", up);
      frame.removeEventListener("pointercancel", drop);
      frame.removeEventListener("click", click);
      window.removeEventListener("pageshow", drop);
      drop();
    };
  }, []);
  return (
    <div ref={root} className="dt-phone-scroll" data-more="">
      {children}
    </div>
  );
}
