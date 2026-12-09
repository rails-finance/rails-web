// The Compound V3 one map's band model (ui-jobs 998), the Aave V3 band
// builder's counterpart (lib/aave-v3/rail-one-map.ts), drawn by the shared
// one map (lib/shared/rail-map/one-map.ts) on Ethereum, Base and Arbitrum.
// Under the chain's heading, a band per Comet the address used: the base
// token's icon and the Comet's name, an empty pink ring after it for the
// manager Rails does not store, "<BASE> market" and the reserves against
// their target on a line under it; Supply and Debt as two-node stations, the
// address's Supply in blue and Borrow in green; a station per collateral
// asset the address used, in blue; Transferred inside the band in the
// address's colour; the Comet's loop in service grey (lent out, interest to
// a split, the supply rate back to Supply, the spread on to the band's
// Reserves). An absorb is cased in the liquidation tone from Debt and each
// seized collateral into Reserves, where it stops: no assets pass to or from
// the absorber (Miles, 9 Dec 2026). A thin link joins the Absorbers' trunk,
// drawn once on the right, to the act's △ on the band. The Comets never used share one
// greyed band. Rewards are dotted from each band's Supply to a Rewards
// station at the foot. Left: Withdrawn to another address, an arrow out.
// Agreed with Miles on 9 Dec 2026 (rails-ops TO-DO-ui-jobs.md 998: Q1 a
// Transferred station in its band, Q2 the manager's ring, Q3 buyers and
// governance's reserve withdrawals off the map); decision 0075 for the line
// patterns and the timelines. Pure, and imports nothing through `@/`.

import type { Pt, RailFlow, RailGap, RailModel, RailRouteState, RailZone } from "../shared/rail-map/types";
import { railStrands } from "../shared/rail-map/layout";
import type {
  RailOneBand,
  RailOneCount,
  RailOneLane,
  RailOneLook,
  RailOneMapView,
  RailOneStation,
  RailOneText,
  RailOneTrigger,
  RailOneTrack,
} from "../shared/rail-map/one-map";
import {
  railOneFan,
  railOneFinish,
  railOneShift,
  RAIL_ONE_COMPACT,
  RAIL_ONE_LANE_BEND,
  RAIL_ONE_STATION,
} from "../shared/rail-map/one-map";
import { railRouteMarkWords, railTxWords } from "../shared/rail-map/decision";
import { aaveOneTimelineHref, railAnd } from "../aave-v3/rail-one-map";
import type { CompoundRailAnswer, CompoundRailHit } from "./rail-map";
import type { CompoundV3RailSetting } from "./rail-map-family";
import type { CompoundRailMarketGroup } from "./rail-map-layout";

// ── The answer split by who acted ───────────────────────────────────────────

/** A hit's part on the one map: the address's own move on a route, or an
 *  absorb another address made of it. */
export type CompoundOnePart = "own" | "absorb";

/** Which part of the one map a hit draws on (decision 0075 points 6 and 7):
 *  an absorb's legs carry no way, and a route's count holds the address's
 *  own moves alone. */
export const compoundOnePartOf = (h: Pick<CompoundRailHit, "kind" | "way">): CompoundOnePart =>
  h.kind !== "transfer" && h.way === "none" ? "absorb" : "own";

/** The answer with only the hits of `part` in its rows. */
export function compoundOneAnswerOf(a: CompoundRailAnswer, part: CompoundOnePart): CompoundRailAnswer {
  if (!a.rows) return a;
  return { ...a, rows: a.rows.map((r) => ({ ...r, routes: r.routes.filter((h) => compoundOnePartOf(h) === part) })) };
}

// ── What the map is drawn for ───────────────────────────────────────────────

/** Each Comet's reserves and their target, in base units, as its markets
 *  page reads them, by market key. */
export type CompoundRailRoster = Record<string, { reserves: number; target: number }>;

/** A route's state on the one map, its count, its words and its timeline. */
export interface CompoundOneRoute {
  state: RailRouteState;
  n: number;
  words: string;
  timeline: string | null;
  /** In place of one filtered timeline, a filtered timeline per Comet it
   *  reached: Withdrawn to another address, which spans the Comets. */
  places?: { label: string; href: string }[];
}

/** One Comet's absorbs of this address: the transactions, whether the debt
 *  was taken on, whether a surplus came back to its supply, and the
 *  collateral seized (route kinds). */
export interface CompoundOneAbsorb {
  market: string;
  txs: string[];
  debt: boolean;
  surplus: boolean;
  seized: string[];
  timeline: string | null;
}

export interface CompoundOneMarket {
  key: string;
  label: string;
  baseSymbol: string;
  reserves: number | null;
  target: number | null;
}

export interface CompoundOneMapState {
  setting: Pick<CompoundV3RailSetting, "chain" | "explorerPath">;
  /** Every Comet of the deployment, in its catalog's order. */
  markets: CompoundOneMarket[];
  /** The Comets the address used: a route, an absorb or a transfer. */
  used: Record<string, boolean>;
  /** Each Comet's collateral assets the address used. */
  collateral: Record<string, { kind: string; symbol: string; address: string }[]>;
  /** "supply:<m>", "borrow:<m>", "<collateral kind>:<m>", "transfer:<m>",
   *  "withdrawn-to", "rewards". */
  routes: Record<string, CompoundOneRoute>;
  absorbs: CompoundOneAbsorb[];
  /** Why the map counts no route (too heavy, not served), or null. */
  gap: RailGap | null;
}

