"use client";

// The wallet panel (rails-ops TO-DO-ui-jobs 431, 503): a full-height panel
// that glides in from the left over the page, with the search pinned at its
// top and the explorer chooser (H4) under it. The saved wallets are the
// suggestions' first rows (H15.2) once the reader types, or on ArrowDown in
// the empty field; their page is in the profile control's menu (H20, ui-jobs
// 504). The Rails glyph at the page's top left (H15.1,
// components/nav/brand-toggle.tsx), ⌘K, and `/` on a page with no search of
// its own open it with the field focused; `openWalletPanel(from, "chooser")` opens it with the
// focus on the chooser's list instead: the current page's explorer, else the
// first (`chooserFocus`).
//
// It starts at the viewport's left edge, 400px wide from md and the full
// width below. Its top row draws the glyph with its chevron pointing back,
// in the glyph's place where that is near the edge, which closes it, and a
// Home link at the right: the glyph was the link home until it opened the
// panel (ui-jobs 1140). The theme is in the profile control's menu. At its
// foot the copyright, Privacy Policy and Terms of Service, since the position
// pages with a pane draw no footer.
// A scrim dims the page behind it (no blur, Miles 5 Nov 2026) and closes it on
// a press; the page's animations hold still under it
// (`html[data-wallet-panel-open]`, globals.css). Escape closes it;
// focus moves in on open, stays inside while open and returns to the trigger.
//
// Open state is a small store, so every trigger reads and sets the same panel,
// which is mounted once (app/layout.tsx).

import { CHROME_HOVER } from "@/components/nav/chrome-hover";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ExplorerChooser, PANEL_HEADING } from "@/components/nav/explorer-chooser";
import { House } from "lucide-react";
import { FrontDoorSearch, OPEN_SEARCH_EVENT, TOGGLE_SEARCH_EVENT } from "@/components/shared/front-door-search";
import { BrandClose } from "@/components/nav/brand-toggle";
import { ListLink } from "@/components/shared/list-link";

/** The chooser's focus target (ui-jobs 1040, one list): the current page's
 *  explorer row, else the first row. */
function chooserFocus(panel: HTMLElement): HTMLElement | null {
  return (
    panel.querySelector<HTMLElement>("[data-switcher-explorer][aria-current]") ??
    panel.querySelector<HTMLElement>("[data-switcher-explorer]")
  );
}

let open = false;
/** Where the focus lands as the panel opens: the field, or the chooser. */
let openAt: "search" | "chooser" = "search";
let trigger: HTMLElement | null = null;
/** The glyph's place as the panel opens, so the panel's close lands on it:
 *  the header bar's 16px padding until it is measured. Where the glyph stands
 *  farther in than the panel's top row reaches (the centred column of a wide
 *  window), the mark lines up with the panel's words, 20px in. */
const LAUNCHER = { top: 16, left: 15, reach: 64 };
let launcherTop = LAUNCHER.top;
let launcherLeft = LAUNCHER.left;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Open the panel; focus returns to `from` (the pressed control) on close. */
export function openWalletPanel(from?: HTMLElement | null, at: "search" | "chooser" = "search") {
  trigger = from ?? (document.activeElement as HTMLElement | null);
  openAt = at;
  const box = trigger?.closest<HTMLElement>("[data-search-launcher]")?.getBoundingClientRect();
  const near = box && box.top >= 0 && box.left <= LAUNCHER.reach;
  launcherTop = near ? Math.round(box.top) : LAUNCHER.top;
  launcherLeft = near ? Math.round(box.left) : LAUNCHER.left;
  open = true;
  notify();
}

export function closeWalletPanel() {
  if (!open) return;
  open = false;
  notify();
  const back = trigger;
  trigger = null;
  // After the panel turns inert, so the focus lands.
  requestAnimationFrame(() => back?.focus());
}

export function toggleWalletPanel(from?: HTMLElement | null, at: "search" | "chooser" = "search") {
  if (open) closeWalletPanel();
  else openWalletPanel(from, at);
}

/** Whether the panel is open: the triggers read it for their active state. */
export function useWalletPanelOpen(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => open,
    () => false,
  );
}

/** The slide and the scrim's fade: a soft ease in, a quicker ease out. */
const OUT_MS = 130;
const EASE_IN = "200ms cubic-bezier(0.22, 1, 0.36, 1)";
/** The slide in (ui-jobs 514): a damped spring (damping ratio 0.72) sampled
 *  into `linear()`, overshooting by 3.8% at 165ms and settling by 300ms
 *  (Miles asked for it quicker, 6 Nov 2026). Browsers without `linear()` take
 *  EASE_IN. */
const SPRING_IN =
  "300ms linear(0, 0.0199, 0.0718, 0.1453, 0.2321, 0.3253, 0.4198, 0.5116, 0.598, 0.6771, 0.7478, 0.8096, 0.8625, 0.9068, 0.9431, 0.972, 0.9945, 1.0113, 1.0233, 1.0313, 1.036, 1.0381, 1.0383, 1.0369, 1.0345, 1.0314, 1.0279, 1.0243, 1.0207, 1.0173, 1.0141, 1.0112, 1.0086, 1.0064, 1.0045, 1.0029, 1.0017, 1.0007, 0.9999, 0.9993, 1)";
