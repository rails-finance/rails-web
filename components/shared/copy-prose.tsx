"use client";

// The copy button under a section of prose: the overview's summary, an event's
// sentences, the learn-more panel. It copies the section as plain text, figures
// as shown (lib/shared/drawn-words.ts), under `head`. Prose of one line has none.
// It never says "Copied" alone for less than the section. A read under way is
// waited for; where the part under More is not read, or could not be, the text
// ends in a line that says so. A press starts no read.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { writeLater } from "@/lib/shared/clipboard";
import { proseText } from "@/lib/shared/drawn-words";

const WORDS = {
  copy: "Copy text",
  copying: "Copying…",
  copied: "Copied",
  short: "Copied without More",
  part: "Copied in part",
  failed: "Not copied",
};
type Said = Exclude<keyof typeof WORDS, "copy">;
const SAID_MS = 2000;
const WAIT_MS = 15_000;
const LOOK_MS = 100;

/** A part the prose still lacks: all of the text under More, some of it, or a
 *  line of the summary (a family's note whose read failed). */
interface Lack {
  read: string;
  of: "more" | "some" | "summary";
}

function lacks(prose: HTMLElement): Lack[] {
  return [...prose.querySelectorAll("[data-standing-read],[data-flows-out]")].map((el) => {
    const standing = el.getAttribute("data-standing-read");
    return standing != null
      ? { read: standing, of: el.closest("[data-more-pane]") ? "more" : "summary" }
      : { read: el.getAttribute("data-flows-out")!, of: "some" };
  });
}

const reading = (prose: HTMLElement) => lacks(prose).some((l) => l.read === "reading");

/** Until no read is under way in the prose, or the wait is up. */
async function readIn(prose: HTMLElement): Promise<void> {
  const until = Date.now() + WAIT_MS;
  while (prose.isConnected && reading(prose) && Date.now() < until)
    await new Promise((done) => setTimeout(done, LOOK_MS));
}

const PART: Record<Lack["of"], string> = {
  more: "The part under More",
  some: "Some of the text under More",
  summary: "Part of the summary",
};

/** The line a short copy ends in, for each part it lacks. */
const shortLine = ({ read, of }: Lack) =>
  `${PART[of]} ${read === "failed" ? "couldn't be read" : "wasn't loaded"} when this was copied.`;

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
  const [shown, setShown] = useState<Shown>("wait");
  const [said, setSaid] = useState<Said | null>(null);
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
  const say = (what: Said) => {
    setSaid(what);
    window.clearTimeout(timer.current);
    if (what !== "copying") timer.current = window.setTimeout(() => setSaid(null), SAID_MS);
  };
  const copy = async () => {
    const el = prose.current;
    if (!el || said === "copying") return;
    const over = head?.().filter(Boolean).join("\n");
    let short: Lack[] = [];
    const text = () => {
      short = lacks(el);
      return [over, proseText(el), short.map(shortLine).join("\n")].filter(Boolean).join("\n\n");
    };
    try {
      if (reading(el)) {
        say("copying");
        await writeLater(readIn(el).then(text));
      } else await navigator.clipboard.writeText(text());
      say(short.length === 0 ? "copied" : short.every((l) => l.of === "more") ? "short" : "part");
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
        aria-busy={said === "copying" || undefined}
        title={WORDS.copy}
        className="focus-ring relative inline-flex cursor-pointer items-center rounded-sm text-rb-500 after:absolute after:-inset-3.5 after:content-[''] hover:text-foreground"
        data-copy-prose=""
        data-anatomy="T3.1"
      >
        {said === "copying" ? (
          <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden />
        ) : said && said !== "failed" ? (
          <Check size={16} aria-hidden />
        ) : (
          <Copy size={16} aria-hidden />
        )}
      </button>
      <span className="whitespace-nowrap text-rb-500 not-empty:ml-1.5" role="status" data-copy-prose-said="">
        {said && WORDS[said]}
      </span>
    </div>
  );
}