/** The models the one map reads: the whole answer's, the address's own
 *  moves and the absorbs. */
export interface CompoundOneModels {
  whole: RailModel;
  own: RailModel;
  absorb: RailModel;
}

/** A one map line's timeline filter (`?box=<selection>&by=<address>`), as
 *  the Aave V3 one map's (`AaveBoxFilter`). */
export interface CompoundBoxFilter {
  txs: string[];
  route: string | null;
  onWords?: string;
  mapName: string;
}

const CHAIN_NAME: Record<CompoundV3RailSetting["chain"], string> = {
  ethereum: "Ethereum",
  base: "Base",
  arbitrum: "Arbitrum",
};

/** The withdrawals to another address in a Comet, from the whole answer:
 *  the same rule the model counts them by (lib/compound-v3/rail-map.ts). */
function withdrawnTo(a: CompoundRailAnswer, owner: string, market: string): string[] {
  const out: string[] = [];
  for (const r of a.rows ?? [])
    if (
      r.routes.some((h) => h.market === market && h.valueTo != null && h.way === "from" && h.valueTo !== owner) &&
      !out.includes(r.hash)
    )
      out.push(r.hash);
  return out;
}

/** A route's display name on the notice ("USDC Supply", "WETH collateral"). */
function routeTitle(state: CompoundOneMapState, kind: string, m: string): string {
  const market = state.markets.find((x) => x.key === m);
  if (kind === "supply") return `${market?.baseSymbol ?? m} Supply`;
  if (kind === "borrow") return `${market?.baseSymbol ?? m} Borrow`;
  const c = state.collateral[m]?.find((x) => x.kind === kind);
  return `${c?.symbol ?? "Asset"} collateral`;
}

/** The transactions of the line `box` names: a Comet's Supply, Borrow, a
 *  collateral or Transferred (the address's own moves, as the map counts
 *  them), Withdrawn to another address in one Comet, or a Comet's absorbs.
 *  Null where it names none, or none of its transactions were read. A
 *  service line has no timeline (decision 0075 point 8), so it names none. */
export function compoundOneBoxFilter(
  models: Pick<CompoundOneModels, "own">,
  state: CompoundOneMapState,
  answer: CompoundRailAnswer,
  owner: string,
  box: string | null | undefined,
): CompoundBoxFilter | null {
  if (!box) return null;
  const mapName = "Compound V3 map";
  const out = (txs: readonly string[] | undefined, route: string | null, onWords?: string): CompoundBoxFilter | null =>
    txs && txs.length > 0
      ? { txs: txs.map((t) => t.toLowerCase()), route, ...(onWords ? { onWords } : {}), mapName }
      : null;
  const name = (m: string) => state.markets.find((x) => x.key === m)?.label ?? m;
  const sent = /^route:withdrawn-to:(.+)$/.exec(box);
  if (sent)
    return state.gap
      ? null
      : out(
          withdrawnTo(answer, owner.toLowerCase(), sent[1]),
          null,
          `where this address withdrew or borrowed from ${name(sent[1])} to another address`,
        );
  const tr = /^route:transfer:(.+)$/.exec(box);
  if (tr)
    return out(
      models.own.routes[`transfer:${tr[1]}`]?.txs,
      null,
      `where this address moved a balance to or from another address in ${name(tr[1])}`,
    );
  const own = /^route:(supply|borrow|collateral-[^:]+):(.+)$/.exec(box);
  if (own) return out(models.own.routes[`${own[1]}:${own[2]}`]?.txs, routeTitle(state, own[1], own[2]));
  const ab = /^absorb:(.+)$/.exec(box);
  if (ab) {
    const x = state.absorbs.find((a) => a.market === ab[1]);
    return out(x?.txs, null, x ? `where another address absorbed this address in ${name(ab[1])}` : undefined);
  }
  return null;
}

