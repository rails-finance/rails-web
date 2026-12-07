// The CoW Protocol rail map's layout (ui-jobs 988): the shared grammar
// (lib/shared/rail-map/layout.ts) on one wallet's token groups, as data, as
// Compound V3's per-answer markets are (lib/compound-v3/rail-map-layout.ts).
// A group is the rail answer's token group ("ETH · WETH", a named token,
// "Other"), in a zone titled with its label, with a route per way its trades
// reached the wallet's list: the wallet's own orders, those Aave's adapter
// placed for it, and its ETH sells through the Eth-flow contract. Each route
// ends in its own station. The routes out stand on the left (decisions/0075):
// ETH sells whose bought tokens went to another address (an arrow: value
// leaving to another address, read from the order's placement), the wallet's
// own orders to another address (an arrow, dotted: Rails does not count their
// receivers across a wallet), and Aave V4's swaps (a station, dotted: not
// paired to the wallet yet).
//
// A group's map: the group's routes from the arc to their stations, one row
// each. Pure, and imports nothing through `@/`.

import type { Pt, RailStation, RailView, RailViewState } from "../shared/rail-map/types";
import { RAIL_VIEW_STATE_NONE, railGroupLeft, railOverview } from "../shared/rail-map/layout";
import type { CowRailRoute } from "./rail";

/** A token group as the map names it: its key (`?group=`, the answer's group id), its label and its routes, in the
 *  map's order. */
export interface CowRailMapGroup {
  key: string;
  label: string;
  routes: CowRailRoute[];
}

/** A route's name over its line. */
export const COW_ROUTE_NAMES: Record<CowRailRoute, string> = {
  direct: "This wallet’s orders",
  aave_adapter: "Aave’s adapter",
  ethflow: "ETH sells",
};

/** The routes out to the left, top first. */
export const COW_OUTSIDE = [
  { route: "to-other-ethflow", name: "ETH sells to another address", leaves: true },
  { route: "to-other-direct", name: "Orders to another address", leaves: true },
  { route: "aave-v4", name: "Aave V4’s swaps", leaves: false },
] as const;

export type CowOutsideRoute = (typeof COW_OUTSIDE)[number]["route"];

/** A group's stretch on the overview is `groups:<key>`. */
export const COW_GROUP_TRACK = "groups:";

/** A group route's station: its id on the overview, its id on the group's map, and its name. */
export function cowStation(g: CowRailMapGroup, kind: CowRailRoute): { id: string; local: string; label: string } {
  const label =
    kind === "direct"
      ? `${g.label} trades`
      : kind === "aave_adapter"
        ? `${g.label} for Aave`
        : g.key === "eth"
          ? "ETH sells"
          : `${g.label} for ETH`;
  return { id: `${kind}:${g.key}`, local: kind, label };
}

function overviewView(groups: readonly CowRailMapGroup[], state: RailViewState): RailView {
  const by = (k: string) => groups.find((g) => g.key === k);
  const base = railOverview({
    groups: groups.map((g) => ({ key: g.key, short: g.label })),
    routes: [{ kind: "direct", name: COW_ROUTE_NAMES.direct }],
    routesOf: (k) => (by(k)?.routes ?? []).map((kind) => ({ kind, name: COW_ROUTE_NAMES[kind] })),
    station: (k, kind) => {
      const s = cowStation(by(k)!, kind as CowRailRoute);
      return { id: s.id, label: s.label };
    },
    noun: { one: "token group", many: "token groups" },
    state,
    loopX: 330,
    loopR: 110,
    loopTop: 99,
    top: 40,
    minStationX: 640,
    outside: COW_OUTSIDE,
    zones: groups.map((g) => ({ key: g.key, name: g.label, groups: [g.key], titled: true, keepCase: true })),
  });
  const outs = base.stations.filter((s) => COW_OUTSIDE.some((o) => o.route === s.id));
  const outBottom = Math.max(0, ...outs.map((s) => s.at[1])) + 22;
  const h = Math.max(base.bottom, outBottom) + 40;
  const c = base.loop.c;
  return {
    size: { w: base.stationEnd + 40, h },
    zones: base.zones,
    loop: {
      c,
      r: base.loop.r,
      dot: { at: [c[0], c[1] - 12], r: 18 },
      label: { text: ["This wallet"], at: [c[0], c[1] + 26] },
    },
    stations: base.stations,
    tracks: base.tracks,
    lanes: [],
    bundles: base.bundles,
    stub: null,
    stubs: base.stubs,
    tags: [],
    routeStations: base.routeStations,
  };
}

// ── A group's map, one template for every group ─────────────────────────────

const FIRST_Y = 110;
const ROW_STEP = 90;
const ST_X = 520;
const ST_W = 210;
const ZONE_TOP = 52;
const GROUP_W = 760;

/** The arc the wallet's routes leave from, wide enough for every row. */
function arcOf(lastY: number): { c: Pt; r: number; onArc: (y: number) => Pt } {
  const mid = Math.round((FIRST_Y + lastY) / 2);
  const r = Math.max(320, Math.round((lastY - FIRST_Y) / 2) + 110);
  const c: Pt = [70 - r, mid];
  return { c, r, onArc: (y) => [Math.round((c[0] + Math.sqrt(r ** 2 - (y - c[1]) ** 2)) * 10) / 10, y] };
}

function groupView(g: CowRailMapGroup): RailView {
  const left = ST_X - ST_W / 2;
  const rows = g.routes.map((kind, i) => ({ kind, y: FIRST_Y + i * ROW_STEP }));
  const lastY = rows.length ? rows[rows.length - 1].y : FIRST_Y;
  const zoneBottom = lastY + 50;
  const arc = arcOf(lastY);
  const at = railGroupLeft(
    left,
    rows.map((r) => COW_ROUTE_NAMES[r.kind]),
    Math.max(...rows.map((r) => arc.onArc(r.y)[0]), 0),
  );
  const stations: RailStation[] = rows.map((r) => {
    const s = cowStation(g, r.kind);
    return { id: s.local, at: [ST_X, r.y], shape: "pill", w: ST_W, label: s.label };
  });
  return {
    size: { w: GROUP_W, h: zoneBottom + 30 },
    zones: [{ id: "group", box: { x: at.edge, y: ZONE_TOP, w: GROUP_W - 40 - at.edge, h: zoneBottom - ZONE_TOP } }],
    loop: { c: arc.c, r: arc.r, label: { text: ["This", "wallet"], at: [6, arc.c[1]], anchor: "start" } },
    stations,
    footpaths: [],
    tracks: rows.map((r) => {
      const p = arc.onArc(r.y);
      return {
        route: `${r.kind}:${g.key}`,
        points: [p, [left - 2, r.y]],
        junction: p,
        pill: at.pill(r.y),
        name: at.name(COW_ROUTE_NAMES[r.kind], r.y),
      };
    }),
    lanes: [],
    bundles: [],
    stub: null,
    tags: [],
    routeStations: Object.fromEntries(rows.map((r) => [`${r.kind}:${g.key}`, [r.kind]])),
  };
}

/** The view for a group key, or the overview drawn for `state`. */
export function cowRailView(
  groups: readonly CowRailMapGroup[],
  group: string | null,
  state: RailViewState = RAIL_VIEW_STATE_NONE,
): RailView {
  const g = group ? groups.find((x) => x.key === group) : undefined;
  return g ? groupView(g) : overviewView(groups, state);
}
