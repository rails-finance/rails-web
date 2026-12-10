// What a selection lights on Liquity V2's one map (ui-jobs 997, 987): the
// map's and the position strip's, apart from the map's component so the
// strip loads without it. Pure, and imports nothing through `@/`.

import { railOneLit, type RailOneMapView } from "../shared/rail-map/one-map";

/** What a route lights besides itself: its station. A station or the
 *  address lights what touches it (`railOneLit`). */
export function liquityRouteLights(sel: string, part: string): boolean {
  const r = /^route:(borrow|earn|surplus):(.+)$/.exec(sel);
  if (r) {
    const st = { borrow: "troves", earn: "stability-pool", surplus: "coll-surplus" }[r[1]];
    return part === `station:${st}:${r[2]}`;
  }
  const red = /^route:redeem$/.test(sel) && part === "station:redemptions";
  const stake = sel === "route:stake-vote" && part === "station:staking";
  return red || stake;
}

/** What selection `sel` lights besides itself on Liquity V2's one map:
 *  a route its station, a station what touches it (`railOneLit`); each
 *  selection's set read once. The map's and the position strip's. */
export function liquityOneLights(view: RailOneMapView): (sel: string, part: string) => boolean {
  const sets = new Map<string, Set<string>>();
  return (sel, part) => {
    if (!sets.has(sel)) sets.set(sel, railOneLit(view, sel));
    return liquityRouteLights(sel, part) || sets.get(sel)!.has(part);
  };
}
