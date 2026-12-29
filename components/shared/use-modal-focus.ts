"use client";

// The keyboard in a modal: focus moves into it as it opens, Tab stays inside
// it, and closing gives the focus back to what opened it (ui-jobs 1302). A
// modal opened over another takes Tab until it closes (`modalOver`).

import { useEffect, type RefObject } from "react";

/** What Tab stops at. */
const FOCUSABLE = ["button", "input", "select", "textarea", "summary", "[href]", "[contenteditable=true]", "[tabindex]"]
  .map((s) => `${s}:not(:disabled, [tabindex^="-"])`)
  .join();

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

/** Shows an element with `popover="manual"` in the browser's top layer: over
 *  the page and every transform, scroll and z-index, the last one shown on top. */
export function toTopLayer(el: HTMLElement) {
  if (el.showPopover && !el.matches(":popover-open")) el.showPopover();
}

/** Moves a Tab press to the next stop in `el`, round from the last to the
 *  first, unless a later modal stands over it or another listener has taken the
 *  press. Every press is moved here: Safari's own Tab passes over buttons, so
 *  it can leave from any stop. */
export function keepTab(el: Element, e: KeyboardEvent) {
  if (e.key !== "Tab" || e.defaultPrevented || modalOver(el)) return;
  e.preventDefault();
  const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (f) =>
      f.checkVisibility?.({ visibilityProperty: true }) !== false &&
      f.getClientRects().length > 0 &&
      !f.closest("[inert]"),
  );
  const at = document.activeElement;
  const from = at && at !== el && el.contains(at) ? at : null;
  const side = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const order = e.shiftKey ? all.reverse() : all;
  const next = from && order.find((f) => f !== from && from.compareDocumentPosition(f) & side);
  (next ?? order[0])?.focus();
}

/** For a modal mounted only while it is open. `ref`: the `aria-modal` element,
 *  with `tabIndex={-1}` so it can take the focus and be read out. */
export function useModalFocus(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opener = document.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => keepTab(el, e);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [ref]);
}