export function compoundOneMapState(
  setting: CompoundV3RailSetting,
  groups: readonly CompoundRailMarketGroup[],
  answer: CompoundRailAnswer,
  models: CompoundOneModels,
  address: string,
  roster: CompoundRailRoster | null,
): CompoundOneMapState {
  const one = models.whole.tx != null;
  const gap = models.whole.gap;
  const owner = address.toLowerCase();
  const positionHref = (m: string) => `${setting.explorerPath}/${m}/${owner}`;
  const timeline = (box: string, m: string, n: number) =>
    n > 0 && !one && !gap ? aaveOneTimelineHref(positionHref(m), box, owner) : null;
  const markets: CompoundOneMarket[] = setting.markets.map((m) => ({
    key: m.key,
    label: m.label,
    baseSymbol: m.baseSymbol,
    reserves: roster?.[m.key]?.reserves ?? null,
    target: roster?.[m.key]?.target ?? null,
  }));
  const routes: Record<string, CompoundOneRoute> = {};
  const from = (m: RailModel, id: string, market: string | null) => {
    const r = m.routes[id];
    if (!r) return;
    const n = r.txs.length;
    routes[id] = {
      // A route the address used only through an absorb is untouched on
      // its own line.
      state: r.state === "used" && n === 0 ? "untouched" : r.state,
      n,
      words: r.state === "used" ? railRouteMarkWords(r.marks, r.place).join(", ") : r.status,
      timeline: market ? timeline(`route:${id}`, market, n) : null,
    };
  };
  const collateral: CompoundOneMapState["collateral"] = {};
  for (const g of groups) {
    collateral[g.key] = g.collateral.map((c) => ({ kind: c.kind, symbol: c.symbol, address: c.address }));
    for (const kind of ["supply", "borrow", ...g.collateral.map((c) => c.kind), "transfer"])
      from(models.own, `${kind}:${g.key}`, g.key);
  }
  from(models.whole, "rewards", null);
  // Withdrawn to another address spans the Comets: one Comet's filtered
  // timeline, or a link to each Comet's.
  from(models.whole, "withdrawn-to", null);
  const wt = routes["withdrawn-to"];
  if (wt && wt.n > 0 && !one && !gap) {
    const per = groups.map((g) => ({ g, txs: withdrawnTo(answer, owner, g.key) })).filter((x) => x.txs.length > 0);
    if (per.length === 1) wt.timeline = timeline(`route:withdrawn-to:${per[0].g.key}`, per[0].g.key, wt.n);
    else
      wt.places = per.map(({ g }) => ({
        label: `${g.label} timeline`,
        href: aaveOneTimelineHref(positionHref(g.key), `route:withdrawn-to:${g.key}`, owner),
      }));
  }

  // The absorbs, one act per Comet.
  const absorbs: CompoundOneAbsorb[] = [];
  const rows = (answer.rows ?? []).filter((r) => !one || r.hash === models.whole.tx?.hash);
  for (const row of gap ? [] : rows) {
    const hits = row.routes.filter((h) => compoundOnePartOf(h) === "absorb");
    const ms = new Set([...hits.map((h) => h.market), ...row.signals.map((s) => s.market)]);
    for (const m of ms) {
      const g = groups.find((x) => x.key === m);
      if (!g) continue;
      const a = absorbs.find((x) => x.market === m) ?? {
        market: m,
        txs: [],
        debt: false,
        surplus: false,
        seized: [],
        timeline: null,
      };
      if (!absorbs.includes(a)) absorbs.push(a);
      if (!a.txs.includes(row.hash)) a.txs.push(row.hash);
      for (const s of row.signals.filter((x) => x.market === m)) {
        if (s.asset === "base") a.debt = true;
        const c = g.collateral.find((x) => x.address === s.asset);
        if (c && !a.seized.includes(c.kind)) a.seized.push(c.kind);
      }
      for (const h of hits.filter((x) => x.market === m)) {
        if (h.kind === "borrow") a.debt = true;
        if (h.kind === "supply") a.surplus = true;
        const c = h.kind === "collateral" ? g.collateral.find((x) => x.address === h.asset) : null;
        if (c && !a.seized.includes(c.kind)) a.seized.push(c.kind);
      }
    }
  }
  for (const a of absorbs) a.timeline = timeline(`absorb:${a.market}`, a.market, a.txs.length);

  const used: Record<string, boolean> = {};
  for (const m of markets) {
    const kinds = ["supply", "borrow", "transfer", ...(collateral[m.key] ?? []).map((c) => c.kind)];
    used[m.key] =
      !gap && (kinds.some((k) => routes[`${k}:${m.key}`]?.state === "used") || absorbs.some((a) => a.market === m.key));
  }
  return {
    setting: { chain: setting.chain, explorerPath: setting.explorerPath },
    markets,
    used,
    collateral,
    routes,
    absorbs,
    gap,
  };
}

// ── The drawing ─────────────────────────────────────────────────────────────

const C = RAIL_ONE_COMPACT;

/** The band template's rows below a band's top, compact (decision 0075
 *  point 9): the head (the Comet's name; the greyed band's names on a
 *  `line` under it, its rows that much lower), the rewards' tap, Supply,
 *  Debt a row under it, the absorb's row into Reserves, then each
 *  collateral and Transferred a row apart from `first`; the foot under the
 *  last. A band has rows only for the stations it draws, and a head only
 *  names (point 10); the loop's captions show from the near zoom and take
 *  no row. Bands one step apart, the chain's heading 34 above the first. */
export const COMPOUND_ONE_BAND = {
  head: 10,
  line: 20,
  tap: 28,
  supply: 60,
  debt: 60 + C.row,
  absorb: 60 + C.row + 48,
  first: 60 + 2 * C.row + 48,
  row: C.row,
  foot: 24,
  gap: C.bandGap,
  heading: 34,
} as const;

/** An interchange's two nodes, as Liquity V2's Troves are (ui-jobs 1000). */
const NODE_STEP =
  2 * (RAIL_ONE_STATION.r + RAIL_ONE_STATION.ring / 2) + 2 * (RAIL_ONE_STATION.r - RAIL_ONE_STATION.ring / 2);
