// What a selection lights on the Aave V3 family's one map (ui-jobs 998,
// 987): the map's and the position strip's, apart from the map's component
// so the strip loads without it. Pure, and imports nothing through `@/`.

import { railOneLit, type RailOneMapView } from "../shared/rail-map/one-map";

/** What a route lights besides itself: its station. A station or the
 *  address lights what touches it (`railOneLit`). */
export function aaveRouteLights(sel: string, part: string): boolean {
  const r = /^route:(supply|borrow|atoken):(.+)$/.exec(sel);
  if (r) {
    const k = r[2];
    if (r[1] === "atoken") return part === `station:supply:${k}` || part === `station:debt:${k}`;
    return part === `station:${r[1] === "supply" ? "supply" : "debt"}:${k}`;
  }
  return sel === "route:rewards" && part === "station:incentives";
}

/** What selection `sel` lights besides itself on the Aave V3 family's one
 *  map: a route its station, a station what touches it (`railOneLit`);
 *  each selection's set read once. The map's and the position strip's. */
export function aaveOneLights(view: RailOneMapView): (sel: string, part: string) => boolean {
  const sets = new Map<string, Set<string>>();
  return (sel, part) => {
    if (!sets.has(sel)) sets.set(sel, railOneLit(view, sel));
    return aaveRouteLights(sel, part) || sets.get(sel)!.has(part);
  };
}
