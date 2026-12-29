"use client";

// A phone's table that scrolls sideways under a heading row that docks (D3;
// `.dt-phone-scroll` in app/globals.css). The frame clips what scrolls in it,
// so a header row inside it cannot stay with the page: this bar stands before
// the frame, takes the columns' widths and moves with them. Its words show once
// they have those widths (`data-placed`), before the browser paints a table
// drawn after the page has loaded. A screen reader has the table's header row.
// From sm it draws its children alone.

import { RevealTip } from "@/components/shared/reveal-tip";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function PhoneScroll({
  columns,
  children,
}: {
  /** The columns after the pinned one, which has no label. */
  columns: { id: string; label: string; tip?: string; right?: boolean; flush?: true }[];
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = root.current;
    const frame = box?.querySelector<HTMLElement>("[data-dt-frame]");
    const table = frame?.querySelector("table");
    if (!box || !frame || !table) return;
    const place = () => {
      const left = frame.scrollLeft;
      box.toggleAttribute("data-moved", left > 1);
      box.toggleAttribute("data-more", left + frame.clientWidth < frame.scrollWidth - 1);
      if (moving.current) moving.current.style.transform = `translateX(${-left}px)`;
    };
    const measure = () => {
      // The columns a phone draws: a hidden or empty one has no width.
      const cells = [...(table.querySelector("tbody > tr")?.children ?? [])];
      const widths = cells.map((c) => c.getBoundingClientRect().width).filter((w) => w > 1);
      box.querySelectorAll<HTMLElement>("[data-dt-phone-label]").forEach((el, i) => {
        if (widths[i]) el.style.width = `${widths[i]}px`;
      });
      place();
      box.toggleAttribute("data-placed", true);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(table);
    seen.observe(frame);
    frame.addEventListener("scroll", place, { passive: true });
    return () => {
      seen.disconnect();
      frame.removeEventListener("scroll", place);
    };
    // Every render: a new page of rows can move the columns inside one width.
  });
  const LABEL = "flex shrink-0 items-center px-2 last:pr-4 text-xs font-semibold whitespace-nowrap text-rb-500";
  return (
    <div ref={root} className="dt-phone-scroll" data-more="">
      <div className="dt-phone-head sm:hidden" aria-hidden data-dt-phone-head="">
        <div className="dt-phone-pin w-11 shrink-0" data-dt-phone-label="" />
        <div ref={moving} className="dt-phone-words flex">
          {columns.map(({ id, label, tip, right, flush }) => (
            <div
              key={id}
              className={`${LABEL} ${flush ? "pl-0!" : ""} ${right ? "justify-end" : ""}`}
              data-dt-phone-label=""
            >
              {tip ? (
                <RevealTip tip={tip} wrap side="below" align={right ? "end" : "start"}>
                  <span className="tip-underline">{label}</span>
                </RevealTip>
              ) : (
                label
              )}
            </div>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