const BAND_X = 256;
/** A route's count on its level run. */
const PIP_X = BAND_X + 34;
/** The stations' west and east nodes; the interest's split; a step on, the
 *  absorb's △ west of it; the band's Reserves, each a service step past the
 *  one before; a surplus's riser between the last two, clear of "spread". */
const S1 = 520;
const S2 = S1 + NODE_STEP;
// Two steps to the split, so "interest" fits over its line at the near zoom.
const SPLIT_X = S2 + 2 * C.lane;
const SEIZE_X = SPLIT_X + C.lane;
const RES_X = SEIZE_X + C.lane;
const SUR_X = RES_X - 30;
/** Reserves' name, from 8 right of its node, and the band's east edge
 *  just past it. */
const RES_NAME = 76;
const BAND_W = RES_X + 8 + RES_NAME - BAND_X;
/** A station's name ends this far left of its west node. */
const NAME_X = S1 - 72;
/** The trunks drawn once, from where the bands end (decision 0075 point 9):
 *  the Absorbers a trunk step past the east edge, Rewards a step further. */
const ABS_X = BAND_X + BAND_W + C.trunk;
const REW_X = ABS_X + C.trunkStep;
const TOP = 48;
/** The address's row: its x, and the routes out's turns. */
const RX = 228;
const LANE = 14;
const CH = 10;

/** Up to this many of a greyed band's names, then "+N". */
const NAMES_SHOWN = 6;

