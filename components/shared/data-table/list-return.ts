"use client";

// The way back to a list whose rows open pages (ui-jobs 1354): its table comes
// back scrolled sideways to where it was, and on a touch screen the row just
// opened is filled for a moment (`data-returned`, `table.dt` in
// app/globals.css). The page's own scroll is the browser's to restore.
//
// What is kept is in the list's history entry, so back and forward find it and
// a list opened anew starts empty. Next's router passes a write through where
// the state has its own keys and no address is given: it draws nothing again.

import { useLayoutEffect, useRef, type RefObject } from "react";

const KEY = "railsList";
interface Kept {
  /** Each table's sideways place, by its name. */
  left?: Record<string, number>;
  /** The address of the row a finger opened, until it has been shown. */
  row?: string;
}

/** Safari gives no word of a scroll's end. */
const STOPPED_MS = 150;
/** The fill, held and then faded (`dt-returned` in app/globals.css): Safari
 *  can still show its picture of the last page as this one is drawn. */
const FILL_MS = 1000;
/** How long a list's rows can take to come and still be the way back. */
const WAIT_MS = 5000;

const kept = (): Kept => (window.history.state as Record<string, Kept> | null)?.[KEY] ?? {};
const keep = (next: Kept) => {
  // Safari throws past 100 writes in 30 seconds. A press opens its page all the same.
  try {
    window.history.replaceState({ ...window.history.state, [KEY]: next }, "");
  } catch {}
};

const labelOf = (table: HTMLTableElement) => table.getAttribute("aria-label") ?? table.caption?.textContent ?? "";
/** Its label, and its order on the page after others of the same label or none. */
const nameOf = (table: HTMLTableElement) => {
  const label = labelOf(table);
  const alike = [...document.querySelectorAll<HTMLTableElement>("table.dt")].filter((t) => labelOf(t) === label);
  const n = alike.indexOf(table);
  return n > 0 ? `${label} ${n + 1}` : label;
};
const linkOf = (target: EventTarget | null) =>
  (target as Element | null)?.closest?.<HTMLAnchorElement>("[data-row-cover], [data-row-link]") ?? null;

const forget = () => keep({ left: kept().left });

/** With less motion asked for, the row's own hover fade is held off until the
 *  fill has gone, which `data-returned="off"` gives it a frame to do. */
function fill(row: HTMLElement) {
  row.setAttribute("data-returned", "");
  setTimeout(() => {
    row.setAttribute("data-returned", "off");
    requestAnimationFrame(() => requestAnimationFrame(() => row.removeAttribute("data-returned")));
  }, FILL_MS);
}

export function useListReturn(root: RefObject<HTMLDivElement | null>): void {
  const reach = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const frame = root.current;
    const table = frame?.querySelector("table");
    if (!frame || !table) return;
    let left: number | null = null;
    let row: string | null = null;
    let until = 0;
    let drawn = 0;
    let stopped: ReturnType<typeof setTimeout> | undefined;

    const seek = () => {
      left = kept().left?.[nameOf(table)] ?? null;
      row = kept().row ?? null;
      until = performance.now() + WAIT_MS;
      clearTimeout(stopped);
      go();
    };
    /** The rows can come after the table: again at each of its draws. */
    const go = () => {
      if (left == null && row == null) return;
      if (performance.now() > until) return end();
      if (left != null) {
        frame.scrollLeft = left;
        // Short of its place with its rows drawn, the table is narrower now and
        // stands at its end (a turned phone): it stays as it is from there.
        if (Math.abs(frame.scrollLeft - left) <= 1 || table.querySelector("[data-row-link]")) left = null;
      }
      const link =
        row == null
          ? undefined
          : [...table.querySelectorAll("[data-row-link]")].find((a) => a.getAttribute("href") === row);
      const tr = link?.closest("tr");
      if (!tr) return;
      row = null;
      const show = () => {
        cancelAnimationFrame(drawn);
        // The browser has put the page back at its place by the second frame.
        drawn = requestAnimationFrame(() => {
          drawn = requestAnimationFrame(() => {
            if (kept().row == null || !tr.isConnected) return;
            forget();
            const { top, bottom } = tr.getBoundingClientRect();
            if (bottom > 0 && top < window.innerHeight) fill(tr);
          });
        });
      };
      if (document.visibilityState === "visible") show();
      else document.addEventListener("visibilitychange", show, { once: true });
    };
    /** The reader has the list: it stays as they have it. */
    const end = () => {
      left = null;
      row = null;
      if (kept().row != null) forget();
    };

    const place = () => ({ ...kept().left, [nameOf(table)]: Math.round(frame.scrollLeft) });
    const scrolled = () => {
      clearTimeout(stopped);
      if (left != null || !table.querySelector("[data-row-link]")) return;
      stopped = setTimeout(() => {
        if (kept().left?.[nameOf(table)] !== Math.round(frame.scrollLeft)) keep({ ...kept(), left: place() });
      }, STOPPED_MS);
    };
    let touched = false;
    const down = (e: PointerEvent) => {
      end();
      touched = e.pointerType !== "mouse";
    };
    // Before the link's own answer, which leaves the entry.
    const click = (e: MouseEvent) => {
      const link = linkOf(e.target);
      if (!link || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      clearTimeout(stopped);
      // A key's press is a click with no pointer before it.
      const href = touched && e.detail > 0 ? link.getAttribute("href") : null;
      keep({ left: place(), ...(href != null && { row: href }) });
    };
    const shown = (e: PageTransitionEvent) => e.persisted && seek();

    reach.current = go;
    seek();
    frame.addEventListener("scroll", scrolled, { passive: true });
    frame.addEventListener("wheel", end, { passive: true });
    window.addEventListener("pointerdown", down, true);
    frame.addEventListener("click", click, true);
    window.addEventListener("pageshow", shown);
    window.addEventListener("popstate", seek);
    return () => {
      reach.current = null;
      clearTimeout(stopped);
      cancelAnimationFrame(drawn);
      frame.removeEventListener("scroll", scrolled);
      frame.removeEventListener("wheel", end);
      window.removeEventListener("pointerdown", down, true);
      frame.removeEventListener("click", click, true);
      window.removeEventListener("pageshow", shown);
      window.removeEventListener("popstate", seek);
    };
  }, [root]);
  useLayoutEffect(() => reach.current?.());
}
