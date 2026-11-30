"use client";

// A section that the reader can put away by its heading: the Lifetime flows
// panel's header (F1) and its collapse state, shared with the other sections
// that collapse the same way (the pETH page's places panel and map). Open by
// default; a section the reader closes stays closed on every page under the
// same key (lib/shared/flows-collapse-store.ts), restored before paint by the
// section's inline script, and `app/globals.css` hides its `data-flows-body`.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DiscChevron } from "@/components/shared/expand-chevron";
import { SECTION_HEADING } from "@/lib/shared/ui-grammar";
import {
  COLLAPSE_KEY_ATTR,
  COLLAPSED_ATTR,
  collapseScript,
  isFlowsCollapsed,
  setFlowsCollapsed,
} from "@/lib/shared/flows-collapse-store";

/** A layout effect in the browser, an effect on the server (where effects do
 *  not run and useLayoutEffect would warn). */
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** A section's collapse state under `key` (null: the section does not
 *  collapse). No collapsed attribute is written until the store has been read:
 *  the pre-paint script owns it for the first frames. The store is read in a
 *  layout effect, so a section mounted on the client, where no pre-paint script
 *  runs, draws its stored state at its first paint (ui-jobs 925). */
export function useSectionCollapse(key: string | null) {
  const [collapsed, setCollapsed] = useState(false);
  const [settled, setSettled] = useState(false);
  useIsomorphicLayoutEffect(() => {
    if (!key) return;
    setCollapsed(isFlowsCollapsed(key));
    setSettled(true);
  }, [key]);
  /** Sets the state and stores it. */
  const set = (next: boolean) => {
    if (!key) return;
    setCollapsed(next);
    setSettled(true);
    setFlowsCollapsed(key, next);
  };
  /** The attributes the section element carries for the script and the CSS. */
  const sectionAttrs = {
    ...(key ? { [COLLAPSE_KEY_ATTR]: key } : {}),
    ...(key && settled ? { [COLLAPSED_ATTR]: collapsed ? "1" : "0" } : {}),
  };
  return { collapsed, set, sectionAttrs };
}

/** Opens a section closed under `key` when `asks` rises past the last count
 *  seen, which starts at the count the section mounts with: a section that
 *  mounts again (its data gone and back) does not open on an old ask. */
export function useOpenOnAsk(asks: number, key: string | null, open: () => void) {
  const seen = useRef(asks);
  useEffect(() => {
    if (asks <= seen.current) return;
    seen.current = asks;
    if (key && isFlowsCollapsed(key)) open();
    // The ask alone opens: `open` is a new function each render.
  }, [asks, key]);
}

/** The pre-paint script, as the FIRST child of the section it restores. */
export function SectionCollapseScript({ collapseKey }: { collapseKey: string | null }) {
  if (!collapseKey) return null;
  return <script dangerouslySetInnerHTML={{ __html: collapseScript() }} suppressHydrationWarning />;
}

/** The heading's disclosure row: the title and its chevron, which turn on the
 *  same hover, at the same 150ms ease, and light no ground (ui-jobs 730).
 *  `label` is the button's name after "Show"/"Hide", the title by default. */
export function SectionCollapseToggle({
  title,
  collapsed,
  bodyId,
  onToggle,
  label = title,
}: {
  title: string;
  collapsed: boolean;
  bodyId: string;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      aria-controls={bodyId}
      aria-label={collapsed ? `Show ${label}` : `Hide ${label}`}
      className="disc-row pointer-events-auto -ml-2 inline-flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-start rounded-md px-2 text-rb-500 transition-colors duration-150 ease-[ease] hover:text-foreground focus-visible:text-foreground"
      data-flows-toggle=""
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className={`${SECTION_HEADING} truncate`} data-flows-title="">
          {title}
        </span>
        <DiscChevron isOpen={!collapsed} />
      </span>
    </button>
  );
}
