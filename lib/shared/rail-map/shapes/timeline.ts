// Where a line on a shape map leads (rails-ops standards/rail-map-shapes.md
// section 3, "Counts, and where a line leads"): a press opens the line's
// sheet, which links to the timeline filtered to the line's transactions,
// in the query the live family pages read (`?box=route:<id>&by=<address>`,
// lib/liquity-v2/rail-map.ts `liquityRouteTimelineHref`). A split route's
// flush stretch leads to both sides, each rail to its own side; a station's
// settings line to the settings changed there; a dedicated service line to
// its own transactions. A line the wallet never used, a flow the protocol
// moves on its own and a part Rails does not count lead nowhere. Pure, and
// imports only types.

import type { RailOneMapView } from "../one-map";
import type { RailShapeBand, RailShapeFacts } from "./types";

const SIDES = new Set(["collateral", "debt", "paid-in"]);

/** The settings the wallet changed on a band's station. */
const settingsAt = (band: RailShapeBand | undefined, slot: string): string[] => [
  ...new Set((band?.marks ?? []).filter((m) => m.station === slot).map((m) => m.setting)),
];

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
    // A rail of a split route ends in its side: "borrow:weth:debt".
    const side = rest.length > 2 && SIDES.has(rest[rest.length - 1]) ? rest[rest.length - 1] : null;
    const head = side ? rest.slice(0, -1) : rest;
    const [route, band] = [head.slice(0, -1).join(":"), head[head.length - 1]];
    const r = bandOf(band)?.routes.find((x) => x.kind === route);
    if (!r?.used || r.counted === "not-counted") return null;
    if (side && r.assets && !r.assets[side as keyof typeof r.assets]?.length) return null;
    return id;
  }
  if (kind === "hit") {
    const [actor, band] = rest;
    return bandOf(band)?.acts?.some((a) => a.actor === actor) ? id : null;
  }
  if (kind === "setting") {
    const [slot, band] = rest;
    return settingsAt(bandOf(band), slot).length ? id : null;
  }
  if (kind === "service") {
    const [svc, band] = rest;
    return bandOf(band)?.services?.some((x) => x.kind === svc && x.used) ? id : null;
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

/** A service line's sheet title: a station's settings line named for the
 *  settings changed there ("E-Mode and collateral switch"), a dedicated
 *  line by its name; undefined for any other line. */
export function railShapeTitle(facts: RailShapeFacts, view: RailOneMapView, sel: string): string | undefined {
  const [kind, ...rest] = sel.split(":");
  if (kind === "setting") {
    const band = facts.sections.flatMap((s) => s.bands).find((b) => b.key === rest[1]);
    const names = settingsAt(band, rest[0]);
    const lower = (w: string) => (/^.[a-z]/.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w);
    const words = names.map((w, i) => (i ? lower(w) : w));
    return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
  }
  if (kind === "service") return view.lanes.find((l) => l.select === sel)?.label || undefined;
  return undefined;
}

/** A part's one line in its tooltip (standard section 3): what it is, and
 *  whether this wallet used it. */
export function railShapeTipLine(facts: RailShapeFacts, view: RailOneMapView, sel: string): string {
  const [kind, ...rest] = sel.split(":");
  const used = railShapeTimelineBox(facts, sel) != null;
  const dotted = [...view.tracks, ...view.lanes].some((l) => l.select === sel && "dotted" in l && l.dotted);
  if (dotted) return "Rails cannot see what moves here.";
  if (sel === "holder") return "This wallet.";
  if (kind === "route") {
    const side = SIDES.has(rest[rest.length - 1]) ? rest[rest.length - 1] : null;
    if (side) return used ? `The ${side} side of this route, used by this wallet.` : `The ${side} side of this route.`;
    return used ? "A route this wallet used." : "A route this wallet never used.";
  }
  if (kind === "setting") return used ? "Settings this wallet changed here." : "No setting changed here.";
  if (kind === "service")
    return used ? "A service line value passed along for this wallet." : "A service line, unused.";
  if (kind === "hit") return "Another address acted on this wallet's position.";
  if (kind === "party") return view.parties.find((p) => `party:${p.id}` === sel)?.does ?? "A third party with a say.";
  if (kind === "station")
    return rest[0] === "trunk" ? "Shared by every band on the map." : "A station of the protocol's.";
  return "Value the protocol moves on its own.";
}