export function compoundOneMapView(state: CompoundOneMapState): RailOneMapView {
  const B = COMPOUND_ONE_BAND;
  const route = (id: string): CompoundOneRoute =>
    state.routes[id] ?? { state: "untouched", n: 0, words: "", timeline: null };
  const own = (select: string, at: Pt, r: CompoundOneRoute, group: string | null): RailOneCount => ({
    select,
    at,
    n: r.n,
    tone: "own",
    group,
    words: r.words,
  });

  const zones: RailZone[] = [];
  const bands: RailOneBand[] = [];
  const stations: RailOneStation[] = [];
  const tracks: RailOneTrack[] = [];
  const lanes: RailOneLane[] = [];
  const counts: RailOneCount[] = [];
  const texts: RailOneText[] = [];
  const triggers: RailOneTrigger[] = [];

  /** One band: a Comet the address used, or the Comets it never used. */
  interface Band {
    key: string;
    Z: number;
    /** Where its rows count from: its top, a line lower under a names line. */
    T: number;
    h: number;
    used: boolean;
    market: CompoundOneMarket | null;
    others: CompoundOneMarket[];
    /** Its collateral rows: kind, station label, row y. */
    rows: { kind: string; label: string; y: number }[];
    /** Transferred's row, where the address transferred. */
    ty: number | null;
  }
  const list: Band[] = [];
  let y = TOP;
  texts.push({
    text: CHAIN_NAME[state.setting.chain].toUpperCase(),
    at: [BAND_X, y + 12],
    anchor: "start",
    group: null,
    kind: "caps",
  });
  y += B.heading;
  const layout = (key: string, used: boolean, market: CompoundOneMarket | null, others: CompoundOneMarket[]) => {
    // The greyed band's names on a line under its title.
    const T = market ? y : y + B.line;
    const coll = market ? (state.collateral[market.key] ?? []) : [];
    const rows = (
      used
        ? coll.map((c) => ({ kind: c.kind, label: `${c.symbol} collateral` }))
        : [{ kind: "collateral", label: "Collateral" }]
    ).map((r, i) => ({ ...r, y: T + B.first + B.row * i }));
    const transferred = market != null && (state.routes[`transfer:${market.key}`]?.state ?? "untouched") === "used";
    const ty = transferred ? T + B.first + B.row * rows.length : null;
    const last = ty ?? rows.at(-1)?.y ?? T + B.absorb;
    const h = last - y + B.foot;
    list.push({ key, Z: y, T, h, used, market, others, rows, ty });
    y += h + B.gap;
  };
  for (const m of state.markets.filter((x) => state.used[x.key])) layout(m.key, true, m, []);
  const others = state.markets.filter((x) => !state.used[x.key]);
  if (others.length) layout("other", false, null, others);
  const first = list[0];
  const last = list[list.length - 1];
  /** Where the bands end, and the Rewards station: one trunk step past the
   *  last band's absorb row, the lowest line its trunk passes. */
  const BOTTOM = y - B.gap;
  const FOOT = last ? last.T + B.absorb + C.trunk : y;

  // ── Drawn once: the Absorbers' trunk ──
  const absorbOf = (b: Band) => (b.used ? state.absorbs.find((a) => a.market === b.key) : undefined);
  const hitRows = list.filter((b) => absorbOf(b)).map((b) => b.T + B.absorb);
  const lowHit = hitRows.length ? Math.max(...hitRows) : null;
  const absEnd = last ? last.T + B.absorb : TOP;
  // The trunks' stations stand at the first band's top, their names just
  // above it (decision 0075 point 9).
  const ABS_Y = first ? first.Z : TOP;
  // Lit, the trunk opens the act where one Comet was absorbed; over
  // several, each band's link and △ open its own.
  const absorbed = list.filter((b) => absorbOf(b));
  if (lowHit != null)
    lanes.push({
      id: "abs-trunk:hot",
      select: absorbed.length === 1 ? `hit:absorb:${absorbed[0].key}` : "station:absorbers",
      group: null,
      // A trigger, no value on it (Miles, 9 Dec 2026): thin, in the third
      // party's pink (decision 0075 points 3 and 6).
      look: "party",
      thin: true,
      points: [
        [ABS_X, ABS_Y],
        [ABS_X, lowHit],
      ],
      way: "two",
      label: "",
      labelAt: [ABS_X, ABS_Y],
    });
  if (lowHit == null || lowHit < absEnd)
    lanes.push({
      id: "abs-trunk:idle",
      select: "station:absorbers",
      group: null,
      look: "idle",
      thin: true,
      points: [
        [ABS_X, lowHit != null ? lowHit - RAIL_ONE_LANE_BEND : ABS_Y],
        [ABS_X, absEnd],
      ],
      way: "two",
      label: "",
      labelAt: [ABS_X, ABS_Y],
    });
  stations.push({
    id: "absorbers",
    select: "station:absorbers",
    group: null,
    at: [ABS_X, ABS_Y],
    shape: "pill",
    label: "Absorbers",
    name: { side: "above", at: [ABS_X, ABS_Y] },
  });

  // ── The bands ──
  for (const b of list) {
    const { Z, key: k, used } = b;
    const g = k;
    const { T } = b;
    const sy = T + B.supply;
    const dy = T + B.debt;
    const ry = T + B.absorb;
    const m = b.market;
    const look: RailOneLook = used ? "lane" : "idle";
    const names = b.others.map((x) => x.label);
    bands.push({
      key: k,
      symbol: m ? m.baseSymbol : (b.others[0]?.baseSymbol ?? ""),
      used,
      box: { x: BAND_X, y: Z, w: BAND_W, h: b.h },
      head: [BAND_X + 10, Z + B.head],
      ...(m
        ? {
            title: m.label,
            // The manager Rails does not store: an empty pink ring after the
            // Comet's name (decision 0075 point 3).
            party: {
              select: `party:manager:${k}`,
              label: `Managers in ${m.label}: Rails does not store manager grants yet, so it cannot say whether this address has one`,
            },
          }
        : {
            // "other" while a used Comet's band is drawn above it.
            title: `${names.length} ${list.some((x) => x.used) ? "other " : ""}market${names.length === 1 ? "" : "s"}`,
            idleWords: state.gap ? ", not counted" : ", not used by this address",
            names: [
              ...names.slice(0, NAMES_SHOWN),
              ...(names.length > NAMES_SHOWN ? [`+${names.length - NAMES_SHOWN}`] : []),
            ].join(" · "),
            icons: b.others.slice(0, 4).map((x) => x.baseSymbol),
          }),
    });
    zones.push({ id: `band:${k}`, box: { x: BAND_X, y: Z, w: BAND_W, h: b.h }, ...(used ? {} : { dim: true }) });

    // The address's routes: Supply and each collateral a blue strand,
    // Borrow a green one, Transferred one line in the address's colour.
    const lines: { kind: string; at: number; side: "collateral" | "debt" | null }[] = [
      { kind: "supply", at: sy, side: "collateral" },
      { kind: "borrow", at: dy, side: "debt" },
      ...b.rows.map((r) => ({ kind: r.kind, at: r.y, side: "collateral" as const })),
      ...(b.ty != null ? [{ kind: "transfer", at: b.ty, side: null }] : []),
    ];
    for (const { kind, at, side } of lines) {
      const id = `${kind}:${k}`;
      const rt = m ? route(id) : { state: "untouched" as RailRouteState, n: 0, words: "", timeline: null };
      tracks.push({
        route: id,
        select: `route:${id}`,
        group: g,
        look: rt.state === "used" ? "own" : "idle",
        points: [
          [BAND_X, at],
          [S1, at],
        ],
        ...(side ? { strands: railStrands([side]) } : { holderInk: true as const }),
        pill: [PIP_X, at],
        // Under a gap no route is counted: dotted (decision 0075 point 6).
        ...(rt.state === "not-counted" || state.gap ? { dotted: true as const } : {}),
      });
      if (rt.state === "used") counts.push(own(`route:${id}`, [PIP_X, at], rt, g));
    }

    // The stations, two nodes each, named before them.
    const st = (id: string, at: number, label: string): RailOneStation => ({
      id: `${id}:${k}`,
      select: `station:${id}:${k}`,
      group: g,
      at: [(S1 + S2) / 2, at],
      shape: "pill",
      stops: [
        [S1, at],
        [S2, at],
      ],
      label,
      name: { side: "above", at: [NAME_X, at], align: "end" },
      ...(used ? {} : { idle: true as const }),
    });
    stations.push(st("supply", sy, "Supply"), st("debt", dy, "Debt"));
    for (const r of b.rows) stations.push(st(r.kind, r.y, r.label));
    if (b.ty != null) {
      stations.push(st("transferred", b.ty, "Transferred"));
    }
    stations.push(
      {
        id: `split:${k}`,
        select: `station:split:${k}`,
        group: g,
        at: [SPLIT_X, dy],
        shape: "dot",
        label: "",
        title: "Interest split",
        ...(used ? {} : { idle: true as const }),
      },
      {
        id: `reserves:${k}`,
        select: `station:reserves:${k}`,
        group: g,
        at: [RES_X, ry],
        shape: "pill",
        label: "Reserves",
        name: { side: "above", at: [RES_X + 8, ry], align: "start" },
        ...(used ? {} : { idle: true as const }),
      },
    );

    // The Comet's loop, service lines all (decision 0075 point 8), its
    // captions from the near zoom, as Liquity V2's "liquidations".
    lanes.push(
      {
        id: `lent-out:${k}`,
        select: `lane:lent-out:${k}`,
        group: g,
        look,
        head: "down",
        points: [
          [S2, sy],
          [S2, dy],
        ],
        way: "one",
        label: used ? "lent out" : "",
        labelNear: true,
        // Left of its line, clear of "supply rate" inside the loop.
        labelAt: [S2 - 10, (sy + dy) / 2],
        anchor: "end",
      },
      {
        id: `interest:${k}`,
        select: `lane:interest:${k}`,
        group: g,
        look,
        head: "right",
        points: [
          [S2, dy],
          [SPLIT_X, dy],
        ],
        way: "one",
        label: used ? "interest" : "",
        labelNear: true,
        labelAt: [(S2 + SPLIT_X) / 2, dy - 8],
        anchor: "middle",
      },
      {
        id: `supply-rate:${k}`,
        select: `lane:supply-rate:${k}`,
        group: g,
        look,
        head: "left",
        points: [
          [SPLIT_X, dy],
          [SPLIT_X, sy],
          [S2, sy],
        ],
        way: "one",
        label: used ? "supply rate" : "",
        labelNear: true,
        // Inside the loop, left of its line: a surplus rises right of it.
        labelAt: [SPLIT_X - 10, (sy + dy) / 2],
        anchor: "end",
      },
      {
        id: `spread:${k}`,
        select: `lane:spread:${k}`,
        group: g,
        look,
        head: "down",
        points: [
          [SPLIT_X, dy],
          [RES_X, dy],
          [RES_X, ry],
        ],
        way: "one",
        label: used ? "spread" : "",
        labelNear: true,
        // Over its first stretch, clear of a surplus rising at SUR_X.
        labelAt: [(SPLIT_X + SUR_X) / 2, dy - 8],
        anchor: "middle",
      },
    );

    // An absorb, cased as another address's act (decision 0075 point 6),
    // its way drawn (Miles, 9 Dec 2026): each seized collateral up into
    // Reserves from below, held beside them; Reserves paying off the debt,
    // back to Debt; any surplus on to Supply. One press for the act.
    const ab = absorbOf(b);
    const hot = ab ? `hit:absorb:${k}` : null;
    const way = (lit: boolean) => (lit ? { way: "one" as const, dashedWay: true as const } : { way: "two" as const });
    lanes.push({
      id: `absorbed:${k}`,
      select: hot && ab?.debt ? hot : `lane:absorbed:${k}`,
      group: g,
      look: ab?.debt ? "critical" : "idle",
      dashed: true,
      points: [
        [RES_X, ry],
        [S2, ry],
        [S2, dy],
      ],
      ...way(!!ab?.debt),
      label: ab?.debt ? "liquidated" : "",
      labelNear: true,
      labelAt: [S2 + 12, ry - 9],
      anchor: "start",
      ...(ab?.debt ? { via: "station:absorbers" } : {}),
    });
    for (const r of b.rows) {
      const seized = ab?.seized.includes(r.kind) ?? false;
      lanes.push({
        id: `seized:${r.kind}:${k}`,
        select: hot && seized ? hot : `lane:seized:${r.kind}:${k}`,
        group: g,
        look: seized ? "critical" : "idle",
        dashed: true,
        points: [
          [S2, r.y],
          [RES_X, r.y],
          [RES_X, ry],
        ],
        ...way(seized),
        label: "",
        labelAt: [S2 + 12, r.y - 9],
        ...(seized ? { via: "station:absorbers" } : {}),
      });
    }
    // The surplus: off the line from Reserves, up across the spread (a
    // bridge) and over the interest loop, down into Supply from above.
    if (ab?.surplus) {
      const up = sy - 16;
      lanes.push({
        id: `surplus:${k}`,
        select: hot!,
        group: g,
        look: "critical",
        dashed: true,
        points: [
          [RES_X, ry],
          [SUR_X, ry],
          [SUR_X, up],
          [S2, up],
          [S2, sy],
        ],
        ...way(true),
        label: "",
        labelAt: [SUR_X, up],
        bridges: [[SUR_X, dy]],
        via: "station:absorbers",
      });
    }
    // The absorber's link: a trigger, no value on it, drawn as a third
    // party's footpath (decision 0075 point 3) in its pink, from the trunk
    // to Reserves, where the act ends; on it the trigger's dot, a bolt over
    // it, clear of Reserves' name; the act's △ on its line into Reserves
    // (Miles, 9 Dec 2026).
    const TRI_X = RES_X + 100;
    lanes.push({
      id: `absorber:${k}`,
      select: hot ?? `lane:absorber:${k}`,
      group: g,
      look: ab ? "party" : "idle",
      thin: true,
      points: [
        [ABS_X, ry],
        [RES_X, ry],
      ],
      way: "two",
      label: "",
      labelAt: [TRI_X, ry],
      ...(ab ? { via: "station:absorbers" } : {}),
    });
    if (ab) {
      triggers.push({
        select: `hit:absorb:${k}`,
        group: g,
        at: [TRI_X, ry],
        label: `A liquidation bot triggered this in ${m?.label ?? k}`,
      });
      counts.push({
        select: `hit:absorb:${k}`,
        // Under the line into Reserves, between the split and where the
        // seized collateral joins it.
        at: [(S2 + SEIZE_X) / 2, ry],
        side: "below",
        n: ab.txs.length,
        tone: "critical",
        group: g,
      });
    }

    // Rewards: dotted from Supply up to its tap and on to the trunk.
    tracks.push({
      route: `rewards:${k}`,
      select: "route:rewards",
      group: g,
      look: "idle",
      dotted: true,
      points: [
        [S1, sy],
        [S1, T + B.tap],
        [REW_X, T + B.tap],
      ],
    });
  }

  // ── Rewards at the foot ──
  if (first) {
    tracks.push({
      route: "rewards",
      select: "route:rewards",
      group: null,
      look: "idle",
      dotted: true,
      points: [
        [REW_X, first.T + B.tap],
        [REW_X, FOOT],
      ],
    });
    stations.push({
      id: "rewards",
      select: "station:rewards",
      group: null,
      at: [REW_X, FOOT],
      shape: "pill",
      label: "Rewards",
      name: { side: "right", at: [REW_X, FOOT] },
    });
  }

  // ── The address ──
  const fan = tracks
    .filter((t) => /^(supply|borrow|collateral[^:]*|transfer):/.test(t.route))
    .sort((a, b) => a.points[0][1] - b.points[0][1]);
  const half = Math.ceil(fan.length / 2);
  const DX = Math.max(72, RX + 30 + LANE * half - BAND_X);
  railOneShift({ zones, bands, stations, tracks, lanes, parties: [], rates: [], counts, texts, triggers }, DX);
  const { circles, ry: RY } = railOneFan(fan, RX, () => false, FOOT / 2, LANE, CH);
  const SX = RX - NODE_STEP;
  const SY = RY;
  const hub = { at: [RX, RY] as Pt, circles, stem: [SX, SY] as Pt, label: circles[0]?.at ?? ([RX, RY] as Pt) };
  // Under the address's lines where a short row of circles brings them down.
  texts.push({
    text: "OUTSIDE COMPOUND",
    at: [SX - 10, Math.max(SY - 16, hub.label[1] + 20)],
    anchor: "end",
    group: null,
    kind: "caps",
  });
  let wEnd = 0;
  const wt = route("withdrawn-to");
  if (state.routes["withdrawn-to"]) {
    // Its arrow clear of the row's circles.
    const low = Math.max(SY + 70, (circles.at(-1)?.at[1] ?? SY) + 28);
    const end = low + 80;
    wEnd = end;
    tracks.push({
      route: "withdrawn-to",
      select: "route:withdrawn-to",
      group: null,
      look: wt.state === "used" ? "own" : "idle",
      ...(wt.state === "not-counted" || state.gap ? { dotted: true as const } : {}),
      holderInk: true,
      leaves: true,
      points: [
        [SX, SY],
        [SX, end],
      ],
      pill: [SX, (SY + low) / 2],
    });
    stations.push({
      id: "withdrawn-to",
      select: "route:withdrawn-to",
      group: null,
      at: [SX, end],
      shape: "arrow",
      label: "Other addresses",
      labelAt: [SX - 10, end - 4],
      anchor: "end",
    });
    if (wt.state === "used")
      counts.push({ ...own("route:withdrawn-to", [SX, (SY + low) / 2], wt, null), side: "left" });
  }

  railOneFinish({ zones, stations, tracks, lanes, counts, hub });
  // The lowest liquidated band's link turns up into the pink trunk: the
  // trunk ends where that corner starts, so the two draw as one stroke and
  // the idle trunk goes on flush from there (Miles, 9 Dec 2026).
  const hotTrunk = lanes.find((l) => l.id === "abs-trunk:hot");
  const hotLast = hotTrunk?.points.at(-1);
  if (hotTrunk && hotLast && lowHit != null)
    hotTrunk.points[hotTrunk.points.length - 1] = [hotLast[0], lowHit - RAIL_ONE_LANE_BEND];

  // The drawing order at the trunk (ui-jobs 1000): a branch under the trunk
  // it merges into. The idle absorb lines, the idle trunk, the absorbed
  // lines, the trunk in its tone; the rest first.
  const layer = (l: RailOneLane) =>
    /^(absorbed|seized|surplus|absorber):/.test(l.id)
      ? l.look === "idle"
        ? 1
        : 3
      : l.id === "abs-trunk:idle"
        ? 2
        : l.id === "abs-trunk:hot"
          ? 4
          : 0;
  lanes.sort((a, b) => layer(a) - layer(b));

  return {
    // Rewards' name right of its station; the foot under the lowest of the
    // bands, Rewards and the arrow to other addresses.
    size: { w: REW_X + 110 + DX, h: Math.max(BOTTOM, FOOT + 24, wEnd + 30) + 24 },
    zones,
    bands,
    hub,
    stations,
    tracks,
    lanes,
    parties: [],
    rates: [],
    counts,
    texts,
    triggers,
  };
}

