import type { CSSProperties } from "react";

// The timeline spine's sizes that TypeScript measures with (ui-jobs 1061):
// the row gap, the spine column's top padding and the discs. Each mirrors
// a token in app/globals.css where CSS draws the same thing; the comment
// names it.

/** The gap between a timeline's rows, in px, and its utility. */
export const TIMELINE_ROW_GAP = 8;
export const TIMELINE_ROW_GAP_CLASS = "gap-2";

/** A row's padding, in px (`--card-pad`). */
export const CARD_PAD = 4;

/** The spine column's top padding, in px (`--spine-cell-top`; `pt-4` in
 *  spine-column.tsx). */
export const SPINE_CELL_TOP = 16;
/** Its bottom padding, in px (`pb-3`). */
export const SPINE_CELL_FOOT = 12;

/** A disc on the spine, in px: a setting mark, a product's disc at its
 *  stretch, and the protocol's glyph inside the end disc. */
export const SPINE_DISC = 24;

/** A position page's timeline in its raised box, and the grounds it sets
 *  for its rows (chain-truth-timeline.tsx `boxed`, the CoW wallet's trades). */
export const TIMELINE_BOX = "space-y-3 rounded-2xl bg-raised px-3 py-4 md:px-5";
export const TIMELINE_GROUND = {
  "--spine-ground": "var(--surface-raised)",
  "--event-ground": "var(--background)",
  "--event-cell": "var(--surface-raised)",
  "--timeline-cell": "var(--background)",
  "--color-note": "var(--background)",
} as CSSProperties;
