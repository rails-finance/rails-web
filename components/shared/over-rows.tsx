"use client";

// A line in the room a list beside its pane has over its first row
// (globals.css, `--pane-duck`): it comes and goes, and changes its words,
// without moving a row. Its words keep to one line and a button at 320px.

import type { ReactNode } from "react";

export function OverRows({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-x-0 bottom-full flex min-h-[var(--pane-duck)] items-center" data-over-rows="">
      {children}
    </div>
  );
}