/** The band a Comet's key centres: its own where the address used it, else
 *  the greyed band; null where none. */
export function compoundOneFocus(state: CompoundOneMapState, key: string | null | undefined): string | null {
  if (!key) return null;
  if (state.used[key]) return key;
  if (state.markets.some((m) => m.key === key) || key === "other") return "other";
  return null;
}

/** An amount in full, grouped, to two places (six under one): "15,000",
 *  "0.5". */
function plainAmount(raw: bigint, decimals: number): string {
  const v = Number(raw) / 10 ** decimals;
  return v.toLocaleString("en-US", { maximumFractionDigits: v < 1 ? 6 : 2 });
}

/** "a", "a and b", "a, b, and c": a sentence's clauses. */
const clauses = (xs: string[]) =>
  xs.length > 2 ? `${xs.slice(0, -1).join(", ")}, and ${xs.at(-1)}` : xs.join(" and ");

/** The absorb's sheet in plain words (Miles, 9 Dec 2026): its lead ("A
 *  liquidation bot triggered this and earned only Compound’s absorber
 *  points. The market took all of this address’s WETH and WBTC, paid off
 *  its 15,000 USDC debt from its reserves, and returned the 210 USDC left
 *  over as a supply balance.") and its rows, from the absorbs' model
 *  (`compoundOneAnswerOf(…, "absorb")`): the debt the market paid off, each
 *  collateral it took, and what was left over. */
