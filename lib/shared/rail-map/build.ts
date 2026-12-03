// Building a rail map's model, shared by every family (ui-jobs 938, 875):
// one route's record from the transactions a family counted on it (its
// state and words from the one route-state rule, decision.ts), the sums of
// its amounts each way with their receipts, and the state a drawn stretch
// takes. A family reads its answer's rows into hits; this turns hits into
// the model's routes. Pure, and imports nothing through `@/`.

import type { MapAmount, MapReceipt } from "../protocol-map/types";
import { railDecide, railIdleState, railBestState, railPillOrChip, railWords, type RailRules } from "./decision";
import type {
  RailColour,
  RailGap,
  RailLink,
  RailModel,
  RailRoute,
  RailRouteState,
  RailStateSource,
  RailViewFacts,
  RailWholeModel,
  RailViewState,
} from "./types";

const ZERO = BigInt(0);

/** A token as a leg names it. */
export interface RailToken {
  symbol: string;
  address?: string;
  /** Its decimals; 18 where absent. */
  decimals?: number;
}

/** One leg a row put on a route: its way, token and amount. `field` names
 *  the answer's field it came from, for its receipt. */
export interface RailLeg {
  way: "to" | "from";
  token: RailToken;
  raw: bigint;
  field: string;
}

/** A leg sum's figure as the family's event panel writes it, from the raw
 *  sum, its token and the answer's fields it came from. */
export type RailAmountText = (raw: bigint, token: RailToken, fields: string[]) => string;

/** The sums each way of a route's legs, with their receipts. `place` is
 *  the route's far end in words ("the bonding curve"); `via` the answer's
 *  route, as receipts name it; `text` writes each sum's figure. */
export function railFlowsOf(
  name: string,
  place: string,
  legs: { leg: RailLeg; tx: string }[],
  via: string,
  block: string | null,
  one: boolean,
  text: RailAmountText,
): { words: string; amounts: MapAmount[] }[] {
  const out: { words: string; amounts: MapAmount[] }[] = [];
  for (const way of ["to", "from"] as const) {
    const sums = new Map<string, { token: RailToken; raw: bigint; txs: Set<string>; fields: Set<string> }>();
    for (const { leg, tx } of legs) {
      if (leg.way !== way || leg.raw <= ZERO) continue;
      const k = leg.token.address ?? leg.token.symbol;
      const s = sums.get(k) ?? { token: leg.token, raw: ZERO, txs: new Set<string>(), fields: new Set<string>() };
      s.raw += leg.raw;
      s.txs.add(tx);
      s.fields.add(leg.field);
      sums.set(k, s);
    }
    if (sums.size === 0) continue;
    const words = way === "to" ? `to ${place}` : `from ${place}`;
    out.push({
      words,
      amounts: [...sums.values()].map((s) => {
        const n = s.txs.size;
        const receipt: MapReceipt = {
          summary: one
            ? `${name}, ${words} — the ${s.token.symbol} this transaction moved on this route.`
            : `${name}, ${words} — the ${s.token.symbol} this address’s transactions moved on this route, summed over ${n} ${n === 1 ? "transaction" : "transactions"}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${via} · ${[...s.fields].join(" or ")}`,
          formula: `Σ ${[...s.fields][0].replace(" · ", ".")} over these transactions`,
          rows: n,
          ...(block ? { source: { block } } : {}),
        };
        return {
          asset: s.token.symbol,
          ...(s.token.address ? { address: s.token.address } : {}),
          raw: s.raw.toString(),
          decimals: s.token.decimals ?? 18,
          text: text(s.raw, s.token, [...s.fields]),
          receipt,
        };
      }),
    });
  }
  return out;
}

/** What a family counted on one route over the rows drawn. */
export interface RailRouteHits {
  txs: string[];
  /** Transactions through the family's second way in. */
  zapTxs: Set<string>;
  legs: { leg: RailLeg; tx: string }[];
}

/** One route's record: its state and words from the one rule, its pill,
 *  flows and the account timeline's filter. Places and notes the family
 *  fills after. */
