"use client";

// The button that asks again for a read not answered (lib/shared/read-wait.ts). While
// the server has asked for a wait it says when it can be pressed; it is not
// drawn while the day's reads are used, nor once a read has made its asks.

import { useEffect, useState, type ReactNode } from "react";
import { rowWaitWords, waitHook, waitWords, type ReadWait } from "@/lib/shared/read-wait";
import { INPLACE_TEXT } from "@/lib/shared/ui-grammar";

/** The time, moving while the server's wait counts down: by the second where
 *  the seconds are shown, else once, at its end. */
function useNow(until: number, seconds: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const left = until - Date.now();
    if (left <= 0) return;
    if (!seconds) {
      const end = window.setTimeout(() => setNow(Date.now()), left);
      return () => window.clearTimeout(end);
    }
    const tick = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) window.clearInterval(tick);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [until, seconds]);
  return now;
}

/** Why the events are not here, until that has passed. */
export function WaitWords({ wait, words = waitWords }: { wait: ReadWait; words?: typeof waitWords }) {
  return words(wait, useNow(wait.until ?? 0, false));
}

export function AskAgain({ wait, ask }: { wait?: ReadWait; ask: () => void }) {
  const until = wait?.until ?? 0;
  const now = useNow(until, wait?.why !== "spent");
  const left = Math.ceil((until - now) / 1000);
  if (wait?.asked || (wait?.why === "spent" && left > 0)) return null;
  const held = left > 0;
  return (
    <button
      type="button"
      onClick={() => !held && ask()}
      aria-disabled={held || undefined}
      className={`${held ? "cursor-default text-rb-500" : INPLACE_TEXT} rounded font-medium tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
    >
      {held ? `Try again in ${left} s` : "Try again"}
    </button>
  );
}

/** A read not answered yet, in a line: what is not here, why, and the button.
 *  Without `children` the reason is the whole of it. */
export function WaitLine({ wait, ask, children }: { wait: ReadWait; ask: () => void; children?: ReactNode }) {
  return (
    <span data-read-wait={waitHook(wait)}>
      <span role="status">
        {children} <WaitWords wait={wait} words={children ? waitWords : rowWaitWords} />
      </span>{" "}
      <AskAgain wait={wait} ask={ask} />
    </span>
  );
}
