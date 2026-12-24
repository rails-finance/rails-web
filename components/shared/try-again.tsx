"use client";

// A read that failed, said in the place of what it draws, with the button that
// reads it again.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

// The server's page carries the line.
const still = () => () => {};
const inBrowser = () => false;
const onServer = () => true;

export function TryAgain({ ask, children }: { ask: () => void; children: ReactNode }) {
  // A status is read out when its words change, so they come in after it.
  const [said, setSaid] = useState(false);
  useEffect(() => setSaid(true), []);
  const served = useSyncExternalStore(still, inBrowser, onServer);
  const button = useRef<HTMLButtonElement>(null);
  // The button goes with the press that reads again: what it stood in takes the
  // focus, in place of the page's top.
  useLayoutEffect(() => {
    const b = button.current;
    return () => {
      if (!b || document.activeElement !== b) return;
      const home = b.closest<HTMLElement>("[data-event-pane], article, section, main");
      if (!home) return;
      if (!home.hasAttribute("tabindex")) {
        home.tabIndex = -1;
        home.style.outline = "none";
        // For this focus alone.
        home.addEventListener(
          "blur",
          () => {
            home.removeAttribute("tabindex");
            home.style.outline = "";
          },
          { once: true },
        );
      }
      home.focus({ preventScroll: true });
    };
  }, []);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3">
      <span role="status">{(said || served) && children}</span>
      <button
        ref={button}
        type="button"
        onClick={ask}
        className="min-h-8 cursor-pointer rounded-sm font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] pointer-coarse:min-h-11"
      >
        Try again
      </button>
    </span>
  );
}
