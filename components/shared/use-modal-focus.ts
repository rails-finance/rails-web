"use client";

// The keyboard in a modal: focus moves into it as it opens, Tab stays inside
// it, and closing gives the focus back to what opened it (ui-jobs 1302). A
// modal opened over another takes Tab until it closes (`modalOver`).

import { useEffect, type RefObject } from "react";

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/** Whether a layer is mounted closed (the wallet panel stays mounted so it can
 *  slide). */
export function layerClosed(layer: Element): boolean {
  return (
    layer.getAttribute("aria-hidden") === "true" ||
    layer.hasAttribute("inert") ||
    getComputedStyle(layer).display === "none"
  );
}

/** Whether a modal opened after `el` stands over it: each is added at the end
 *  of the page as it opens. */
export function modalOver(el: Element): boolean {
  for (const m of document.querySelectorAll('[aria-modal="true"]'))
    if (el.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING && !el.contains(m) && !layerClosed(m))
      return true;
  return false;
}

/** For a modal mounted only while it is open. `ref`: the `aria-modal` element,
 *  with `tabIndex={-1}` so it can take the focus and be read out. */
export function useModalFocus(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opener = document.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.defaultPrevented || modalOver(el)) return;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (f) => f.getClientRects().length > 0 && !f.closest("[inert]"),
      );
      if (!all.length) return e.preventDefault();
      const at = document.activeElement;
      const out = !el.contains(at) || at === el;
      const to =
        e.shiftKey && (out || at === all[0]) ? all.at(-1) : !e.shiftKey && (out || at === all.at(-1)) ? all[0] : null;
      if (!to) return;
      e.preventDefault();
      to.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [ref]);
}