/** How far the panel reaches left of the viewport's edge, out of sight at
 *  rest, so the overshoot never opens a gap there. */
const BLEED = 24;
const EASE_OUT = `${OUT_MS}ms cubic-bezier(0.4, 0, 1, 1)`;

/** What Tab reaches: anything with `tabindex="-1"` is left out, so the trap's
 *  ends are the ones Tab lands on. */
const FOCUSABLE =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

export function WalletPanel() {
  const isOpen = useWalletPanelOpen();
  const panelRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [still, setStill] = useState(false);
  const [slideIn, setSlideIn] = useState(EASE_IN);
  useEffect(() => {
    setMounted(true);
    if (CSS.supports("transition-timing-function", "linear(0, 1)")) setSlideIn(SPRING_IN);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const set = () => setStill(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  // `/` with no search on the page opens the panel.
  useEffect(() => {
    const onOpen = () => openWalletPanel();
    const onToggle = () => toggleWalletPanel();
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    window.addEventListener(TOGGLE_SEARCH_EVENT, onToggle);
    return () => {
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
      window.removeEventListener(TOGGLE_SEARCH_EVENT, onToggle);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.setAttribute("data-wallet-panel-open", "");
    const focusField = requestAnimationFrame(() =>
      (
        panelRef.current &&
        (openAt === "chooser" ? chooserFocus(panelRef.current) : panelRef.current.querySelector<HTMLElement>("input"))
      )?.focus(),
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeWalletPanel();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0,
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(focusField);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      document.documentElement.removeAttribute("data-wallet-panel-open");
    };
  }, [isOpen]);

  const close = useCallback(() => closeWalletPanel(), []);

  if (!mounted) return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[var(--z-modal)] overflow-hidden ${isOpen ? "" : "pointer-events-none"}`}
      data-wallet-panel-root=""
    >
      {/* The scrim: the page behind the panel darkened (H16.1); a press
          closes it. */}
      <div
        aria-hidden="true"
        onClick={close}
        data-anatomy="H16.1"
        className="absolute inset-0 bg-[var(--backdrop-bg)]"
        style={{
          opacity: isOpen ? 1 : 0,
          transition: still ? "none" : `opacity ${isOpen ? EASE_IN : EASE_OUT}`,
        }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search and explorers"
        aria-hidden={!isOpen}
        inert={!isOpen}
        data-search-launcher-panel=""
        data-anatomy="H16"
        className="absolute inset-y-0 flex flex-col border-rb-200 md:border-r bg-raised shadow-xl dark:border-rb-800"
        style={{
          left: -BLEED,
          paddingLeft: BLEED,
          width: `min(calc(100% + ${BLEED}px), ${400 + BLEED}px)`,
          transform: isOpen ? "translateX(0)" : "translateX(-100%)",
          // Hidden only once the slide out has run.
          transition: still
            ? "none"
            : isOpen
              ? `transform ${slideIn}, visibility 0s`
              : `transform ${EASE_OUT}, visibility 0s linear ${OUT_MS}ms`,
          visibility: isOpen ? "visible" : "hidden",
        }}
      >
        {/* The top row: the glyph with its chevron pointing back, in the
            glyph's place (measured as the panel opens), so the press that
            opened the panel closes it in the same spot; Home at the right. */}
        <div
          className="flex shrink-0 items-center justify-between pr-4"
          style={{ paddingTop: launcherTop, paddingLeft: launcherLeft }}
        >
          <BrandClose />
          <ListLink
            href="/"
            onClick={close}
            className={`flex h-[38px] items-center gap-2 rounded-lg px-2.5 text-sm text-rb-600 transition-colors hover:text-foreground focus-ring dark:text-rb-300 ${CHROME_HOVER}`}
            data-wallet-panel-home=""
          >
            <House className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            Home
          </ListLink>
        </div>
        {/* Pinned at the top: the search under its heading, the field with no
            placeholder (ui-jobs 514). */}
        <div className="relative z-10 shrink-0 px-5 pb-4 pt-4">
          <h2 className={PANEL_HEADING}>Search wallet, protocol, vault or asset</h2>
          <div className="-ml-2 mt-5">
            <FrontDoorSearch size="lg" surface="raised" onDone={close} suggest placeholder="" />
          </div>
        </div>

        {/* The explorer chooser (H4) under the search; the suggestions list
            (H15.2) opens over it while the reader types. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
          <ExplorerChooser key={isOpen ? "open" : "shut"} onNavigate={close} />
        </div>

        {/* At the foot, small and quiet, the legal row on every page: the
            position pages with a pane draw no footer (ui-jobs 1140). */}
        <div
          className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-rb-200 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs text-rb-500 dark:border-rb-700"
          data-anatomy="H16.3"
          data-wallet-panel-legal=""
        >
          <span>© {new Date().getUTCFullYear()} Rails</span>
          <ListLink
            href="/privacy"
            onClick={close}
            className="rounded-sm transition-colors hover:text-foreground focus-ring"
          >
            Privacy Policy
          </ListLink>
          <ListLink
            href="/terms"
            onClick={close}
            className="rounded-sm transition-colors hover:text-foreground focus-ring"
          >
            Terms of Service
          </ListLink>
        </div>
      </div>
    </div>,
    document.body,
  );
}
