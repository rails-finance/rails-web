"use client";

// Escape closes the most recently opened (i) panel, on every card that draws
// one through the shared disclosures (info-disclosure.tsx: position cards via
// PositionCardShell, event cards, market notes) and on "Timeline settings"
// (filter-sheet.tsx), and focus returns to that panel's button. One press closes one panel; the next press closes the
// one opened before it.
//
// One listener on `window` in the capture phase serves every panel, so the
// order panels opened in is the order Escape closes them. It stands aside when
// something above the panels owns Escape: a modal, menu or listbox that does
// not contain the panel (a Learn more modal opened from the panel closes
// first), or a receipt the inspector has open. The inspector stays on until no
// panel is left open. A layer that is mounted closed
// (`aria-hidden="true"`, `inert`, or `display: none`; the wallet panel stays
// mounted so it can slide) owns nothing and is passed over. A press it handles
// is marked `defaultPrevented`, which the phone card sheet (mobile-sheet.tsx)
// reads so a panel inside the sheet closes without the sheet closing with it.

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { provInspector } from "@/components/shared/provenance";
import { layerClosed } from "@/components/shared/use-modal-focus";

interface Entry {
  close: () => void;
  focusTarget: () => HTMLElement | null;
  panel: () => HTMLElement | null;
}

/** A field a reader types in, whose own Escape clears or leaves it. */
const FIELD = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"]), textarea, select';

const stack: Entry[] = [];
let listening = false;

const LAYER = '[aria-modal="true"], [role="dialog"], [role="menu"], [role="listbox"]';

/** Whether a modal, dialog, menu or listbox stands open on the page: the
 *  layer test above, for another Escape owner (the new-focus row on
 *  /saved-views, `NewFocusRow` in bookmark-list.tsx). `but`: the owner, where it
 *  is such a layer. */
export function otherLayerOpen(but?: Element): boolean {
  for (const layer of document.querySelectorAll(LAYER)) if (layer !== but && !layerClosed(layer)) return true;
  return false;
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  const top = stack[stack.length - 1];
  if (!top) return;
  if (provInspector.getPin()) return;
  const [at, panel] = [document.activeElement, top.panel()];
  if (panel && at?.matches(FIELD) && !panel.contains(at)) return;
  const target = top.focusTarget();
  for (const layer of document.querySelectorAll(LAYER)) {
    if (layerClosed(layer)) continue;
    if (!target || !layer.contains(target)) return;
  }
  e.preventDefault();
  stack.pop();
  top.close();
  target?.focus();
}

/** Registers an open panel with the Escape stack while `open` holds.
 *  `close` and `focusTarget` are read at the moment Escape is pressed. With
 *  `panel`, a press in a field outside it is the field's. */
export function useEscapeClose(
  open: boolean,
  close: () => void,
  focusTarget: RefObject<HTMLElement | null> | (() => HTMLElement | null),
  panel?: RefObject<HTMLElement | null>,
) {
  const latest = useRef({ close, focusTarget });
  useLayoutEffect(() => {
    latest.current = { close, focusTarget };
  });
  useEffect(() => {
    if (!open) return;
    if (!listening) {
      window.addEventListener("keydown", onKeyDown, true);
      listening = true;
    }
    const entry: Entry = {
      close: () => latest.current.close(),
      focusTarget: () => {
        const f = latest.current.focusTarget;
        return typeof f === "function" ? f() : f.current;
      },
      panel: () => panel?.current ?? null,
    };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i !== -1) stack.splice(i, 1);
    };
  }, [open, panel]);
}
