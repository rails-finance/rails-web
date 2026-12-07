// Building a rail map's model, shared by every family (ui-jobs 938, 875):
// one route's record from the transactions a family counted on it (its
// state and words from the one route-state rule, decision.ts), the sums of
// its amounts each way with their receipts, and the state a drawn stretch
// takes. A family reads its answer's rows into hits; this turns hits into
// the model's routes. Pure, and imports nothing through `@/`.

import type { MapAmount, MapReceipt } from "../protocol-map/types";
import {
  railDecide,
  railIdleState,
  railBestState,
  railMarksOf,
  railTxWords,
  railWords,
  type RailRules,
} from "./decision";
import type {
  RailColour,
  RailFlow,
  RailGap,
  RailLink,
  RailMark,
  RailMarkKind,
  RailModel,
  RailRoute,
  RailRouteState,
  RailSection,
  RailStateSource,
  RailViewFacts,
  RailWay,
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
  /** "none": the answer records no direction (Aave V3's liquidation legs,
   *  ui-jobs 963); its row draws a plain dot, "Direction not recorded". */
  way: "to" | "from" | "none";
  token: RailToken;
  raw: bigint;
  field: string;
  /** The way of the action that moved it, where the family knows it (a
   *  Polaris curve buy's WETH out and pETH back are both a "to" action). */
  act?: RailWay;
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
): RailFlow[] {
  const out: RailFlow[] = [];
  for (const way of ["to", "from", "none"] as const) {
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
    const words = way === "to" ? `to ${place}` : way === "from" ? `from ${place}` : `at ${place}`;
    out.push({
      words,
      ...(way === "none" ? {} : { way }),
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
  /** The ways each transaction moved value on the route, where its rows
   *  say (ui-jobs 960); a transaction absent or with none draws no way. */
  ways?: Map<string, Set<RailWay>>;
  /** Each transaction's action on the route, where the family names one
   *  (Liquity V2, ui-jobs 961): the transaction goes whole under its
   *  action's section, and its way is the action's. */
  acts?: Map<string, RailAct>;
}

/** A transaction's action on a route (ui-jobs 961): its section's key and
 *  head ("Trove opens"), its way (null where the action has no fixed way,
 *  a Trove adjustment) and its section's place in the pop-up. */
export interface RailAct {
  key: string;
  head: string;
  way: RailWay | null;
  rank: number;
  /** How the marker's accessible name counts it where it has no way
   *  ("1 Trove adjustment", "8 Trove adjustments"); unset for an action
   *  not recorded. */
  words?: { one: string; many: string };
}

/** The marker one transaction counts under, from the ways its rows moved
 *  value on the route. */
export function railTxMarkKind(w: ReadonlySet<RailWay> | undefined): Exclude<RailMarkKind, "router"> {
  if (!w || w.size === 0) return "dot";
  if (w.size === 2) return "both";
  return w.has("to") ? "to" : "from";
}

/** A pop-up section's head in words, where the family gives none. */
const SECTION_HEAD: Record<RailSection["kind"], (place: string) => string> = {
  to: (place) => `To ${place}`,
  from: (place) => `From ${place}`,
  dot: () => "Direction not recorded",
};

/** A route's pop-up sections (ui-jobs 960, 961): one per named action
 *  where the family gives them (`acts`); else to, from and no way, each
 *  with what its transactions sent and received, so a swap's two legs stay
 *  together. There, a transaction whose legs still carry two ways counts in
 *  To and in From, each leg under its action's way (`act`, else its own). */
export function railSections(
  hits: RailRouteHits,
  place: string,
  flows: (hits: RailRouteHits) => RailFlow[],
  heads: Partial<Record<RailSection["kind"], string>> = {},
): RailSection[] {
  if (hits.acts) return railActSections(hits, hits.acts, flows);
  const wayOf = (l: RailLeg) => l.act ?? l.way;
  const kindOf = new Map(hits.txs.map((tx) => [tx, railTxMarkKind(hits.ways?.get(tx))] as const));
  return (["to", "from", "dot"] as const).flatMap((kind) => {
    const txs = hits.txs.filter((tx) => kindOf.get(tx) === kind || (kind !== "dot" && kindOf.get(tx) === "both"));
    if (txs.length === 0) return [];
    const own = new Set(txs);
    return [
      {
        kind,
        n: txs.length,
        head: heads[kind] ?? SECTION_HEAD[kind](place),
        flows: flows({
          ...hits,
          txs,
          zapTxs: new Set([...hits.zapTxs].filter((t) => own.has(t))),
          legs: hits.legs.filter((l) => own.has(l.tx) && (kindOf.get(l.tx) !== "both" || wayOf(l.leg) === kind)),
        }),
      },
    ];
  });
}

/** A route's sections by named action (ui-jobs 961): one per action, in
 *  its rank's order, each holding its transactions whole, all their legs. */
function railActSections(
  hits: RailRouteHits,
  acts: ReadonlyMap<string, RailAct>,
  flows: (hits: RailRouteHits) => RailFlow[],
): RailSection[] {
  const groups = new Map<string, { act: RailAct; txs: string[] }>();
  for (const tx of hits.txs) {
    const act = acts.get(tx) ?? { key: "none", head: SECTION_HEAD.dot(""), way: null, rank: Infinity };
    const g = groups.get(act.key) ?? { act, txs: [] };
    g.txs.push(tx);
    groups.set(act.key, g);
  }
  return [...groups.values()]
    .sort((a, b) => a.act.rank - b.act.rank)
    .map(({ act, txs }) => {
      const own = new Set(txs);
      return {
        kind: act.way ?? "dot",
        n: txs.length,
        head: act.head,
        flows: flows({
          ...hits,
          txs,
          zapTxs: new Set([...hits.zapTxs].filter((t) => own.has(t))),
          legs: hits.legs.filter((l) => own.has(l.tx)),
        }),
      };
    });
}

/** A route's markers (ui-jobs 960): its transactions by way, from, both
 *  ways and to, then those whose rows carry no way, then its router's
 *  share where `via` names the family's second way in. */
export function railMarks(
  txs: readonly string[],
  ways: ReadonlyMap<string, ReadonlySet<RailWay>> | undefined,
  zap: number,
  via: string | null,
  acts?: ReadonlyMap<string, RailAct>,
): RailMark[] {
  const n = { from: 0, both: 0, to: 0, dot: 0 };
  // A no-way transaction whose action has words counts under them.
  const named = new Map<string, { words: { one: string; many: string }; n: number }>();
  for (const tx of txs) {
    const kind = railTxMarkKind(ways?.get(tx));
    const words = kind === "dot" ? acts?.get(tx)?.words : undefined;
    if (words) named.set(words.many, { words, n: (named.get(words.many)?.n ?? 0) + 1 });
    else n[kind]++;
  }
  const out: RailMark[] = (["from", "both", "to"] as const)
    .filter((k) => n[k] > 0)
    .map((kind) => ({ kind, n: n[kind] }));
  for (const { words, n: k } of named.values()) out.push({ kind: "dot", n: k, words });
  if (n.dot > 0) out.push({ kind: "dot", n: n.dot });
  if (via && zap > 0) out.push({ kind: "router", n: zap, via, ...(zap === txs.length ? { all: true } : {}) });
  return out;
}

/** One route's record: its state and words from the one rule, its count and markers,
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
  /** The family's second way in for this route ("Swap router"), or null. */
  via: string | null;
  /** Its far end in words ("the bonding curve"). */
  place: string;
  /** Its pop-up sections' heads where the family words them its own way
   *  ("Swaps that minted GOLDp"). */
  heads?: Partial<Record<RailSection["kind"], string>>;
  flows: (hits: RailRouteHits) => RailRoute["flows"];
  places: RailLink[];
  timelineHref: ((id: string) => string) | null;
}): RailRoute {
  const { rules, id, kind, market, hits: e, facts } = args;
  const txs = e?.txs ?? [];
  const n = txs.length;
  const zap = e?.zapTxs.size ?? 0;
  const decision = railDecide(rules, kind, n, facts);
  const count = n > 0 ? railCountWords(n, zap, args.via) : null;
  const words = railWords(rules, kind, decision, facts, count, args.partial, args.gap);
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
    count,
    marks: n > 0 && decision.state !== "not-counted" ? railMarks(txs, e?.ways, zap, args.via, e?.acts) : [],
    place: args.place,
    blind: decision.blind,
    status: words.status,
    flows: e ? args.flows(e) : [],
    sections: e && n > 0 && decision.state !== "not-counted" ? railSections(e, args.place, args.flows, args.heads) : [],
    notes: words.note ? [words.note] : [],
    places: args.places,
    timelineHref: n > 0 && !facts.one && args.timelineHref ? args.timelineHref(id) : null,
  };
}

