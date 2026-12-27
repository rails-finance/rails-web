// Whether the reader is scrolling the page now, up or down: true from their first
// movement, false once the page has been still for `STILL_MS`. The movement has
// to be the reader's (the wheel, a finger, a key, the scrollbar): a page that
// scrolls by itself (a step button, the timeline's snap) starts none.

import { useEffect, useState } from "react";

/** The stillness that counts as stopped, ms: longer than the gap between a
 *  wheel's ticks and the last frames of a phone's momentum, and long enough that
 *  a reader's short pause is none (Miles, 27 Dec 2026). */
export const STILL_MS = 800;

const KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]);

export function useReaderScrolls(): boolean {
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    // The reader has moved the page, and it has not been still since; `bar`
    // while the scrollbar is held.
    let reader = false;
    let bar = false;
    let still: number | undefined;
    const wait = () => {
      window.clearTimeout(still);
      still = window.setTimeout(() => {
        reader = false;
        setMoving(false);
      }, STILL_MS);
    };
    const move = () => {
      reader = true;
      wait();
    };
    const onScroll = () => {
      if (!reader && !bar) return;
      wait();
      setMoving(true);
    };
    const onWheel = (e: WheelEvent) => {
      // A pinch is a wheel with ctrl held.
      if (e.deltaY && !e.ctrlKey) move();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || !KEYS.has(e.key)) return;
      // Space presses a button and types in a field.
      const target = e.target as Element | null;
      if (e.key === " " && target?.closest?.("a, button, input, select, textarea, [role]")) return;
      move();
    };
    const onPress = (e: PointerEvent) => {
      // A press on the scrollbar is the document's. Any other ends the movement,
      // so what the pressed button scrolls is the page's.
      bar = e.target === document.documentElement;
      reader = false;
    };
    const onRelease = () => {
      bar = false;
    };

    const quiet = { passive: true } as const;
    window.addEventListener("scroll", onScroll, quiet);
    window.addEventListener("wheel", onWheel, quiet);
    window.addEventListener("touchmove", move, quiet);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("pointerup", onRelease, true);
    return () => {
      window.clearTimeout(still);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("pointerup", onRelease, true);
    };
  }, []);
  return moving;
}