export function railRouteOf<V extends RailViewFacts>(args: {
  rules: RailRules<V>;
  id: string;
  kind: string;
  market: string | null;
  name: string;
  colour: RailColour;
  hits: RailRouteHits | undefined;
  facts: V;
  partial: { read: number } | null;
  gap: RailGap | null;
  pillText: (kind: string, n: number, zap: number) => string;
  flows: (hits: RailRouteHits) => RailRoute["flows"];
  places: RailLink[];
  timelineHref: ((id: string) => string) | null;
}): RailRoute {
  const { rules, id, kind, market, hits: e, facts } = args;
  const txs = e?.txs ?? [];
  const n = txs.length;
  const zap = e?.zapTxs.size ?? 0;
  const decision = railDecide(rules, kind, n, facts);
  const pill = n > 0 ? args.pillText(kind, n, zap) : null;
  const words = railWords(rules, kind, decision, facts, pill, args.partial, args.gap);
  return {
    id,
    kind,
    market,
    name: args.name,
    colour: args.colour,
    state: decision.state,
    txs,
    zap,
    direct: n - zap,
    pill,
    blind: decision.blind,
    status: words.status,
    flows: e ? args.flows(e) : [],
    notes: words.note ? [words.note] : [],
    places: args.places,
    timelineHref: n > 0 && !facts.one && args.timelineHref ? args.timelineHref(id) : null,
  };
}

/** A count's pill: "3 tx", with the family's suffix for transactions
 *  through its second way in ("· via Swap router", "· 1 via Swap router")
 *  where `via` is given, and `direct` where none came that way and the
 *  family says so. */
export function railCountPill(n: number, zap: number, via: { label: string; direct?: string } | null): string {
  const head = `${n.toLocaleString("en-US")} tx`;
  if (!via) return head;
  if (zap === n) return `${head} · ${via.label}`;
  if (zap === 0) return via.direct ? `${head} · ${via.direct}` : head;
  return `${head} · ${zap.toLocaleString("en-US")} ${via.label}`;
}

/** The state a drawn stretch takes from its route's decision: a group's
 *  stretch on the overview (`<prefix><group>`) the best of its routes; any
 *  other stretch its route's, after the family's own hook (`own`). */
export function railTrackStateOf(
  model: RailStateSource,
  trackRoute: string,
  groupPrefix: string,
  groupRoutes: readonly string[],
  own?: (idle: RailRouteState) => RailRouteState | undefined,
): RailRouteState {
  const idle = railIdleState(model);
  if (trackRoute.startsWith(groupPrefix)) {
    const m = trackRoute.slice(groupPrefix.length);
    return railBestState(groupRoutes.map((k) => model.routes[`${k}:${m}`]?.state ?? idle));
  }
  const mine = own?.(idle);
  if (mine) return mine;
  const r = model.routes[trackRoute];
  if (!r) return idle;
  return r.state;
}

/** A row's block time (unix seconds) from a timestamp field. */
export const railTimeOf = (raw: string | number | null | undefined): number | null => {
  const t = Number(raw);
  return raw != null && Number.isFinite(t) && t > 0 ? t : null;
};

/** The groups with no counted use: none of their routes is used in the
 *  rows drawn. The overview gathers them into one stub (ui-jobs 948). */
export function railGatheredGroups(
  model: { routes: Record<string, Pick<RailRoute, "state">> },
  groups: readonly { key: string }[],
  groupRoutes: readonly string[],
): string[] {
  return groups
    .filter((g) => !groupRoutes.some((k) => model.routes[`${k}:${g.key}`]?.state === "used"))
    .map((g) => g.key);
}

/** What the overview is drawn for: the gathered groups, whether the reader
 *  opened them, and each route's pill text from the one rule. */
export function railViewStateOf(
  model: Pick<RailModel, "routes">,
  groups: readonly { key: string }[],
  groupRoutes: readonly string[],
  open: boolean,
): RailViewState {
  return {
    gathered: railGatheredGroups(model, groups, groupRoutes),
    open,
    pills: Object.fromEntries(Object.values(model.routes).map((r) => [r.id, railPillOrChip(r)])),
  };
}

/** The stations a flow starts and ends at: each end point's nearest
 *  station within a few units of its box (a dot's ring, a pill's outline).
 *  A flow leaving the view (to an edge tag) has no station at that end. */
export function railLaneEnds(
  lane: { points: readonly (readonly [number, number])[] },
  stations: readonly { id: string; at: readonly [number, number]; shape: "dot" | "pill"; w?: number }[],
): string[] {
  const ends = [lane.points[0], lane.points[lane.points.length - 1]].filter(Boolean);
  const out: string[] = [];
  for (const [x, y] of ends) {
    let best: { id: string; d: number } | null = null;
    for (const s of stations) {
      const [hw, hh] = s.shape === "dot" ? [9, 9] : [(s.w ?? 100) / 2, 14];
      const dx = Math.max(0, Math.abs(x - s.at[0]) - hw);
      const dy = Math.max(0, Math.abs(y - s.at[1]) - hh);
      const d = Math.hypot(dx, dy);
      if (d <= 12 && (!best || d < best.d)) best = { id: s.id, d };
    }
    if (best && !out.includes(best.id)) out.push(best.id);
  }
  return out;
}

