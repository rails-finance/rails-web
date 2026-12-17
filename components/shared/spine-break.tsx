// The break in a timeline's line where a filter hides events between two
// drawn rows (Miles, 17 Dec 2026): two slanted strokes across the line, on
// the spine's ground so the line stops either side. The timeline draws it
// between rows (`SpineBreakRow`); the first view's mini timeline places the
// mark itself.

import type { CSSProperties, SVGProps } from "react";
import { SPINE_INK } from "@/components/shared/spine-column";
import { SPINE_X } from "@/components/shared/note-gap";

export const SPINE_BREAK = { width: 22, height: 14 } as const;

export function SpineBreakMark({ style, ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...rest}
      width={SPINE_BREAK.width}
      height={SPINE_BREAK.height}
      viewBox="0 0 22 14"
      style={{ color: SPINE_INK, ...style }}
      aria-hidden="true"
    >
      <rect x="0" y="2" width="22" height="10" fill="var(--spine-ground, var(--background))" />
      <path d="M1 6 L21 1 M1 13 L21 8" stroke="currentColor" strokeWidth="1" fill="none" />
    </svg>
  );
}

/** Between two timeline rows: the mark on the spine's x, centred on a phone
 *  as the spine is. Its height and the list's gaps give the break its room. */
export function SpineBreakRow() {
  return (
    <div
      aria-hidden="true"
      className="relative z-10 h-3"
      style={{ "--spine-x": SPINE_X } as CSSProperties}
      data-timeline-filter-gap=""
    >
      <SpineBreakMark className="absolute left-[calc(50%_+_14px_-_var(--spine-pill-w,28px)/2)] top-1/2 -translate-x-1/2 -translate-y-1/2 sm:left-[var(--spine-x)]" />
    </div>
  );
}