export function compoundOneAbsorbSheet(
  state: CompoundOneMapState,
  a: CompoundOneAbsorb,
  absorb: RailModel,
): { lead: string; flows: RailFlow[] } {
  const m = state.markets.find((x) => x.key === a.market);
  const base = m?.baseSymbol ?? "";
  const n = a.txs.length;
  const flowsOf = (kind: string): RailFlow[] =>
    (absorb.routes[`${kind}:${a.market}`]?.state === "used"
      ? absorb.routes[`${kind}:${a.market}`].sections
      : []
    ).flatMap((x) => x.flows);
  const total = (fs: RailFlow[]) => {
    const xs = fs.flatMap((f) => f.amounts).filter((x) => x.raw != null && x.decimals != null);
    return xs.length ? { raw: xs.reduce((t, x) => t + BigInt(x.raw!), BigInt(0)), decimals: xs[0].decimals! } : null;
  };
  const debt = flowsOf("borrow");
  const left = flowsOf("supply");
  const coll = state.collateral[a.market] ?? [];
  const taken = coll.filter((c) => a.seized.includes(c.kind));
  const debtAmount = total(debt);
  const leftAmount = total(left);
  const what = [
    ...(taken.length ? [`took all of this address’s ${railAnd(taken.map((c) => c.symbol))}`] : []),
    ...(a.debt
      ? [
          `paid off its ${debtAmount ? `${plainAmount(debtAmount.raw, debtAmount.decimals)} ` : ""}${base} debt from its reserves`,
        ]
      : []),
    ...(leftAmount && leftAmount.raw > BigInt(0)
      ? [`returned the ${plainAmount(leftAmount.raw, leftAmount.decimals)} ${base} left over as a supply balance`]
      : []),
  ];
  const lead = [
    `A liquidation bot triggered this${n === 1 ? "" : ` ${n.toLocaleString("en-US")} times`} and earned only Compound’s absorber points.`,
    ...(what.length ? [`${n === 1 ? "The market" : "In all, the market"} ${clauses(what)}.`] : []),
  ].join(" ");
  const row = (label: string) => (f: RailFlow) => ({ ...f, label });
  return {
    lead,
    flows: [
      ...debt.map(row("Debt paid off by the market")),
      ...taken.flatMap((c) => flowsOf(c.kind).map(row("Collateral taken"))),
      ...left.map(row("Left over, returned to this address")),
    ],
  };
}

/** A Comet's card line: its transactions, else "absorbed" where another
 *  address absorbed it, else "held". */
export function compoundOneCardLine(state: CompoundOneMapState, key: string): string {
  const kinds = ["supply", "borrow", "transfer", ...(state.collateral[key] ?? []).map((c) => c.kind)];
  const n = kinds.reduce((t, k) => t + (state.routes[`${k}:${key}`]?.n ?? 0), 0);
  if (n > 0) return railTxWords(n);
  return state.absorbs.some((a) => a.market === key) ? "absorbed" : "held";
}

/** The Reserves sheet's statement, in the market's base token: reserves
 *  (the roster's `reservesBase`) hold the spread, less what absorbs pay
 *  out; seized collateral is held beside them. */
export function compoundOneReservesWords(base: string): string {
  return `The ${base} market’s reserves, in ${base}: the spread of borrowers’ interest, less what absorbs pay out. Collateral an absorb seizes is held beside them.`;
}
