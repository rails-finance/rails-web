"use client";

// Marks on the page's root for the styles that depend on something elsewhere in
// the page: `html[data-<name>]` in app/globals.css. A `:has()` on html or body
// says the same, and costs a phone a restyle check at every change to the page
// (ui-jobs 1249; scripts/check-page-has.mjs refuses one).
//
// Each holder has its own entry, so with two up at once the later one's value
// shows, and the mark goes when the last leaves.

import { useLayoutEffect } from "react";

type PageMark = "panePage" | "dockAt" | "pageWaits" | "veilOn" | "menuOpen" | "focusIn";

const held = new Map<PageMark, { value: string }[]>();

/** Sets the mark and returns what releases it. */
export function markPage(name: PageMark, value = ""): () => void {
  const root = document.documentElement;
  const holds = held.get(name) ?? [];
  held.set(name, holds);
  const show = () => {
    const last = holds.at(-1);
    if (!last) delete root.dataset[name];
    else if (root.dataset[name] !== last.value) root.dataset[name] = last.value;
  };
  const mine = { value };
  holds.push(mine);
  show();
  return () => {
    const at = holds.indexOf(mine);
    if (at < 0) return;
    holds.splice(at, 1);
    show();
  };
}

/** Holds the mark while the component is up and `value` is not null. */
export function usePageMark(name: PageMark, value: string | null) {
  useLayoutEffect(() => (value == null ? undefined : markPage(name, value)), [name, value]);
}
