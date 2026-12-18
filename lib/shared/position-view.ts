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

/** A link into the timeline opens the full page, where the timeline is,
 *  unless `?view=` names one: `at`, an event (a share link, an event page's
 *  View in timeline); `box`, a map route's filter. */
export interface TimelineLanding {
  at?: string | string[];
  box?: string | string[];
}

export function positionView(
  view: string | string[] | undefined,
  firstByDefault: boolean,
  landing: TimelineLanding = {},
): PositionView {
  const v = Array.isArray(view) ? view[0] : view;
  const lands = Object.values(landing).some((x) => (Array.isArray(x) ? x[0] : x));
  const asked = v ?? (lands ? "detail" : undefined);
  return { detail: firstByDefault ? asked === "detail" : v !== "first", firstByDefault };
}
