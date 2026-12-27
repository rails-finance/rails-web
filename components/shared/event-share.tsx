"use client";

// The chosen event's address, from the event view's foot (event-pane.tsx): the
// share sheet on a touch screen that has one, else a copied link.

import { useEffect, useRef, useState } from "react";
import { Check, Share } from "lucide-react";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";

const SAID_MS = 2000;

const hasSheet = () =>
  typeof navigator.share === "function" && window.matchMedia("(hover: none) and (pointer: coarse)").matches;

export function ShareEvent({ href }: { href: string }) {
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const say = (what: "copied" | "failed") => {
    setSaid(what);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaid(null), SAID_MS);
  };
  const share = async () => {
    const url = new URL(href, window.location.origin).href;
    if (hasSheet()) {
      try {
        return await navigator.share({ url });
      } catch (err) {
        // The reader closed the sheet.
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      say("copied");
    } catch (err) {
      console.error("Failed to copy:", err);
      say("failed");
    }
  };
  const words = said && (said === "copied" ? W.link_copied : W.link_not_copied);
  return (
    <span className="inline-flex items-center">
      <button
        type="button"
        onClick={() => void share()}
        aria-label={W.share}
        title={W.share}
        className="focus-ring relative inline-flex cursor-pointer items-center rounded-sm text-rb-500 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] hover:text-foreground"
        data-event-share={href}
      >
        {said === "copied" ? <Check size={16} aria-hidden /> : <Share size={16} aria-hidden />}
      </button>
      <span className="whitespace-nowrap text-rb-500 not-empty:ml-1.5" role="status" data-event-share-said="">
        {words}
      </span>
    </span>
  );
}
