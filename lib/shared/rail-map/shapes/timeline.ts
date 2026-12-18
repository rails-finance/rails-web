// Where a line on a shape map leads (rails-ops standards/rail-map-shapes.md
// section 3, "Counts, and where a line leads"): a press opens the line's
// sheet, which links to the timeline filtered to the line's transactions,
// in the query the live family pages read (`?box=route:<id>&by=<address>`,
// lib/liquity-v2/rail-map.ts `liquityRouteTimelineHref`). A line the wallet
// never used, a flow the protocol moves on its own and a part Rails does not
// count lead nowhere. Pure, and imports only types.

import type { RailShapeFacts } from "./types";

/** The filter a selection names on the timeline ("borrow:weth"), or null
 *  where the line has no transaction of the wallet's to show. */
export function railShapeTimelineBox(facts: RailShapeFacts, sel: string): string | null {
  const [kind, ...rest] = sel.split(":");
  const id = rest.join(":");
  const bands = facts.sections.flatMap((s) => s.bands);
  const bandOf = (key: string) => bands.find((b) => b.key === key);
  if (kind === "route") {
    if (id === "transfers") return facts.outside?.transfers?.used ? id : null;
    if (id === "redeem") return facts.sections.some((s) => s.redeem?.used) ? id : null;
    const [route, band] = [rest.slice(0, -1).join(":"), rest[rest.length - 1]];
    const r = bandOf(band)?.routes.find((x) => x.kind === route);
    return r?.used && r.counted !== "not-counted" ? id : null;
  }
  if (kind === "hit") {
    const [actor, band] = rest;
    return bandOf(band)?.acts?.some((a) => a.actor === actor) ? id : null;
  }
  if (kind === "mark") {
    const band = rest[rest.length - 1];
    const setting = rest.slice(0, -1).join(":");
    return bandOf(band)?.marks?.some((m) => m.setting === setting) ? id : null;
  }
  if (kind === "party") {
    const band = rest[rest.length - 1];
    const ps = bandOf(band)?.parties ?? [];
    const slug = (role: string) => role.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return ps.some((p) => p.counted && `${slug(p.role)}:${band}` === id) ? id : null;
  }
  return null;
}

/** The timeline page filtered to `box`, as the live pages build it. */
export function railShapeTimelineHref(place: string, box: string, address: string): string {
  const join = place.includes("?") ? "&" : "?";
  return `${place}${join}box=${encodeURIComponent(`route:${box}`)}&by=${address.toLowerCase()}`;
}