/** How a station draws (ui-jobs 957): `used` where a route it serves was
 *  used; `idle` where every route it serves is untouched and no flow ending
 *  at it was touched or goes uncounted; `plain` otherwise (a station on a
 *  not-counted line, a faded one on one transaction's map, one a touched
 *  flow reaches, or one no route serves), drawn as before ui-jobs 957.
 *  `routeState` gives a route's drawn state, undefined where the model has
 *  no record of it; `laneTouches` the `touched` of each flow ending at it. */
export type RailStationLook = "used" | "idle" | "plain";
export function railStationLook(
  id: string,
  routeStations: Record<string, readonly string[]>,
  routeState: (route: string) => RailRouteState | undefined,
  laneTouches: readonly (boolean | null)[],
): RailStationLook {
  const states = Object.entries(routeStations)
    .filter(([, ss]) => ss.includes(id))
    .map(([r]) => routeState(r));
  if (states.includes("used")) return "used";
  const idle = states.length > 0 && states.every((s) => s === "untouched") && laneTouches.every((t) => t === false);
  return idle ? "idle" : "plain";
}

/** The one control that opens a route's pop-up from the keyboard (ui-jobs
 *  957; a line's stretch takes no press): its pill where the view draws
 *  one, else its name over the line, else its first station, whose pop-up
 *  then carries the route's. Null where the route has none of these. */
export type RailRouteOpener = { kind: "pill" } | { kind: "name" } | { kind: "station"; id: string };
export function railRouteOpener(args: {
  pill: boolean;
  named: boolean;
  stations: readonly string[];
}): RailRouteOpener | null {
  if (args.pill) return { kind: "pill" };
  if (args.named) return { kind: "name" };
  return args.stations.length > 0 ? { kind: "station", id: args.stations[0] } : null;
}

/** What draws above the sheet on one transaction's map (ui-jobs 954): the
 *  stretches of the routes the transaction used, the flows it moved value
 *  along and the stations its routes reach; a raised flow raises the
 *  stations at both its ends; with a route's pop-up open (`raised`), that
 *  route's stretches and stations too. `routeOf` gives a stretch's route,
 *  null for a group's bundle stretch. */
export function railAboveSheet<L extends { id: string }>(args: {
  tracks: readonly { route: string }[];
  lanes: readonly L[];
  stations: readonly { id: string }[];
  routeStations: Record<string, string[]>;
  trackUsed: (trackRoute: string) => boolean;
  laneMoved: (id: string) => boolean;
  laneEnds: (lane: L) => string[];
  stationUsed: (id: string) => boolean;
  routeOf: (trackRoute: string) => string | null;
  raised: string | null;
}): { tracks: Set<string>; lanes: Set<string>; stations: Set<string>; flowStations: Set<string> } {
  const { raised } = args;
  const raisedStations = raised ? (args.routeStations[raised] ?? []) : [];
  const lanes = args.lanes.filter((l) => args.laneMoved(l.id));
  const flowStations = new Set(lanes.flatMap((l) => args.laneEnds(l)));
  return {
    tracks: new Set(
      args.tracks
        .filter((t) => args.trackUsed(t.route) || (raised != null && args.routeOf(t.route) === raised))
        .map((t) => t.route),
    ),
    lanes: new Set(lanes.map((l) => l.id)),
    stations: new Set(
      args.stations
        .filter((s) => args.stationUsed(s.id) || raisedStations.includes(s.id) || flowStations.has(s.id))
        .map((s) => s.id),
    ),
    flowStations,
  };
}

/** The address's whole map slimmed to what the drawing under the sheet
 *  reads (ui-jobs 954). */
export function railWholeOf(m: Pick<RailModel, "routes" | "lanes" | "gap">): RailWholeModel {
  return {
    routes: Object.fromEntries(
      Object.entries(m.routes).map(([k, r]) => [k, { state: r.state, zap: r.zap, direct: r.direct }]),
    ),
    lanes: Object.fromEntries(Object.entries(m.lanes).map(([k, l]) => [k, { touched: l.touched }])),
    gap: m.gap,
    tx: null,
  };
}
