// The position map strip's layer (ui-jobs 987): the full one map opened over
// a position page. `?map` in the page's URL says it is open, so Back closes
// it and a shared link opens it; and a sheet's timeline link to the same
// position page applies its filter in place. Pure, and imports nothing
// through `@/`.

/** Whether a position page's map opens the full map over the page. Off
 *  while the full map is refined (Miles, 21 Dec 2026): no control opens it,
 *  and `?map` leaves the page as it is. One change turns it back on. */
export const RAIL_LAYER_ON: boolean = false;

/** The query parameter that holds the layer open: `?map`, with no value. */
export const RAIL_LAYER_PARAM = "map";

/** Whether a page's query (`location.search`, with or without its `?`)
 *  holds the layer open. */
export function railLayerOpen(search: string): boolean {
  return new URLSearchParams(search).has(RAIL_LAYER_PARAM);
}

/** The page's query with the layer open or closed, other parameters kept
 *  in order: `?a=1&map`, or "" where nothing is left. */
export function railLayerSearch(search: string, open: boolean): string {
  const q = new URLSearchParams(search);
  q.delete(RAIL_LAYER_PARAM);
  const rest = q.toString();
  if (!open) return rest ? `?${rest}` : "";
  return rest ? `?${rest}&${RAIL_LAYER_PARAM}` : `?${RAIL_LAYER_PARAM}`;
}

const trimmed = (p: string) => {
  let s = p;
  try {
    s = decodeURIComponent(p);
  } catch {
    // A malformed escape compares as written.
  }
  return s.replace(/\/+$/, "").toLowerCase() || "/";
};

/** Where a link pressed inside the layer goes in place: the same position
 *  page (its path compared without case, as an address or a branch may be
 *  written either way) with the link's parameters set over the page's and
 *  the layer's dropped. Null where the link leaves the page: another path,
 *  another site, or no link at all. */
export function railLayerInPlace(href: string, here: { pathname: string; search: string }): string | null {
  if (!href || href.startsWith("#")) return null;
  let to: URL;
  try {
    to = new URL(href, `http://here${here.pathname}`);
  } catch {
    return null;
  }
  if (to.origin !== "http://here" || trimmed(to.pathname) !== trimmed(here.pathname)) return null;
  const q = new URLSearchParams(here.search);
  for (const k of new Set(to.searchParams.keys())) {
    q.delete(k);
    for (const v of to.searchParams.getAll(k)) q.append(k, v);
  }
  q.delete(RAIL_LAYER_PARAM);
  const s = q.toString();
  return `${here.pathname}${s ? `?${s}` : ""}${to.hash}`;
}
