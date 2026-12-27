// The position pages an event's address opens (rails-ops TO-DO-ui-jobs 1204):
// the position with that event chosen, in place of a page of its own. A family
// joins by its path here, once its page is on the shared layout.
//
// Pure: imports nothing through `@/`, so scripts/test/event-landing.test.mjs
// runs it.

const LANDS: readonly string[] = ["/ethereum/aave-v3/"];

/** Whether an event's address under this path opens the position's page. The
 *  same for the position's address, which the page takes once another event is
 *  chosen. */
export const eventLands = (pathname: string | null): boolean =>
  pathname != null && LANDS.some((path) => pathname.startsWith(path));

/** The event an address names, decoded; null on any other. */
export function eventIdIn(address: string): string | null {
  const id = /\/event\/([^/?#]+)/.exec(address)?.[1];
  if (id == null) return null;
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}
