"use client";

// The copy button under a section of prose: the overview's summary, an event's
// sentences, the learn-more panel. It copies the section as plain text, figures
// as shown (lib/shared/drawn-words.ts), under `head`. Prose of one line has none.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Check, Copy } from "lucide-react";
import { proseText } from "@/lib/shared/drawn-words";

const WORDS = { copy: "Copy text", copied: "Copied", failed: "Not copied" };
const SAID_MS = 2000;

/** "wait": words still to come keep the button's room. */
type Shown = "yes" | "wait" | "no";

function shownFor(prose: HTMLElement, was: Shown): Shown {
  // In a tab that is not open nothing is laid out.
  if (prose.getClientRects().length === 0) return was;
  if (prose.querySelector("[data-first-view-pending]")) return "wait";
  if (prose.querySelector("[data-more-pane]")) return "yes";
  const range = document.createRange();
  range.selectNodeContents(prose);
  const { lineHeight, fontSize } = getComputedStyle(prose);
  const line = parseFloat(lineHeight) || parseFloat(fontSize) * 1.5;
  return range.getBoundingClientRect().height > line * 1.5 ? "yes" : "no";
}

export function CopyProse({
  prose,
  head,
  className = "mt-3.5",
}: {
  /** What holds the words. */
  prose: RefObject<HTMLElement | null>;
  /** The lines over them, read at the press: the section's title, an event's
   *  date and time. */
  head?: () => readonly (string | null | undefined)[];
  className?: string;
}) {
  const [shown, setShown] = useState<Shown>("yes");
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const el = prose.current;
    if (!el) return;
    const measure = () => setShown((was) => shownFor(el, was));
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    const parts = new MutationObserver(measure);
    parts.observe(el, { childList: true, subtree: true });
    return () => {
      sizes.disconnect();
      parts.disconnect();
    };
  }, [prose]);
  if (shown === "no") return null;
  const say = (what: "copied" | "failed") => {
    setSaid(what);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaid(null), SAID_MS);
  };
  const copy = async () => {
    if (!prose.current) return;
    const over = head?.().filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText([over, proseText(prose.current)].filter(Boolean).join("\n\n"));
      say("copied");
    } catch (err) {
      console.error("Failed to copy:", err);
      say("failed");
    }
  };
  return (
    <div className={`flex h-4 items-center text-xs ${shown === "wait" ? "invisible" : ""} ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void copy();
        }}
        aria-label={WORDS.copy}
        title={WORDS.copy}
        className="focus-ring relative inline-flex cursor-pointer items-center rounded-sm text-rb-500 after:absolute after:-inset-3.5 after:content-[''] hover:text-foreground"
        data-copy-prose=""
        data-anatomy="T3.1"
      >
        {said === "copied" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      </button>
      <span className="whitespace-nowrap text-rb-500 not-empty:ml-1.5" role="status" data-copy-prose-said="">
        {said && WORDS[said]}
      </span>
    </div>
  );
}