/** A route's count in words, for its pop-up and the words a reader hears:
 *  "3 transactions", with the share through the family's second way in
 *  (`via`, "Swap router") where it has one: "1 transaction, via Swap
 *  router", "4 transactions, all via Swap router", "4 transactions, 1 via
 *  Swap router". */
export function railCountWords(n: number, zap: number, via: string | null): string {
  const head = railTxWords(n);
  if (!via || zap === 0) return head;
  if (zap === n) return `${head}, ${n === 1 ? "" : "all "}via ${via}`;
  return `${head}, ${zap.toLocaleString("en-US")} via ${via}`;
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
 *  rows drawn. The overview gathers them into one stub (ui-jobs 948), but
 *  for a group that keeps open (ui-jobs 963). */
export function railGatheredGroups(
  model: { routes: Record<string, Pick<RailRoute, "state">> },
  groups: readonly { key: string; keepsOpen?: boolean }[],
  groupRoutes: readonly string[],
): string[] {
  return groups
    .filter((g) => !g.keepsOpen && !groupRoutes.some((k) => model.routes[`${k}:${g.key}`]?.state === "used"))
    .map((g) => g.key);
}

/** A view state's third parties from the model (decision 0075): the groups
 *  with a footpath, each one's name, the footpaths by id, and whether the
 *  model is one transaction's. */
export function railFootpathStateOf(model: {
  footpaths?: readonly { id: string; market: string | null; name: string }[];
  tx?: unknown;
}): Pick<RailViewState, "footpaths" | "footpathNames" | "footpathIds" | "one"> {
  const fs = model.footpaths ?? [];
  return {
    footpaths: fs.flatMap((f) => (f.market ? [f.market] : [])),
    footpathNames: Object.fromEntries(fs.flatMap((f) => (f.market ? [[f.market, f.name]] : []))),
    footpathIds: fs.map((f) => f.id),
    one: model.tx != null,
  };
}

/** What the overview is drawn for: the gathered groups, whether the reader
 *  opened them, and each route's markers from the one rule. `open`: every
 *  stub opened or none, or the keys of the stubs the reader opened
 *  (`railStubKey`: a zone's, "" for a view's one stub; ui-jobs 963). */
export function railViewStateOf(
  model: { routes: Record<string, Pick<RailRoute, "id" | "state" | "marks">> },
  groups: readonly { key: string; keepsOpen?: boolean }[],
  groupRoutes: readonly string[],
  open: boolean | readonly string[],
): RailViewState {
  return {
    gathered: railGatheredGroups(model, groups, groupRoutes),
    // The keys go whole into `openZones`: "" opens a zoneless view's stub.
    ...(typeof open === "boolean" ? { open } : { open: open.includes(""), openZones: [...open] }),
    marks: Object.fromEntries(Object.values(model.routes).map((r) => [r.id, railMarksOf(r)])),
  };
}

/** The stations a flow starts and ends at: each end point's nearest
 *  station within a few units of its box (a dot's ring, a pill's outline).
 *  A flow leaving the view (to an edge tag) has no station at that end. */
export function railLaneEnds(
  lane: { points: readonly (readonly [number, number])[] },
  stations: readonly { id: string; at: readonly [number, number]; shape: "dot" | "pill" | "arrow"; w?: number }[],
): string[] {
  const ends = [lane.points[0], lane.points[lane.points.length - 1]].filter(Boolean);
  const out: string[] = [];
  for (const [x, y] of ends) {
    let best: { id: string; d: number } | null = null;
    for (const s of stations) {
      const [hw, hh] = s.shape === "pill" ? [(s.w ?? 100) / 2, 14] : [9, 9];
      const dx = Math.max(0, Math.abs(x - s.at[0]) - hw);
      const dy = Math.max(0, Math.abs(y - s.at[1]) - hh);
      const d = Math.hypot(dx, dy);
      if (d <= 12 && (!best || d < best.d)) best = { id: s.id, d };
    }
    if (best && !out.includes(best.id)) out.push(best.id);
  }
  return out;
}

/** The middle of a flow's longest stretch, where its count of another
 *  address's actions draws unless the layout places it (`hitAt`). */
export function railLaneMiddle(points: readonly (readonly [number, number])[]): [number, number] {
  let best: [number, number] = [points[0]?.[0] ?? 0, points[0]?.[1] ?? 0];
  let len = -1;
  for (let i = 0; i + 1 < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i], points[i + 1]];
    const d = Math.hypot(bx - ax, by - ay);
    if (d > len) [len, best] = [d, [(ax + bx) / 2, (ay + by) / 2]];
  }
  return best;
}

