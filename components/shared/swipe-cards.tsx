"use client";

// Cards side by side in one frame, one in view: a finger or a trackpad swipes
// between them, and a change of `at` (a tab pressed) slides to its card. Each
// scrolls up and down by itself. A part that takes the drag for itself (a
// chart's cursor) keeps it.

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

export interface SwipeCard {
  key: string;
  node: ReactNode;
}

/** From one card's start to the next's, the gap between them included. */
const stepOf = (el: HTMLElement) => {
  const [a, b] = [el.children[0], el.children[1]] as (HTMLElement | undefined)[];
  return a && b ? b.offsetLeft - a.offsetLeft : el.clientWidth;
};

export function SwipeCards({
  cards,
  at,
  onAt,
  onSeen,
  idBase,
  top,
}: {
  cards: readonly SwipeCard[];
  at: string;
  /** A swipe has passed halfway to another card. */
  onAt: (key: string) => void;
  /** The cards any part of which is in view. */
  onSeen: (keys: readonly string[]) => void;
  /** Each card is the panel of the tab `${idBase}-tab-${key}`. */
  idBase: string;
  /** The open card goes back to its top when this changes. */
  top: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const keys = cards.map((c) => c.key).join();
  const index = Math.max(
    0,
    cards.findIndex((c) => c.key === at),
  );
  const now = useRef({ at, index, onAt, onSeen, keys: keys.split(",") });
  now.current = { at, index, onAt, onSeen, keys: keys.split(",") };
  // The card a slide is on its way to: the scroll it makes chooses nothing.
  const aim = useRef<number | null>(null);
  // The card a swipe chose, which the reader's hand is already carrying in.
  const swiped = useRef<string | null>(null);

  // The width the frame last stood at: a scroll at another is the browser's, not
  // the reader's.
  const stood = useRef(0);

  // A new width or set of cards stands on the open card at once.
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const stand = () => {
      aim.current = null;
      stood.current = el.clientWidth;
      el.scrollTo({ left: now.current.index * stepOf(el), behavior: "instant" });
    };
    const ro = new ResizeObserver(stand);
    ro.observe(el);
    stand();
    return () => ro.disconnect();
  }, [keys]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    if (swiped.current === at) {
      swiped.current = null;
      return;
    }
    swiped.current = null;
    const left = index * stepOf(el);
    if (Math.abs(el.scrollLeft - left) < 2) return;
    aim.current = index;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left, behavior: still ? "instant" : "smooth" });
  }, [at, index]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let seen = "";
    const read = () => {
      const w = stepOf(el);
      if (!w || el.clientWidth !== stood.current) return;
      const x = el.scrollLeft / w;
      const { keys: ks, index: i } = now.current;
      const show = ks.filter((_, n) => Math.abs(n - x) * w < el.clientWidth - 2);
      if (show.join() !== seen) {
        seen = show.join();
        now.current.onSeen(show);
      }
      if (aim.current != null) {
        if (Math.abs(x - aim.current) * w < 2) aim.current = null;
        return;
      }
      const to = Math.min(ks.length - 1, Math.max(0, Math.round(x)));
      if (to === i) return;
      swiped.current = ks[to];
      now.current.onAt(ks[to]);
    };
    const hand = (e: Event) => {
      if (e.type !== "wheel" || Math.abs((e as WheelEvent).deltaX) > Math.abs((e as WheelEvent).deltaY))
        aim.current = null;
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    el.addEventListener("wheel", hand, { passive: true });
    el.addEventListener("touchstart", hand, { passive: true });
    return () => {
      el.removeEventListener("scroll", read);
      el.removeEventListener("wheel", hand);
      el.removeEventListener("touchstart", hand);
    };
  }, [keys]);

  useEffect(() => {
    const card = track.current?.children[now.current.index];
    if (card) card.scrollTop = 0;
  }, [top]);

  return (
    <div ref={track} data-swipe-cards="">
      {cards.map((c) => (
        <div
          key={c.key}
          // The open one is what a row's `aria-controls` names.
          id={c.key === at ? `${idBase}-panel` : undefined}
          role="tabpanel"
          aria-labelledby={`${idBase}-tab-${c.key}`}
          data-swipe-card={c.key}
          inert={c.key !== at}
        >
          {c.node}
        </div>
      ))}
    </div>
  );
}
