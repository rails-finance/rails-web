// A rail map page's server render split at its group panel (ui-jobs 965):
// with `?<groupParam>=` the page draws the overview and, over it, the group's
// map in a panel (RailGroupPanel in components/shared/rail-map/rail-map.tsx).
// The tests that read one map per render read the panel's map there.

const AT = "data-rail-panel-backdrop";

/** The panel, from its backdrop's tag to the end; null where none is drawn. */
export function railPanelOf(html) {
  const i = html.indexOf(AT);
  return i < 0 ? null : html.slice(html.lastIndexOf("<div", i));
}

/** The page before the panel: the overview. */
export function railOverviewOf(html) {
  const i = html.indexOf(AT);
  return i < 0 ? html : html.slice(0, html.lastIndexOf("<div", i));
}

/** One map per render: the panel's group map where one is open, else the page. */
export const railOneMap = (html) => railPanelOf(html) ?? html;

/** Each render of a set as railOneMap reads it. */
export const railOneMapEach = (renders) =>
  Object.fromEntries(
    Object.entries(renders).map(([k, html]) => [k, typeof html === "string" ? railOneMap(html) : html]),
  );