/** How a station draws (ui-jobs 957): `used` where a route of the
 *  address's it serves was used; `idle` where every route it serves is
 *  untouched, whatever the flows reaching it (Miles, 3 Dec 2026); `plain`
 *  otherwise (a station on a not-counted line, a faded one on one
 *  transaction's map, or one no route serves), drawn as before ui-jobs 957.
 *  `routeState` gives a route's drawn state, undefined where the model has
 *  no record of it. */
export type RailStationLook = "used" | "idle" | "plain";
export function railStationLook(
  id: string,
  routeStations: Record<string, readonly string[]>,
  routeState: (route: string) => RailRouteState | undefined,
): RailStationLook {
  const states = Object.entries(routeStations)
    .filter(([, ss]) => ss.includes(id))
    .map(([r]) => routeState(r));
  if (states.includes("used")) return "used";
  return states.length > 0 && states.every((s) => s === "untouched") ? "idle" : "plain";
}

/** The one control that reaches a route's state from the keyboard (ui-jobs
 *  957, 961; a line's stretch takes no press): its count where the view
 *  draws one, which opens the route's pop-up; on a transaction's map, the
 *  label of its leg from the router (`leg`), where its route stays under the
 *  sheet; else its first station, whose pop-up describes the station and
 *  says the route's state in one line. Null where the route has none of
 *  these. */
export type RailRouteOpener = { kind: "count" } | { kind: "leg" } | { kind: "station"; id: string };
export function railRouteOpener(args: {
  count: boolean;
  leg: boolean;
  stations: readonly string[];
}): RailRouteOpener | null {
  if (args.count) return { kind: "count" };
  if (args.leg) return { kind: "leg" };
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
