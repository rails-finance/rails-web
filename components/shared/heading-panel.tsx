"use client";

// The panel under the position heading (Miles, 27 Dec 2026): from 768px its
// share button and its address open one full-width part under the last row
// (`OpeningPart`, strip-part.tsx), one at a time, and going from one to the other
// changes what the part holds and its height. The button, Escape, a press
// outside and Tab past its rows close it. Below 768px, and outside the heading, each menu opens its own
// sheet or dropdown.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { OpeningPart, PageVeil } from "@/components/shared/strip-part";
import { INK } from "@/lib/shared/ui-grammar";

/** Below this width the heading's menus open as sheets. */
export const HEADING_SHEET_QUERY = "(max-width: 767.98px)";

/** A button that opens the panel: a press on it goes to it alone. */
export const HEADING_OPENER = { "data-heading-opener": "" } as const;

export const MENU_ROWS =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

interface HeadingPanels {
  /** Where the open menu draws what it holds. */
  node: HTMLElement | null;
  open: string | null;
  /** Opens `id`, or closes it where it is open. `opener` takes focus back. */
  toggle: (id: string, opener: HTMLElement | null, byKey: boolean) => void;
  close: () => void;
}

const Panels = createContext<HeadingPanels | null>(null);

export function HeadingPanelsProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const byKey = useRef(false);
  const close = useCallback(() => setOpen(null), []);
  const toggle = useCallback((id: string, from: HTMLElement | null, key: boolean) => {
    opener.current = from;
    byKey.current = key;
    setOpen((was) => (was === id ? null : id));
  }, []);

  // The bar over the panel turns solid with it (app/globals.css).
  useLayoutEffect(() => {
    const stack = node?.closest("[data-heading-stack]");
    if (!stack || !open) return;
    stack.setAttribute("data-heading-open", "");
    return () => stack.removeAttribute("data-heading-open");
  }, [open, node]);

  useEffect(() => {
    if (!open || !node) return;
    const narrow = window.matchMedia(HEADING_SHEET_QUERY);
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!node.contains(t) && !t?.closest?.("[data-heading-opener]")) close();
    };
    // Tab past the last row: focus is on the page under the veil.
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Element | null;
      if (!node.contains(t) && !t?.closest?.("[data-heading-opener]")) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const at = document.activeElement;
      close();
      if (!at || at === document.body || node.contains(at)) opener.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey);
    narrow.addEventListener("change", close);
    // Focus goes into the panel: to its first row from a key's press, to the panel
    // from a pointer's, which marks no row.
    const t = window.setTimeout(() =>
      node.querySelector<HTMLElement>(byKey.current ? MENU_ROWS : '[role="menu"]')?.focus({ preventScroll: true }),
    );
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey);
      narrow.removeEventListener("change", close);
    };
  }, [open, node, close]);

  const value = useMemo(() => ({ node, open, toggle, close }), [node, open, toggle, close]);
  return (
    <Panels.Provider value={value}>
      {children}
      {/* Under the last row: a row of the stack with no height. */}
      <div data-stack-row="" data-heading-part="" data-anatomy="H13.7">
        <div>
          <OpeningPart open={open}>
            <div ref={setNode} />
          </OpeningPart>
        </div>
      </div>
      <PageVeil on={open != null} under="heading" />
    </Panels.Provider>
  );
}

/** The heading's panel, for a menu in it; null anywhere else. */
export const useHeadingPanels = (): HeadingPanels | null => useContext(Panels);

/** The `history.state` key of an open panel's entry. */
const PANEL_ENTRY = "headingPanel";
const ownsTop = () => (window.history.state as Record<string, unknown> | null)?.[PANEL_ENTRY] === true;

/** While `open`, the panel holds a history entry at the page's address, so a
 *  phone's Back closes it. `leaving` is set by a row whose page takes that
 *  entry's place. */
