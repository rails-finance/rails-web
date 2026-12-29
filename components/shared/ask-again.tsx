"use client";

// The button that reads a group's events again (lib/shared/read-wait.ts). While
// the server has asked for a wait it says when it can be pressed; it is not
// drawn while the day's reads are used, nor once a read has made its asks.

import { useEffect, useState } from "react";
import type { ReadWait } from "@/lib/shared/read-wait";
import { INPLACE_TEXT } from "@/lib/shared/ui-grammar";

export function AskAgain({ wait, ask }: { wait?: ReadWait; ask: () => void }) {
  const until = wait?.until ?? 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (until <= Date.now()) return;
    const tick = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) window.clearInterval(tick);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [until]);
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
