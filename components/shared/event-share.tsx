"use client";

// The chosen event's address, from the menu at the event view's foot
// (event-pane.tsx): the share sheet on a touch screen that has one, else a
// copied link.

import { useEffect, useRef, useState } from "react";
import { Check, Share } from "lucide-react";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";

const SAID_MS = 2000;

const hasSheet = () =>
  typeof navigator.share === "function" && window.matchMedia("(hover: none) and (pointer: coarse)").matches;

export function ShareEventRow({ href, close }: { href: string; close: () => void }) {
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
        await navigator.share({ url });
        return close();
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
  return (
    <ToolsMenuItem
      item="share-event"
      icon={said === "copied" ? <Check size={16} /> : <Share size={16} />}
      title={W.share}
      subtitle={
        said === "copied"
          ? W.link_copied
          : said === "failed"
            ? W.link_not_copied
            : hasSheet()
              ? W.share_sheet_hint
              : W.share_link_hint
      }
      copied={said === "copied"}
      onClick={() => void share()}
    />
  );
}
