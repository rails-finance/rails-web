"use client";

// Marks the page while the focus is in the header or in a pane's card
// (`html[data-focus-in]`), where app/globals.css sets how far from the window's
// edges a focused part must stand.
//
// Chrome scrolls to a part before it says the part has the focus, so that
// scroll is by the mark before. When the mark changes, the page goes back to
// where it stood and is scrolled again only if the part is out of view. It is
// left alone where nothing scrolled and no Tab or arrow key moved the focus: a
// press, or a focus given with `preventScroll`. While the page is scrolling
// already, it waits for the end of that.
//
// In Chrome, code that scrolls the page at once and then moves the focus into
// one of these places in the same task has its scroll taken back too: focus
// first with `preventScroll`, then scroll.

import { useEffect } from "react";
import { markPage } from "@/lib/shared/page-marks";

/** How long after its last scroll the page counts as still. */
const STILL_MS = 100;

/** Whether the browser scrolls to a part before it says the part has the focus.
 *  In Safari a page found away from its last scroll event is one that a scroll
 *  has just begun to move. */
const scrollsFirst = () => /Chrom(e|ium)\//.test(navigator.userAgent);

const HEADER = "[data-site-header], [data-profile-frame], [data-stack-row]";

const placeOf = (el: Element) => (el.closest(HEADER) ? "header" : el.closest("[data-swipe-card]") ? "card" : null);

/** The browser's rule: a part out of view goes to the middle, one partly in
 *  view to the nearer edge. */
function bringIntoView(el: Element) {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const top = parseFloat(css.scrollPaddingTop) || 0;
  const bottom = root.clientHeight - (parseFloat(css.scrollPaddingBottom) || 0);
  const r = el.getBoundingClientRect();
  if (r.top >= top && r.bottom <= bottom) return;
  const out = r.bottom <= top || r.top >= bottom;
  const toTop = r.top - top;
  const toBottom = r.bottom - bottom;
  const by = out ? (toTop + toBottom) / 2 : Math.abs(toTop) < Math.abs(toBottom) ? toTop : toBottom;
  window.scrollBy({ top: by, behavior: "instant" });
}

export function PageFocus() {
  useEffect(() => {
    let place: string | null = null;
    let el: Element | null = null;
    let release: (() => void) | undefined;
    const first = scrollsFirst();
    let stood = window.scrollY;
    let scrolledAt = -Infinity;
    let byKey = false;
    let frame = 0;
    let wait = 0;
    // A part taken out of the page while it has the focus says nothing in Safari.
    const gone = new MutationObserver(() => {
      if (!el?.isConnected) mark(null, null);
    });
    const mark = (to: string | null, target: Element | null) => {
      el = target;
      if (to === place) return;
      place = to;
      release?.();
      release = to ? markPage("focusIn", to) : undefined;
      gone.disconnect();
      if (to) gone.observe(document.body, { childList: true, subtree: true });
    };
    const onIn = (e: FocusEvent) => {
      const target = e.target as Element;
      const to = placeOf(target);
      const was = place;
      mark(to, target);
      if (to === was) return;
      const moved = first && window.scrollY !== stood;
      if (!moved && !byKey) return;
      cancelAnimationFrame(frame);
      window.clearTimeout(wait);
      const settle = () => {
        if (document.activeElement !== target) return;
        const left = scrolledAt + STILL_MS - performance.now();
        if (left > 0) wait = window.setTimeout(settle, left);
        else bringIntoView(target);
      };
      if (performance.now() - scrolledAt < STILL_MS) return settle();
      if (moved) window.scrollTo({ top: stood, behavior: "instant" });
      // By the next frame Safari, which says so first, has scrolled by the mark.
      frame = requestAnimationFrame(() => bringIntoView(target));
    };
    const onOut = (e: FocusEvent) => {
      // It keeps the focus while the window is left. Where the focus goes on to
      // another part, that part's event sets the mark.
      if (!e.relatedTarget && document.activeElement !== e.target) mark(null, null);
    };
    const onScroll = () => {
      stood = window.scrollY;
      scrolledAt = performance.now();
    };
    // Only while the key's work runs, which is when it moves the focus.
    const onKey = (e: KeyboardEvent) => {
      byKey = e.key === "Tab" || e.key.startsWith("Arrow");
      if (byKey) window.setTimeout(() => (byKey = false));
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(wait);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("keydown", onKey, true);
      mark(null, null);
      gone.disconnect();
    };
  }, []);
  return null;
}
