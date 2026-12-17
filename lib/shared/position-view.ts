// Which page a position's address draws (ui-jobs 1033): the first view or the
// full page. Client-safe and import-free.

/** A position page's view, read from `?view=`. */
export interface PositionView {
  /** The full page in place of the first view. */
  detail: boolean;
  /** The family's first view is its default page, the full page on
   *  `?view=detail`; otherwise the first view is opt-in on `?view=first`. The
   *  full page of such a family draws no position card (ui-jobs 1061). */
  firstByDefault: boolean;
}

export function positionView(view: string | string[] | undefined, firstByDefault: boolean): PositionView {
  const v = Array.isArray(view) ? view[0] : view;
  return { detail: firstByDefault ? v === "detail" : v !== "first", firstByDefault };
}
