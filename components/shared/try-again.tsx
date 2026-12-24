"use client";

// A read that failed, said in the place of what it draws, with the button that
// reads it again.

import type { ReactNode } from "react";

export function TryAgain({ ask, children }: { ask: () => void; children: ReactNode }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3">
      <span role="status">{children}</span>
      <button
        type="button"
        onClick={ask}
        className="min-h-8 cursor-pointer rounded-sm font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] pointer-coarse:min-h-11"
      >
        Try again
      </button>
    </span>
  );
}
