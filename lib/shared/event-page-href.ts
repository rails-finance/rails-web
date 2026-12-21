// An event page's path, composed from the position page's path the way the
// timeline's share links and the position copies both write it.

/** Query params that name the SUBJECT rather than the view: Aave V3's
 *  `?market=` (Core vs Prime is a different account), Liquity V1's `?epoch=`
 *  (a life), PWN's `?loan=`. View-state params (`order`, `hide`, `from`…) are
 *  not here: an event link points at one fact, not at a filtered list.
 *  `fixture` names the made-up data a dev page reads (lib/lido/history-fixture.ts),
 *  so a link off a fixture page stays on it. */
export const SUBJECT_PARAMS = ["market", "epoch", "loan", "fixture"] as const;

/** The position's path: a no-op on the position page, and on its event page
 *  the `/event/<id>` suffix stripped. */
export function positionPathOf(pathname: string): string {
  return pathname.replace(/\/event\/[^/]+$/, "");
}

/** The subject params of a query string, in SUBJECT_PARAMS order. */
export function subjectQueryOf(search: string): string {
  const current = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of SUBJECT_PARAMS) {
    const value = current.get(key);
    if (value) kept.set(key, value);
  }
  return kept.toString();
}

/** The event page under a position's path. */
export function eventPageHref(positionPath: string, id: string, subjectQuery: string): string {
  return `${positionPath}/event/${encodeURIComponent(id)}${subjectQuery ? `?${subjectQuery}` : ""}`;
}
