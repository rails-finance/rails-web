"use client";

// The pane beside the timeline, filling the window (ui-jobs 1233, a trial).
// The same pane, tabs, heading and steps, fixed over the page
// (globals.css, `[data-pane-full]`), from `FULL_QUERY` up: below it the pane
// has a screen of its own already (event-view.tsx).
//
// RULES.
// - The button, Escape and the browser's Back close it. It has a history entry
//   of its own, so Back stays on the page.
// - The page under it keeps its height and its place; a step moves the list
//   there, so the chosen event is in view on the way out.
// - The focus stays inside, and goes back to the button.

import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useEventPaneState, type EventPane } from "@/components/shared/event-pane";
import { otherLayerOpen } from "@/components/shared/use-escape-close";

const PROV_EXEMPT = "the pane's full-screen shell and its button: they state no value";

const FULL_QUERY = "(min-width: 1024px)";
/** The `history.state` key of its entry. */
const ENTRY = "paneFull";
const ownsTop = () => (window.history.state as Record<string, unknown> | null)?.[ENTRY] === true;
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/** The row keeps its height while the column is out of it. */
const hold = (row: HTMLElement | null | undefined) => {
  if (row) row.style.minHeight = `${row.offsetHeight}px`;
};

/** What the pane's column wears while it fills the window. `split` holds the
 *  list and the column, and keeps its height while the column is out of it.
 *  A pane with no button (`on` false) leaves the history alone. */
export function usePaneFull(
  pane: EventPane | null,
  column: RefObject<HTMLDivElement | null>,
  split: RefObject<HTMLDivElement | null>,
  on: boolean,
) {
  const full = useEventPaneState((s) => s.full);

  const pushed = useRef(false);
  useEffect(() => {
    if (full) {
      if (!ownsTop()) {
        window.history.scrollRestoration = "manual";
        window.history.pushState({ ...(window.history.state ?? {}), [ENTRY]: true }, "", window.location.href);
      }
      pushed.current = true;
    } else if (pushed.current) {
      pushed.current = false;
      if (ownsTop()) window.history.back();
    }
  }, [full]);
  useEffect(() => {
    if (!pane || !on) return;
    const wide = window.matchMedia(FULL_QUERY);
    const onPop = () => {
      const top = ownsTop();
      if (top && !wide.matches) return;
      pushed.current = top;
      if (!top) window.history.scrollRestoration = "auto";
      if (top === pane.get().full) return;
      if (top) hold(split.current);
      pane.set({ full: top });
    };
    const onWidth = () => {
      if (!wide.matches) pane.set({ full: false });
    };
    // A reload keeps the entry.
    if (ownsTop() && wide.matches) pane.set({ full: true });
    window.addEventListener("popstate", onPop);
    wide.addEventListener("change", onWidth);
    return () => {
      window.removeEventListener("popstate", onPop);
      wide.removeEventListener("change", onWidth);
      window.history.scrollRestoration = "auto";
    };
  }, [pane, split, on]);

  useLayoutEffect(() => {
    const row = split.current;
    if (!full || !row) return;
    return () => void (row.style.minHeight = "");
  }, [full, split]);

  useEffect(() => {
    const el = column.current;
    if (!full || !el || !pane) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // The rest of the page takes no focus and no press.
    const held: Element[] = [];
    for (let at: Element = el; at.parentElement && at !== document.body; at = at.parentElement)
      for (const by of at.parentElement.children)
        if (by !== at && !by.hasAttribute("inert") && !/^(SCRIPT|STYLE|LINK)$/.test(by.tagName)) {
          by.setAttribute("inert", "");
          held.push(by);
        }
    const button = () => el.querySelector<HTMLElement>("[data-pane-full-button]");
    if (!el.contains(document.activeElement)) button()?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // An open menu or dialog takes the key.
      if (e.defaultPrevented || otherLayerOpen(el)) return;
      if (e.key === "Escape") {
        // An open "?" closes first (reveal-tip.tsx hears the same key).
        if (el.querySelector("[data-reveal-tip-bubble]")) return;
        e.preventDefault();
        return pane.set({ full: false });
      }
      if (e.key !== "Tab") return;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (f) => f.getClientRects().length > 0 && !f.closest("[inert]"),
      );
      const at = document.activeElement;
      const out = !el.contains(at);
      const to =
        e.shiftKey && (out || at === all[0]) ? all.at(-1) : !e.shiftKey && (out || at === all.at(-1)) ? all[0] : null;
      if (!to) return;
      e.preventDefault();
      to.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = was;
      for (const by of held) by.removeAttribute("inert");
      button()?.focus({ preventScroll: true });
    };
  }, [full, pane, column]);

  return full
    ? ({ role: "dialog", "aria-modal": true, "aria-label": "Event details", "data-pane-full": "" } as const)
    : {};
}

/** Beside the steps, in the pane's first row. */
export function PaneFullButton({ pane }: { pane: EventPane }) {
  const full = useEventPaneState((s) => s.full);
  const Icon = full ? Minimize2 : Maximize2;
  const label = full ? "Close full screen" : "Full screen";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        // The pane, its column, their row.
        if (!full) hold(e.currentTarget.closest("[data-event-pane]")?.parentElement?.parentElement);
        pane.set({ full: !full });
      }}
      className="focus-ring relative inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--page-button)] text-foreground transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:bg-rb-300 max-lg:hidden pointer-coarse:size-8 dark:hover:bg-rb-500/50 [&>svg]:opacity-70 hover:[&>svg]:opacity-100"
      data-pane-full-button=""
      data-anatomy="Z3.7"
    >
      <Icon size={14} strokeWidth={2.5} aria-hidden />
    </button>
  );
}
