"use client";

// The selected event over the whole screen, on the widths with no room for the
// pane beside the timeline (event-pane.tsx). It closes by its X, Escape, the
// browser's Back, or a swipe down from the top of its scroll; a swipe sideways
// goes to the event either side. A swipe that starts at the screen's edge, on
// the tabs or on a part that scrolls sideways is left to them.

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { positionPathOf } from "@/lib/shared/event-page-href";
import { otherLayerOpen } from "@/components/shared/use-escape-close";
import { swipeAxis, swipeCloses, swipeSteps } from "@/lib/shared/event-view-swipe";

const PROV_EXEMPT =
  "the full-screen event's shell: it states no value, and the parts drawn into it carry their receipts";

/** The `history.state` key of the view's own entry. */
const ENTRY = "eventView";
const ownsTop = () => (window.history.state as Record<string, unknown> | null)?.[ENTRY] === true;

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
/** This close to the screen's side a swipe is the browser's. */
const EDGE_PX = 24;
/** How far the figures move as one event gives way to the next. */
const SLIDE_PX = 48;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
/** How long an event's figures may take to grow back to the scroll it holds. */
const HOLD_MS = 1500;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether a part between the touch and the view takes a sideways drag. */
function takesSideways(from: Element, view: Element): boolean {
  if (from.closest('[role="tablist"], input, select, textarea')) return true;
  for (let el: Element | null = from; el && el !== view; el = el.parentElement) {
    const { overflowX, touchAction } = getComputedStyle(el);
    if (touchAction === "none") return true;
    if (el.scrollWidth > el.clientWidth + 1 && (overflowX === "auto" || overflowX === "scroll")) return true;
  }
  return false;
}

