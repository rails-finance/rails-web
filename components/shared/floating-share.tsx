"use client";

// The page's Share floating at the window's foot on a touch screen (Miles,
// 14 Dec 2026): once the heading's Share has scrolled out of view, the same
// circle stands over the feedback button (H26) and opens the same sheet; it
// leaves as the heading's comes back, so one Share shows at a time.

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export function FloatingShare({ anchor, children }: { anchor: RefObject<HTMLElement | null>; children: ReactNode }) {
  const touch = useMediaQuery("(hover: none)");
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = anchor.current;
    if (!touch || !el) return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [anchor, touch]);
  if (!touch) return null;
  return (
    // The feedback button's foot, its 48px and its 16px gap; hidden, it
    // takes no press and no focus.
    <div
      className={`fixed bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4rem)] right-4 z-40 transition-[opacity,visibility] duration-200 motion-reduce:transition-none print:hidden ${
        away ? "visible opacity-100" : "invisible opacity-0"
      }`}
      data-floating-share=""
      {...(away ? {} : { "aria-hidden": true, inert: true })}
    >
      {children}
    </div>
  );
}
