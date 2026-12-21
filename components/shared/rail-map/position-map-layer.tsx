"use client";

// The position map strip's layer (ui-jobs 987): the family's full one map
// opened over the position page, with `?map` in the URL
// (lib/shared/rail-map/layer.ts). A press on the strip pushes `?map` onto
// the history, so Back closes the layer; a refresh or a shared link with
// `?map` opens it. Escape and the map's Close close it too. While it is
// open the page behind is inert and Tab cycles inside the layer; focus
// moves to its Close on open and returns to the strip on any close. A
// timeline link in a sheet that names this same position page closes the
// layer and applies its filter in place.

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { railScrollLock } from "@/lib/shared/rail-map/scroll-lock";
import { RAIL_LAYER_ON, railLayerInPlace, railLayerSearch } from "@/lib/shared/rail-map/layer";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The event the waiting room's Close sends the layer: the room is
 *  next/dynamic's `loading`, which takes no props. */
const CLOSE_EVENT = "rail-map-layer-close";

/** The history entry the strip's press pushed: Close steps back over it. */
const PUSHED = "railMapLayer";

/** Whether the layer is open (`?map`), and its open and close. Focus
 *  returns to `strip` whenever it closes, Back included. While the layer is
 *  off (`RAIL_LAYER_ON`) it never opens. */
export function useRailMapLayer(strip: RefObject<HTMLElement | null>, fallback?: RefObject<HTMLElement | null>) {
  const params = useSearchParams();
  const open = RAIL_LAYER_ON && (params?.has("map") ?? false);
  const was = useRef(open);
  // On close, focus goes back to the strip, or to `fallback` where the strip
  // is put away (inert) and takes no focus: a `?map` link opened on a page
  // whose strip the reader collapsed.
  useEffect(() => {
    if (was.current && !open) {
      const s = strip.current;
      const to = s && !s.closest("[inert]") ? s : (fallback?.current ?? s);
      to?.focus({ preventScroll: true });
    }
    was.current = open;
  }, [open, strip, fallback]);

  const show = useCallback(() => {
    if (!RAIL_LAYER_ON) return;
    const { pathname, search, hash } = window.location;
    window.history.pushState({ [PUSHED]: true }, "", `${pathname}${railLayerSearch(search, true)}${hash}`);
  }, []);

  const hide = useCallback(() => {
    const { pathname, search, hash } = window.location;
    if ((window.history.state as Record<string, unknown> | null)?.[PUSHED]) window.history.back();
    else window.history.replaceState(null, "", `${pathname}${railLayerSearch(search, false)}${hash}`);
  }, []);

  return { open, show, hide };
}

/** The layer's frame: a modal over the page, in a portal on the body. The
 *  family's map draws inside it at full screen. */
export function RailMapLayer({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);

  // The page behind stands still and takes no focus or presses.
  useEffect(() => {
    if (!host || !box.current) return;
    const unlock = railScrollLock(document.body);
    const mine = box.current.parentElement;
    const held = [...document.body.children]
      .filter((el): el is HTMLElement => el instanceof HTMLElement && el !== mine && !el.contains(box.current))
      .map((el) => ({ el, inert: el.inert }));
    for (const { el } of held) el.inert = true;
    return () => {
      for (const { el, inert } of held) el.inert = inert;
      unlock();
    };
  }, [host]);

  // Focus on its Close: the waiting room's, then the map's once it draws
  // (the room's Close goes with the room, which leaves focus nowhere).
  useEffect(() => {
    const b = box.current;
    if (!host || !b) return;
    const settle = () => {
      const at = document.activeElement;
      if (at && at !== b && at !== document.body && b.contains(at)) return;
      (b.querySelector<HTMLElement>("[data-one-close]") ?? b).focus({ preventScroll: true });
    };
    settle();
    const watch = new MutationObserver(settle);
    watch.observe(b, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [host]);

  useEffect(() => {
    window.addEventListener(CLOSE_EVENT, onClose);
    return () => window.removeEventListener(CLOSE_EVENT, onClose);
  }, [onClose]);

  // Escape closes the map's sheet or Key first (its own listener), then the
  // layer: this listener runs in the capture phase, before the map's, and
  // stands aside while a sheet or the Key is up.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const b = box.current;
      if (!b) return;
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        if (b.querySelector('[data-one-sheet], [data-one-key][aria-pressed="true"]')) return;
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const els = [...b.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
      const at = document.activeElement;
      const inside = b.contains(at);
      if (e.shiftKey && (at === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // A timeline link to this position page: the filter applied in place,
  // over the layer's history entry. Any other link navigates, as does a
  // map's link to another position (`data-one-link`, ui-jobs 1027), though
  // it shares the page's path (Aave's markets differ by `?market=`).
  const onClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.("a[href]");
    if (!a || !box.current?.contains(a) || a.getAttribute("target") === "_blank" || a.hasAttribute("data-one-link"))
      return;
    const to = railLayerInPlace(a.getAttribute("href") ?? "", window.location);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    router.replace(to);
  };

  if (!host) return null;
  return createPortal(
    <div>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="outline-none"
        onClickCapture={onClickCapture}
        data-position-map-layer=""
      >
        {children}
      </div>
    </div>,
    host,
  );
}

/** The layer's room while the map's code or answer loads: the screen
 *  covered, its Close live (the layer's close where none is given). */
export function RailMapLayerWaiting({ onClose, failed }: { onClose?: () => void; failed?: boolean }) {
  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-background">
      <button
        type="button"
        onClick={onClose ?? (() => window.dispatchEvent(new Event(CLOSE_EVENT)))}
        className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] cursor-pointer rounded-full px-3 py-1 text-sm font-semibold text-foreground hover:bg-[var(--rail-idle)]"
        aria-label="Close"
        data-one-close=""
      >
        Close
      </button>
      <p className="text-sm text-rb-500" role="status">
        {failed ? "The map did not load." : "Loading the map…"}
      </p>
    </div>
  );
}
