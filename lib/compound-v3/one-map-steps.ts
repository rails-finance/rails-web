// Two steps around the Compound V3 one map's reads (ui-jobs 998), pure so
// the tests drive them: the event page's hand-off to the position page
// without a line filter's `?box=&by=`, and the Comets' reserves read beside
// the rail answer only when asked (lib/compound-v3/rail-map-load.ts).
// Imports nothing through `@/`.

type Query = Record<string, string | string[] | undefined>;

/** The query keys of a one map line's filter (L13·compound-v3). */
const LINE_FILTER = new Set(["box", "by"]);

/** Calls the position page for the event page, with the line filter's
 *  `?box=` and `?by=` dropped: the filter is the position page's alone. */
export async function compoundEventToPosition<P, R>(
  position: (props: { params: P; searchParams: Promise<Query> }) => R,
  props: { params: P; searchParams: Promise<Query> },
): Promise<Awaited<R>> {
  const sp = Object.fromEntries(Object.entries(await props.searchParams).filter(([k]) => !LINE_FILTER.has(k)));
  return await position({ params: props.params, searchParams: Promise.resolve(sp) });
}

/** A read beside another, started at once where `wanted` and never
 *  otherwise. The function returned waits on it, or answers null at once
 *  where it was not started. */
export function compoundReadBeside<T>(wanted: boolean, start: () => Promise<T>): () => Promise<T | null> {
  const read = wanted ? start() : null;
  return async () => (read ? await read : null);
}