export function EventView({
  open,
  onOpen,
  onClose,
  onStep,
  can,
  event,
  label,
  title,
  steps,
  children,
  data,
}: {
  open: boolean;
  /** Forward in the browser opens it again. */
  onOpen: () => void;
  onClose: () => void;
  /** To the next older (-1) or newer (1) event. */
  onStep: (dir: -1 | 1) => void;
  /** Whether a step goes anywhere, each way. */
  can: { back: boolean; on: boolean };
  /** The event shown: the scroll holds while it changes. */
  event: string | null;
  label: string;
  title: ReactNode;
  steps: ReactNode;
  /** What stands still while events pass, then the part that changes. */
  children: { fixed: ReactNode; figures: ReactNode };
  data: Record<string, string>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const figures = useRef<HTMLDivElement>(null);
  const live = useRef({ open, onOpen, onClose, onStep, can });
  useLayoutEffect(() => {
    live.current = { open, onOpen, onClose, onStep, can };
  });

  // An entry of its own, so Back closes the view. The page's place is the
  // view's to set on the way out, so the browser restores none.
  const pushed = useRef(false);
  useEffect(() => {
    if (open) {
      if (!ownsTop()) {
        window.history.scrollRestoration = "manual";
        // Opened by an event's address, the view has that address and the
        // position's stands under it, so Back stays on the page.
        const { pathname, search, hash, href } = window.location;
        const under = positionPathOf(pathname);
        if (under !== pathname) window.history.replaceState(window.history.state, "", `${under}${search}${hash}`);
        window.history.pushState({ ...(window.history.state ?? {}), [ENTRY]: true }, "", href);
      }
      // A reload keeps the view's entry.
      pushed.current = true;
    } else if (!open && pushed.current) {
      pushed.current = false;
      if (ownsTop()) window.history.back();
    }
  }, [open]);
  useEffect(() => {
    const onPop = () => {
      const top = ownsTop();
      pushed.current = top;
      if (!top) window.history.scrollRestoration = "auto";
      if (top !== live.current.open) (top ? live.current.onOpen : live.current.onClose)();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      // Taken off the page while open (the window grew past the split): its
      // entry goes with it. After a link away the top entry is the next page's.
      const auto = () => void (window.history.scrollRestoration = "auto");
      if (!pushed.current || !ownsTop()) return auto();
      pushed.current = false;
      window.addEventListener("popstate", auto, { once: true });
      window.history.back();
    };
  }, []);

  // The page under it holds still, and the focus comes in and goes back.
  useEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (scroll.current) scroll.current.scrollTop = 0;
    box.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = was;
      const to = from?.isConnected && from !== document.body ? from : null;
      (to ?? document.querySelector<HTMLElement>("[data-event-view-open]"))?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const el = box.current;
      // An open dialog or menu over the view takes the key.
      if (!el || e.defaultPrevented || otherLayerOpen(el)) return;
      if (e.key === "Escape") return live.current.onClose();
      if (e.key !== "Tab") return;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (f) => f.getClientRects().length > 0 && !f.closest("[inert]"),
      );
      if (!all.length) return;
      const at = document.activeElement;
      const out = !el.contains(at) || at === el;
      const to =
        e.shiftKey && (out || at === all[0]) ? all.at(-1) : !e.shiftKey && (out || at === all.at(-1)) ? all[0] : null;
      if (!to) return;
      e.preventDefault();
      to.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // A phone's browser draws its bar over the page's foot, and the view, fixed to
  // the page, can run on under it: the steps stand above what is covered.
  useEffect(() => {
    const el = box.current;
    const seen = window.visualViewport;
    if (!open || !el || !seen) return;
    const fit = () => {
      // Pinched in, less of the page is seen and nothing covers it.
      if (Math.abs(seen.scale - 1) > 0.01) return;
      const under = Math.round(el.offsetHeight - seen.offsetTop - seen.height);
      el.style.setProperty("--view-under", `${Math.max(0, under)}px`);
    };
    fit();
    seen.addEventListener("resize", fit);
    seen.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      seen.removeEventListener("resize", fit);
      seen.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, [open]);

  // The next event's figures may be read first, and are short until then: the
  // scroll the reader left comes back as they grow.
  const held = useRef(0);
  useEffect(() => {
    const el = scroll.current;
    const body = figures.current;
    if (!open || !el || !body) return;
    const want = held.current;
    if (!want) return;
    const back = () => {
      if (el.scrollTop < want) el.scrollTop = want;
    };
    back();
    const ro = new ResizeObserver(back);
    ro.observe(body);
    const stop = () => ro.disconnect();
    const t = window.setTimeout(stop, HOLD_MS);
    el.addEventListener("touchstart", stop, { passive: true });
    return () => {
      stop();
      window.clearTimeout(t);
      el.removeEventListener("touchstart", stop);
    };
  }, [open, event]);

  useEffect(() => {
    const el = box.current;
    const list = scroll.current;
    const body = figures.current;
    if (!open || !el || !list || !body) return;
    let from: { x: number; y: number; t: number; top: boolean; side: boolean; page: boolean } | null = null;
    let axis: "x" | "y" | null = null;
    let running: Animation | null = null;
    const put = (target: HTMLElement, transform: string) => {
      target.style.transform = transform;
      target.style.transition = transform ? "none" : "";
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length > 1) return cancel();
      const t = e.touches[0];
      const on = e.target as Element;
      axis = null;
      from = {
        x: t.clientX,
        y: t.clientY,
        t: e.timeStamp,
        top: list.scrollTop <= 0,
        side: t.clientX > EDGE_PX && t.clientX < window.innerWidth - EDGE_PX && !takesSideways(on, el),
        // The view has nothing to scroll here, so the page behind it would.
        page: !list.contains(on) || list.scrollHeight <= list.clientHeight + 1,
      };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const dx = e.touches[0].clientX - from.x;
      const dy = e.touches[0].clientY - from.y;
      axis ??= swipeAxis(dx, dy);
      if (axis === "y") {
        const down = from.top && dy > 0;
        if ((down || from.page) && e.cancelable) e.preventDefault();
        if (from.top) put(el, down && !still() ? `translateY(${dy}px)` : "");
      } else if (axis === "x" && from.side) {
        if (e.cancelable) e.preventDefault();
        const goes = dx > 0 ? live.current.can.back : live.current.can.on;
        if (!still()) put(body, `translateX(${goes ? dx * 0.6 : dx * 0.15}px)`);
      }
    };
    const cancel = () => {
      from = null;
      put(el, "");
      put(body, "");
    };
    const end = (e: TouchEvent) => {
      if (!from) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - from.x;
      const dy = t.clientY - from.y;
      const ms = Math.max(1, e.timeStamp - from.t);
      const { top, side } = from;
      const was = body.style.transform;
      cancel();
      if (axis === "y" && top && swipeCloses(dy, ms)) return live.current.onClose();
      if (axis !== "x" || !side) return;
      const dir = swipeSteps(dx, ms, window.innerWidth);
      const goes = dir && (dir === -1 ? live.current.can.back : live.current.can.on);
      if (goes) {
        held.current = list.scrollTop;
        live.current.onStep(dir);
      }
      if (still()) return;
      running?.cancel();
      running = body.animate(
        goes
          ? [
              { transform: `translateX(${dir * SLIDE_PX}px)`, opacity: 0 },
              { transform: "none", opacity: 1 },
            ]
          : [{ transform: was || "none" }, { transform: "none" }],
        { duration: 220, easing: EASE },
      );
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", cancel);
    return () => {
      cancel();
      running?.cancel();
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", cancel);
    };
  }, [open]);

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      inert={!open}
      data-event-view={open ? "open" : "shut"}
      {...data}
    >
      <div data-event-view-head="" data-anatomy="Z3.6.1">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="focus-ring relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-rb-200 text-foreground after:absolute after:-inset-1 after:content-[''] dark:bg-black"
          data-event-view-close=""
        >
          <X size={20} aria-hidden />
        </button>
        <div className="min-w-0 text-center">{title}</div>
      </div>
      <div ref={scroll} data-event-view-scroll="">
        <div data-event-view-card="">
          {children.fixed}
          <div ref={figures} data-event-view-figures="">
            {children.figures}
          </div>
        </div>
      </div>
      {/* A press on a step holds the scroll as a swipe does. */}
      <div
        data-event-view-steps=""
        data-anatomy="Z3.6.2"
        onClickCapture={() => (held.current = scroll.current?.scrollTop ?? 0)}
      >
        {steps}
      </div>
    </div>
  );
}
