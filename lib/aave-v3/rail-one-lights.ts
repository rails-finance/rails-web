// What a selection lights on the Aave V3 family's one map (ui-jobs 998,
// 987): the map's and the position strip's, apart from the map's component
// so the strip loads without it. Pure, and imports nothing through `@/`.

import { railOneLit, type RailOneMapView } from "../shared/rail-map/one-map";

/** What a route lights besides itself: its station. A market's line
 *  (`route:supply:<market>`) lights its station; a reserve's icon on it
 *  (`route:supply:<reserve>`, its market `market`) the line and the
 *  station; a repay with aTokens both of its market's stations. */
export function aaveRouteLights(sel: string, part: string, market: string | null = null): boolean {
  const r = /^route:(supply|borrow|atoken):(.+)$/.exec(sel);
  if (r) {
    const m = market ?? r[2];
    // The market's station draws over Supply's and Debt's circles: lit with
    // them, so a lit line ends on a lit station (Miles, 11 Dec 2026).
    if (part === `station:market:${m}`) return true;
    if (r[1] === "atoken") return part === `station:supply:${m}` || part === `station:debt:${m}`;
    const side = r[1] === "supply" ? "supply" : "debt";
    return part === `station:${side}:${m}` || (market != null && part === `route:${r[1]}:${m}`);
  }
  // Supply or Debt chosen by its name lights its market's station, where
  // its line ends (Miles, 12 Dec 2026).
  const side = /^station:(supply|debt):(.+)$/.exec(sel);
  if (side && part === `station:market:${side[2]}`) return true;
  // The interest paid and its fork's two branches, to the Suppliers and the
  // reserve factor on to the Treasury, light one another: one payment, split
  // (Miles, 11 Dec 2026).
  const paid = /^(lane:interest-paid|station:suppliers|lane:reserve-factor):(.+)$/;
  const a = paid.exec(sel);
  const b = paid.exec(part);
  if (a && b && a[2] === b[2]) return true;
  return sel === "route:rewards" && part === "station:incentives";
}

/** What selection `sel` lights besides itself on the Aave V3 family's one
 *  map: a route its station, a reserve's icon its line too, a station what
 *  touches it (`railOneLit`); each selection's set read once. The map's and
 *  the position strip's. */
export function aaveOneLights(view: RailOneMapView): (sel: string, part: string) => boolean {
  const sets = new Map<string, Set<string>>();
  // A reserve's icon names its market by its group.
  const marketOf = new Map((view.icons ?? []).map((i) => [i.select, i.group]));
  return (sel, part) => {
    if (!sets.has(sel)) sets.set(sel, railOneLit(view, sel));
    // A credit delegate's line drawn in from off the map (its icon's select
    // `party:…`) and its market's Debt light each other.
    const del = (a: string, b: string) =>
      a.startsWith("party:") &&
      marketOf.has(a) &&
      (b === `route:borrow:${marketOf.get(a)}` || b === `station:debt:${marketOf.get(a)}`);
    return (
      aaveRouteLights(sel, part, marketOf.get(sel) ?? null) ||
      del(sel, part) ||
      del(part, sel) ||
      sets.get(sel)!.has(part)
    );
  };
}
