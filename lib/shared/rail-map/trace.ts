// What a hover or keyboard focus traces on the rail map (ui-jobs 958): after
// a short pause on a control, what it belongs to stays lit and the rest of
// the map dims. A route's pill or name lights its route: every stretch of
// its line, its group's bundle stretch on the overview, its stations. A
// station lights every route that reaches it and every flow that ends at
// it, with their stations. A flow's label lights that flow end to end: each
// stretch with its id and each unlabelled stub hanging off it, with the
// stations at their ends. The parked router lights the routes it carried
// this address's transactions to, with their stations. One transaction's
// map, drawn under its sheet, traces nothing. Pure, and imports nothing
// through `@/`.

import { railLaneEnds } from "./build";
import type { Pt } from "./types";

/** A control's trace: `route:<id>`, `station:<id>`, `lane:<id>` or `router`. */
export type RailTraceKey = string;

export interface RailTrace {
  /** The routes lit, by route id. */
  routes: Set<string>;
  /** The stretches lit, by their track route. */
  tracks: Set<string>;
  /** The flows lit, by lane id. */
  lanes: Set<string>;
  stations: Set<string>;
  /** The edge tags where a lit flow leaves the view. */
  tags: Set<string>;
  router: boolean;
}

/** The pause before a hover or focus traces, in ms. */
export const RAIL_TRACE_DELAY = 100;

type LaneLike = { id: string; label: string; points: readonly (readonly [number, number])[] };
type StationLike = { id: string; at: Pt; shape: "dot" | "pill"; w?: number };

/** Whether `p` lies on the polyline `pts`, within half a unit. */
function onPath(p: readonly [number, number], pts: readonly (readonly [number, number])[]): boolean {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const [dx, dy] = [bx - ax, by - ay];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2));
    if (Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy)) <= 0.5) return true;
  }
  return false;
}

/** Each unlabelled flow's parent: the flow whose path its first point
 *  starts on (a stub off a trunk: "lowest rate first" into each branch's
 *  Troves, "rewards to CDPs" into each market's CDPs). */
function railLaneParents(lanes: readonly LaneLike[]): Map<string, string> {
  const labelled = new Set(lanes.filter((l) => l.label !== "").map((l) => l.id));
  const out = new Map<string, string>();
  for (const l of lanes) {
    if (labelled.has(l.id) || out.has(l.id) || l.points.length === 0) continue;
    const parent = lanes.find((p) => p.id !== l.id && onPath(l.points[0], p.points));
    if (parent) out.set(l.id, parent.id);
  }
  return out;
}

/** What `key` traces, or null where nothing traces (one transaction's map
 *  under its sheet, or a key the view does not hold). `routeOf` gives a
 *  stretch's route, null for a group's bundle stretch; `groupOf` a
 *  stretch's group, its own for a bundle stretch. */
export function railTraceOf(
  key: RailTraceKey | null,
  args: {
    sheet: boolean;
    tracks: readonly { route: string }[];
    lanes: readonly LaneLike[];
    stations: readonly StationLike[];
    tags: readonly { id: string; at: Pt; w: number }[];
    routeStations: Record<string, readonly string[]>;
    routeOf: (trackRoute: string) => string | null;
    groupOf: (trackRoute: string) => string | null;
    /** The routes the router carried this address's transactions to. */
    routerRoutes: readonly string[];
  },
): RailTrace | null {
  if (key == null || args.sheet) return null;
  const [kind, ...rest] = key.split(":");
  const id = rest.join(":");
  const routes = new Set<string>();
  const lanes = new Set<string>();
  const stations = new Set<string>();
  const parents = railLaneParents(args.lanes);
  const endsOf = (laneId: string) =>
    args.lanes.filter((l) => l.id === laneId).flatMap((l) => railLaneEnds(l, args.stations));
  /** A flow and the trunks it hangs off. */
  const liftUp = (laneId: string) => {
    for (let at: string | undefined = laneId; at != null && !lanes.has(at); at = parents.get(at)) lanes.add(at);
  };

  if (kind === "route") {
    if (!args.tracks.some((t) => args.routeOf(t.route) === id)) return null;
    routes.add(id);
  } else if (kind === "station") {
    if (!args.stations.some((s) => s.id === id)) return null;
    stations.add(id);
    for (const [r, ss] of Object.entries(args.routeStations)) if (ss.includes(id)) routes.add(r);
    for (const l of args.lanes) if (railLaneEnds(l, args.stations).includes(id)) liftUp(l.id);
  } else if (kind === "lane") {
    if (!args.lanes.some((l) => l.id === id)) return null;
    // The flow and every stub hanging off it, however deep.
    lanes.add(id);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [child, parent] of parents)
        if (lanes.has(parent) && !lanes.has(child)) {
          lanes.add(child);
          grew = true;
        }
    }
  } else if (kind === "router") {
    for (const r of args.routerRoutes) routes.add(r);
  } else return null;

  for (const r of routes) for (const s of args.routeStations[r] ?? []) stations.add(s);
  for (const l of lanes) for (const s of endsOf(l)) stations.add(s);
  const tracks = new Set(
    args.tracks
      .filter((t) => {
        const r = args.routeOf(t.route);
        return r != null && routes.has(r);
      })
      .map((t) => t.route),
  );
  // A lit route's group lights its bundle stretch from the loop.
  const groups = new Set([...tracks].map((t) => args.groupOf(t)).filter((g): g is string => g != null));
  for (const t of args.tracks)
    if (args.routeOf(t.route) == null && groups.has(args.groupOf(t.route) ?? "")) tracks.add(t.route);
  // A tag 22 high, an end within a few units of its box.
  const ends = args.lanes.filter((l) => lanes.has(l.id)).flatMap((l) => [l.points[0], l.points[l.points.length - 1]]);
  const tags = new Set(
    args.tags
      .filter((t) =>
        ends.some(
          (p) => p && p[0] >= t.at[0] - 6 && p[0] <= t.at[0] + t.w + 6 && p[1] >= t.at[1] - 6 && p[1] <= t.at[1] + 28,
        ),
      )
      .map((t) => t.id),
  );
  return { routes, tracks, lanes, stations, tags, router: kind === "router" };
}