export function useBackCloses(open: boolean, close: () => void, leaving: React.RefObject<boolean>) {
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    if (!open) return;
    window.history.scrollRestoration = "manual";
    if (!ownsTop()) window.history.pushState({ ...(window.history.state ?? {}), [PANEL_ENTRY]: true }, "");
    const onPop = () => {
      if (!ownsTop()) shut.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      const auto = () => void (window.history.scrollRestoration = "auto");
      if (!leaving.current && ownsTop()) {
        window.addEventListener("popstate", auto, { once: true });
        window.history.back();
      } else auto();
      leaving.current = false;
    };
  }, [open, leaving]);
}

/** The panel's keys: Up, Down, Home and End through its rows, Left and Right
 *  across its columns. */
function movePanelFocus(e: React.KeyboardEvent<HTMLElement>) {
  const root = e.currentTarget;
  const at = document.activeElement as HTMLElement;
  const rowsOf = (el: Element) => [...el.querySelectorAll<HTMLElement>(MENU_ROWS)];
  const across = e.key === "ArrowLeft" || e.key === "ArrowRight";
  if (!across && !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const rows = rowsOf(root);
  if (rows.length === 0) return;
  e.preventDefault();
  const i = rows.indexOf(at);
  if (!across) {
    const to =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? rows.length - 1
          : e.key === "ArrowDown"
            ? (i + 1) % rows.length
            : (Math.max(i, 0) - 1 + rows.length) % rows.length;
    return rows[to].focus();
  }
  // The column beside: the nearest one that way, else the far one; in it, the row
  // level with this.
  const placed = rows.map((row) => ({ row, at: row.getBoundingClientRect() }));
  const own = at.getBoundingClientRect();
  const from = i < 0 ? -Infinity : own.left;
  const right = i < 0 || e.key === "ArrowRight";
  const lefts = [...new Set(placed.map((p) => Math.round(p.at.left)))].sort((a, b) => (right ? a - b : b - a));
  const next = lefts.find((l) => (right ? l > from + 8 : l < from - 8)) ?? lefts[0];
  const column = placed.filter((p) => Math.round(p.at.left) === next);
  const off = (p: (typeof placed)[number]) => (i < 0 ? 0 : Math.abs(p.at.top - own.top));
  column.reduce((a, b) => (off(b) < off(a) ? b : a)).row.focus();
}

/** The panel's columns: short, with a small heading each. */
export const PANEL_GRID = "grid grid-cols-3 gap-x-10 gap-y-5 pb-6 pt-4 text-foreground focus:outline-none";
const PANEL_HEADING = `pb-1 text-xs font-semibold leading-4 ${INK.heading}`;
/** A row's hover ground reaches past the heading's edge; its icon stands on it. */
const PANEL_ROWS = "-mx-4 [&_[role^=menuitem]]:w-[calc(100%-0.5rem)]";

/** A menu drawn in the heading's panel. */
export function HeadingPanelMenu({
  label,
  columns = "",
  children,
  ...hooks
}: {
  label: string;
  /** The grid's columns where they are not three. */
  columns?: string;
  children: ReactNode;
} & { [hook: `data-${string}`]: string }) {
  const node = useHeadingPanels()?.node;
  if (!node) return null;
  return createPortal(
    <div
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={movePanelFocus}
      className={`${PANEL_GRID} ${columns}`}
      {...hooks}
    >
      {children}
    </div>,
    node,
  );
}

/** One of the panel's columns: its heading and its rows. The heading is left
 *  out (`alone`) where the panel has no other group. */
export function PanelGroup({
  title,
  alone = false,
  className = "",
  children,
}: {
  title: string;
  alone?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={title} className={`min-w-0 ${className}`} data-panel-group={title}>
      {!alone && (
        <h3 aria-hidden="true" className={PANEL_HEADING}>
          {title}
        </h3>
      )}
      <div className={PANEL_ROWS}>{children}</div>
    </div>
  );
}
