// The Aave V3 one map's band model (ui-jobs 998), Liquity V2's band builder's
// counterpart (lib/liquity-v2/rail-one-map.ts), drawn by the shared one map
// (lib/shared/rail-map/one-map.ts). SparkLend draws through it on its own
// deployment. A market is one account under one health factor, so each is
// one station (Miles, 11 Dec 2026), under its heading (its E-Mode mark there
// while it is on). Inside it, a block per reserve the address used, each a
// band (its icon and name, its card, its focus): Supply in blue and Borrow
// in green, each ending on a circle of the market's one interchange, a repay
// with aTokens as its own blue and green pair between them. The market's
// unused reserves share one greyed block. Once per market: the Liquidators'
// line into the station's top, its △ per act; the pool's loop at its foot
// (interest to a split, the suppliers' share back, the reserve factor on to
// the Treasury). Drawn once on the right: the Liquidators' cased trunk;
// Umbrella's trunk to the Debt of each reserve it covers (`covered`); the
// Treasury trunk to its station at the foot. Left: Other addresses, and
// rewards dotted to the Rewards controller at the foot. Agreed with Miles
// on 8, 9 and 11 Dec 2026 (rails-ops TO-DO-ui-jobs.md 998); decision 0075
// for the line patterns and the timelines. Pure, and imports nothing
// through `@/`.

import type { Pt, RailGap, RailModel, RailRouteState, RailZone } from "../shared/rail-map/types";
import { railStrands } from "../shared/rail-map/layout";
import type {
  RailOneBand,
  RailOneCount,
  RailOneLane,
  RailOneLook,
  RailOneMapView,
  RailOneParty,
  RailOneRate,
  RailOneStation,
  RailOneText,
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
import type { AaveRailAnswer, AaveRailHit, AaveRailRow } from "./rail-map";
import type { AaveRailDeployment, AaveRailReserve } from "./rail-map-layout";

// ── The answer split by who acted ───────────────────────────────────────────

/** A hit's part on the one map: the address's own move on a route, a
 *  repay with aTokens, another address's liquidation, or a bad debt
 *  write-off. */
export type AaveOnePart = "own" | "atoken" | "liquidation" | "bad-debt";

/** Which part of the one map a hit of `row` draws on (decision 0075 points
 *  6 and 7): a route's count holds the address's own moves alone. */
export function aaveOnePartOf(h: AaveRailHit, row: AaveRailRow): AaveOnePart {
  const aToken = (x: AaveRailHit) => x.kind === "supply" && x.legs.some((l) => l.action === "repay_with_atokens");
  if (aToken(h)) return "atoken";
  // The repay a repay with aTokens made, on the same reserve.
  if (
    h.kind === "borrow" &&
    h.way === "to" &&
    row.routes.some((x) => aToken(x) && x.market === h.market && x.reserve === h.reserve)
  )
    return "atoken";
  if (h.kind === "borrow" && h.way === "none" && h.legs.some((l) => /bad|deficit/i.test(l.action))) return "bad-debt";
  if ((h.kind === "supply" || h.kind === "borrow") && h.way === "none") return "liquidation";
  return "own";
}

/** The answer with only the hits of `part` in its rows; the route totals
 *  dropped, as they count every hit. */
export function aaveOneAnswerOf(a: AaveRailAnswer, part: AaveOnePart): AaveRailAnswer {
  if (!a.rows) return a;
  return {
    ...a,
    routeTotals: null,
    rows: a.rows.map((r) => ({
      ...r,
      routes: r.routes.filter((h) => aaveOnePartOf(h, r) === part),
      ...(part === "own" ? {} : { footpath: null }),
    })),
  };
}

// ── What the map is drawn for ───────────────────────────────────────────────

/** A route's state on the one map, its count, its words and its timeline. */
export interface AaveOneRoute {
  state: RailRouteState;
  n: number;
  words: string;
  timeline: string | null;
  /** In place of a filtered timeline, the markets' timelines it may land
   *  on, unfiltered: Other addresses, whose transfers name a token and not
   *  a market. */
  places?: { label: string; href: string }[];
  /** Why the places are unfiltered. */
  placesWords?: string;
}

/** One liquidation's act, or several between the same two reserves: the
 *  reserve whose supply it seized and the one whose debt it repaid. */
export interface AaveOneLiquidation {
  id: string;
  seized: string | null;
  repaid: string | null;
  txs: string[];
  timeline: string | null;
}

export interface AaveOneMapState {
  deployment: Pick<AaveRailDeployment, "id" | "name" | "house" | "aToken" | "cover" | "markets">;
  reserves: (Pick<AaveRailReserve, "key" | "market" | "address" | "symbol"> & {
    bonus: number | null;
    reserveFactor: number | null;
    covered: boolean;
  })[];
  /** Reserve keys the address used: a route, a liquidation, a delegate or
   *  a collateral switch. */
  used: Record<string, boolean>;
  /** "supply:<key>", "borrow:<key>", "atoken:<key>", "transfers", "rewards". */
  routes: Record<string, AaveOneRoute>;
  liquidations: AaveOneLiquidation[];
  /** Each reserve's collateral now and its switches. */
  collateral: Record<string, { on: boolean; n: number }>;
  /** Each reserve's credit delegates: their borrows on the address's debt. */
  delegates: Record<string, { id: string; n: number; role: string; sub: string; words: string }>;
  /** Each market's E-Mode while it is on, and its switches. */
  emode: Record<string, { text: string; n: number }>;
  /** Reserves with debt written off as bad debt, which the cover reached. */
  badDebt: string[];
  /** Why the map counts no route (too heavy, not served), or null. */
  gap: RailGap | null;
  /** False where the markets page's roster was not read: the map then holds
   *  only the reserves the answer names. */
  rosterRead?: boolean;
}

/** The models the one map reads, each from the answer split by who acted:
 *  the address's own moves, its repays with aTokens, the liquidations, and
 *  the whole answer (settings, delegates, the routes out). */
export interface AaveOneModels {
  whole: RailModel;
  own: RailModel;
  atoken: RailModel;
  liquidation: RailModel;
}

/** A market's position page's timeline filtered to the transactions `ids`
 *  name (`?box=`, as Liquity V2's map links its routes). */
export const aaveOneTimelineHref = (positionHref: string, box: string, address: string): string =>
  `${positionHref}${positionHref.includes("?") ? "&" : "?"}box=${encodeURIComponent(box)}&by=${address.toLowerCase()}`;

/** A one map line's timeline filter (`?box=<selection>&by=<address>`,
 *  ui-jobs 998), as Liquity V2's place pages take a route's
 *  (components/shared/rail-map/route-filter.tsx): the line's transactions
 *  on the map of `by`, and the notice's words. */
export interface AaveBoxFilter {
  txs: string[];
  /** The route's name ("Supply"), where the line is a route. */
  route: string | null;
  /** The words in place of "on the <map>’s <route> route". */
  onWords?: string;
  /** "Aave V3 map", "SparkLend map". */
  mapName: string;
}

/** The cover's sheet: the covered reserves on the map, by market. Without
 *  the roster the map holds only the reserves the answer names, so the
 *  sentence names them as the map's. */
export function aaveOneCoverWords(one: AaveOneMapState): string {
  const on = one.deployment.markets
    .flatMap((m) => {
      const xs = one.reserves.filter((r) => r.market === m.key && r.covered).map((r) => r.symbol);
      return xs.length > 0 ? [`${m.name}’s ${railAnd(xs)}`] : [];
    })
    .join(", and on ");
  const who = one.rosterRead === false ? `Of the reserves on this map, ${one.deployment.cover}` : one.deployment.cover;
  return `${who} covers bad debt on ${on}. Bad debt is what a liquidation leaves once an account has no collateral left.`;
}

/** "USDC, USDT, WETH and GHO". */
export const railAnd = (xs: readonly string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? "");

/** The transactions of the line `box` names: a reserve's Supply or Borrow
 *  (the address's own moves, as the map counts them), its repay with
 *  aTokens, Other addresses, or a liquidation's act. Null where it names
 *  none, or none of its transactions were read. A service line has no
 *  timeline (decision 0075 point 8), so it names none. */
export function aaveOneBoxFilter(
  dep: AaveRailDeployment,
  models: Pick<AaveOneModels, "whole" | "own" | "atoken">,
  one: AaveOneMapState,
  box: string | null | undefined,
): AaveBoxFilter | null {
  if (!box) return null;
  const mapName = `${dep.name} map`;
  const out = (txs: readonly string[] | undefined, route: string | null, onWords?: string): AaveBoxFilter | null =>
    txs && txs.length > 0
      ? { txs: txs.map((t) => t.toLowerCase()), route, ...(onWords ? { onWords } : {}), mapName }
      : null;
  const symbol = (k: string) => one.reserves.find((r) => r.key === k)?.symbol ?? k;
  const own = /^route:(supply|borrow):(.+)$/.exec(box);
  if (own)
    return out(
      models.own.routes[`${own[1]}:${own[2]}`]?.txs,
      `${symbol(own[2])} ${own[1] === "supply" ? "Supply" : "Borrow"}`,
    );
  const at = /^route:atoken:(.+)$/.exec(box);
  if (at)
    return out(
      models.atoken.routes[`supply:${at[1]}`]?.txs,
      null,
      `where this address repaid ${symbol(at[1])} debt with ${dep.aToken}s`,
    );
  const liq = /^liquidation:(.+)$/.exec(box);
  if (liq) {
    const l = one.liquidations.find((x) => x.id === liq[1]);
    const what = [
      ...(l?.repaid ? [`repaying this address’s ${symbol(l.repaid)} debt`] : []),
      ...(l?.seized ? [`taking ${symbol(l.seized)} from its supply`] : []),
    ].join(" and ");
    return out(l?.txs, null, `where another address liquidated this address${what ? `, ${what}` : ""}`);
  }
  return null;
}

export function aaveOneMapState(
  dep: AaveRailDeployment,
  reserves: readonly AaveRailReserve[],
  answer: AaveRailAnswer,
  models: AaveOneModels,
  address: string,
  positionHref: (market: string) => string,
  /** Whether the markets page's roster was read: without it the reserves
   *  are only those the answer names, so one market listing a token does
   *  not settle a transfer's market. */
  rosterRead = true,
): AaveOneMapState {
  const one = models.whole.tx != null;
  const marketOf = (k: string) => reserves.find((r) => r.key === k)?.market ?? dep.markets[0]?.key ?? "";
  const timeline = (box: string, market: string, n: number) =>
    n > 0 && !one ? aaveOneTimelineHref(positionHref(market), box, address) : null;
  const routes: Record<string, AaveOneRoute> = {};
  const from = (m: RailModel, id: string, as: string) => {
    const r = m.routes[id];
    if (!r) return;
    const n = r.txs.length;
    routes[as] = {
      // A route the address used only through another part is untouched
      // on its own line.
      state: r.state === "used" && n === 0 ? "untouched" : r.state,
      n,
      words: r.state === "used" ? railRouteMarkWords(r.marks, r.place).join(", ") : r.status,
      timeline: r.market ? timeline(`route:${as}`, marketOf(r.market), n) : null,
    };
  };
  for (const r of reserves) {
    from(models.own, `supply:${r.key}`, `supply:${r.key}`);
    from(models.own, `borrow:${r.key}`, `borrow:${r.key}`);
    const at = models.atoken.routes[`supply:${r.key}`];
    const n = at?.txs.length ?? 0;
    if (n > 0)
      routes[`atoken:${r.key}`] = {
        state: "used",
        n,
        words: `${railTxWords(n)} repaid ${r.symbol} debt with ${dep.aToken}s`,
        timeline: timeline(`route:atoken:${r.key}`, r.market, n),
      };
    // A Supply lit by a repay with aTokens alone opens that repay's timeline.
    const s = routes[`supply:${r.key}`];
    if (n > 0 && s && s.n === 0) s.timeline = routes[`atoken:${r.key}`].timeline;
  }
  from(models.whole, "transfers", "transfers");
  // Other addresses: a transfer's leg names its token and not its market,
  // so the line never filters (the manager's ruling for ui-jobs 998, until
  // the answer carries the market). Its sheet links each market that lists
  // a token the transfers moved, unfiltered; a one-market deployment always
  // links its market, and without the roster every market is linked.
  const tr = routes.transfers;
  if (tr) {
    tr.timeline = null;
    // No count either: the sheet opens on its sections.
    tr.words = "";
    const tokens = new Set(
      (answer.rows ?? []).flatMap((row) =>
        row.routes.filter((h) => h.kind === "transfers").flatMap((h) => h.legs.map((l) => l.reserve.toLowerCase())),
      ),
    );
    const listing = (t: string) => reserves.filter((r) => r.address.toLowerCase() === t);
    const caveat = "A transfer names its token but not its market";
    const each = "Each link opens one market’s whole timeline.";
    if (tr.n > 0 && !one && tokens.size > 0) {
      // One market: every transfer is that market’s, whatever the roster
      // holds. Without the roster, several markets are each linked: the map
      // then holds only the reserves the answer names.
      if (dep.markets.length === 1) {
        tr.places = [{ label: `${dep.markets[0].name} position`, href: positionHref(dep.markets[0].key) }];
        tr.placesWords = `The link opens ${dep.markets[0].name}’s whole timeline.`;
      } else if (!rosterRead) {
        tr.places = dep.markets.map((m) => ({ label: `${m.name} position`, href: positionHref(m.key) }));
        tr.placesWords = `${caveat}, and the list of each market’s reserves did not load. ${each}`;
      } else {
        // Each market that lists a token the roster knows keeps its link, so a
        // token listed in several markets links each of them; a token the
        // roster does not list is said to have no known market.
        const known = [...tokens].filter((t) => listing(t).length > 0);
        const unknown = known.length < tokens.size;
        const could = dep.markets.filter((m) => known.some((t) => listing(t).some((r) => r.market === m.key)));
        tr.places = could.map((m) => ({ label: `${m.name} position`, href: positionHref(m.key) }));
        const shared = [
          ...new Set(
            known
              .map(listing)
              .filter((rs) => new Set(rs.map((r) => r.market)).size >= 2)
              .map((rs) => rs[0].symbol),
          ),
        ];
        const name = (k: string) => dep.markets.find((m) => m.key === k)?.name ?? k;
        const clauses = [
          ...(shared.length > 0
            ? [
                `${railAnd(shared)} ${shared.length === 1 ? "is" : "are"} listed in ${railAnd(
                  [
                    ...new Set(
                      known
                        .flatMap(listing)
                        .filter((r) => shared.includes(r.symbol))
                        .map((r) => r.market),
                    ),
                  ].map(name),
                )}`,
              ]
            : []),
          ...(unknown
            ? ["a token these transfers moved is not among this map’s reserves, so its market is unknown"]
            : []),
        ];
        const links =
          could.length === 0 ? "" : could.length === 1 ? `The link opens ${could[0].name}’s whole timeline.` : each;
        const first =
          clauses.length === 0
            ? could.length === 1
              ? ""
              : `${caveat}.`
            : clauses.length === 1
              ? `${caveat}, and ${clauses[0]}.`
              : `${caveat}. ${clauses[0]}; ${clauses[1]}.`;
        tr.placesWords = [first, links].filter(Boolean).join(" ");
      }
    }
  }
  from(models.whole, "rewards", "rewards");

  // The liquidations, one act per pair of reserves.
  const pairs = new Map<string, AaveOneLiquidation>();
  const rows = (answer.rows ?? []).filter((r) => !one || r.hash === models.whole.tx?.hash);
  const keyOf = (market: string | null, address: string | null) =>
    reserves.find((x) => x.market === market && x.address === address)?.key ?? null;
  for (const row of answer.rows == null || models.whole.gap ? [] : rows) {
    const hits = row.routes.filter((h) => aaveOnePartOf(h, row) === "liquidation");
    if (hits.length === 0) continue;
    const seized = hits.find((h) => h.kind === "supply");
    const repaid = hits.find((h) => h.kind === "borrow");
    const s = seized ? keyOf(seized.market, seized.reserve) : null;
    const d = repaid ? keyOf(repaid.market, repaid.reserve) : null;
    if (!s && !d) continue;
    const id = `${s ?? "none"}~${d ?? "none"}`;
    const p = pairs.get(id) ?? { id, seized: s, repaid: d, txs: [], timeline: null };
    if (!p.txs.includes(row.hash)) p.txs.push(row.hash);
    pairs.set(id, p);
  }
  const liquidations = [...pairs.values()].map((p) => ({
    ...p,
    timeline: timeline(`liquidation:${p.id}`, marketOf(p.seized ?? p.repaid ?? ""), p.txs.length),
  }));

  const collateral: AaveOneMapState["collateral"] = {};
  const emode: AaveOneMapState["emode"] = {};
  for (const m of models.whole.stationMarks ?? []) {
    const c = /^collateral:(.+)$/.exec(m.id);
    if (c && !m.notCounted) collateral[c[1]] = { on: !m.off, n: m.changes ?? m.txs.length };
    const e = /^emode:(.+)$/.exec(m.id);
    if (e && m.stateLine && m.stateLine !== "E-Mode off")
      emode[e[1]] = { text: m.stateLine, n: m.changes ?? m.txs.length };
  }
  const delegates: AaveOneMapState["delegates"] = {};
  for (const f of models.whole.footpaths ?? []) {
    const d = /^delegate:(.+)$/.exec(f.id);
    if (!d) continue;
    const short = /(0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4})$/.exec(f.name)?.[1] ?? "";
    delegates[d[1]] = {
      id: f.id,
      n: (f.sections ?? []).reduce((t, x) => t + x.n, 0),
      role: /delegates$/.test(f.name) ? f.name.replace(/\s*0x.*$/, "") : "Credit delegate",
      sub: short,
      words: f.words,
    };
  }
  const badDebt = reserves.filter((r) => models.whole.signals.includes(`bad-debt:${r.key}`)).map((r) => r.key);

  const used: Record<string, boolean> = {};
  for (const r of reserves) {
    const k = r.key;
    used[k] =
      ["supply", "borrow", "atoken"].some((x) => routes[`${x}:${k}`]?.state === "used") ||
      liquidations.some((l) => l.seized === k || l.repaid === k) ||
      delegates[k] != null ||
      (collateral[k]?.n ?? 0) > 0 ||
      badDebt.includes(k);
  }
  const covered = (r: AaveRailReserve) =>
    dep.cover != null && (dep.covered == null || (dep.covered[r.market] ?? []).includes(r.address));
  return {
    gap: models.whole.gap,
    rosterRead,
    deployment: {
      id: dep.id,
      name: dep.name,
      house: dep.house,
      aToken: dep.aToken,
      cover: dep.cover,
      markets: dep.markets.map((m) => ({ key: m.key, name: m.name })),
    },
    reserves: reserves.map((r) => ({
      key: r.key,
      market: r.market,
      address: r.address,
      symbol: r.symbol,
      bonus: r.bonus ?? null,
      reserveFactor: r.reserveFactor ?? null,
      covered: covered(r),
    })),
    used,
    routes,
    liquidations,
    collateral,
    delegates,
    emode,
    badDebt,
  };
}

// ── The drawing ─────────────────────────────────────────────────────────────

const C = RAIL_ONE_COMPACT;

/** The station's rows below its top, compact (decision 0075 point 9): the
 *  liquidations' stop, then a block per reserve from `first`, each its head
 *  (the symbol; a greyed block's names on a `line` under it, its rows that
 *  much lower), Supply and Debt a row under it (a reserve's block has no
 *  head: Supply `bare` under its top); under the last block the
 *  interest's stop and the suppliers' share's (`loop`, `share`), then the
 *  foot. A head only names (point 10). Markets one step apart, a market's
 *  heading 34 above its station. */
export const AAVE_ONE_BAND = {
  liq: 26,
  first: 44,
  head: 10,
  line: 34,
  supply: 52,
  bare: 30,
  debt: 52 + C.row,
  block: 52 + C.row + 24,
  loop: 16,
  share: 40,
  foot: 18,
  gap: C.bandGap,
  heading: 34,
} as const;

const BAND_X = 256;
/** A route's count on its level run. */
const PIP_X = BAND_X + 34;
/** The market's one station: every reserve's Supply and Debt end on it, a
 *  circle each, joined as one interchange (Miles, 11 Dec 2026). */
const SX = 600;
/** A repay with aTokens' pair, left of the station between its reserve's
 *  Supply and Debt. */
const AT_X = SX - 32;
/** The interest's split. */
const SPLIT_X = SX + 3 * C.lane;
/** The station's east edge, past the △ counts on the liquidations' line. */
const BAND_W = SPLIT_X + 56 - BAND_X;
/** A block's east edge, short of the station. */
const BLOCK_W = SX - 24 - BAND_X;
/** A line's name ends this far left of the station, its symbols after,
 *  clear of the station at the overview, where words take the most room. */
const NAME_X = SX - 72;
/** The trunks drawn once, from where the stations end (decision 0075 point
 *  9): the Liquidators a trunk step past the east edge, the cover and the
 *  Treasury each a step further. */
const LIQ_X = BAND_X + BAND_W + C.trunk;
const COVER_X = LIQ_X + C.trunkStep;
/** The Liquidators' station over the cover's where both stand at the first
 *  market, clear of its name at the overview. */
const LIQ_RISE = 28;
const TOP = 48;
/** The address's row: its x, and the routes out's turns. */
const RX = 228;
const LANE = 14;
const CH = 10;
const REWARD_X = BAND_X + 150;
/** An interchange's two nodes, as the address's stem is spaced. */
const NODE_STEP =
  2 * (RAIL_ONE_STATION.r + RAIL_ONE_STATION.ring / 2) + 2 * (RAIL_ONE_STATION.r - RAIL_ONE_STATION.ring / 2);

/** Up to this many of a greyed block's names, then "+N". */
const NAMES_SHOWN = 7;

export function aaveOneMapView(state: AaveOneMapState): RailOneMapView {
  const dep = state.deployment;
  const B = AAVE_ONE_BAND;
  const route = (id: string): AaveOneRoute =>
    state.routes[id] ?? { state: "untouched", n: 0, words: "", timeline: null };
  const own = (select: string, at: Pt, r: AaveOneRoute, group: string | null): RailOneCount => ({
    select,
    at,
    n: r.n,
    tone: "own",
    group,
    words: r.words,
  });
  const hasCover = state.reserves.some((r) => r.covered);
  const TRE_X = (hasCover ? COVER_X : LIQ_X) + C.trunkStep;

  const zones: RailZone[] = [];
  const bands: RailOneBand[] = [];
  const stations: RailOneStation[] = [];
  const tracks: RailOneTrack[] = [];
  const lanes: RailOneLane[] = [];
  const parties: RailOneParty[] = [];
  const rates: RailOneRate[] = [];
  const counts: RailOneCount[] = [];
  const texts: RailOneText[] = [];

  /** A block inside a market's station: a reserve the address used, or the
   *  market's unused ones. Each is a band: its head, its card, its focus. */
  interface Block {
    key: string;
    Z: number;
    /** Where its rows count from: its top, a line lower under a names line. */
    T: number;
    h: number;
    used: boolean;
    reserve: AaveOneMapState["reserves"][number] | null;
    others: AaveOneMapState["reserves"];
    covered: boolean;
  }
  /** A market's one station: its box, its blocks, its stops. */
  interface Market {
    key: string;
    name: string;
    Z: number;
    h: number;
    used: boolean;
    blocks: Block[];
    /** The liquidations' stop, the interest's and the suppliers' share's. */
    yL: number;
    yP: number;
    yS: number;
  }
  const markets: Market[] = [];
  let y = TOP;
  for (const m of dep.markets) {
    const rs = state.reserves.filter((r) => r.market === m.key);
    if (rs.length === 0) continue;
    // The market's heading, its E-Mode mark after it while on.
    const e = state.emode[m.key];
    texts.push({
      text: m.name.toUpperCase(),
      at: [BAND_X, y + 12],
      anchor: "start",
      group: null,
      kind: "caps",
      after: "market",
      ...(e
        ? {
            mark: {
              glyph: "bolt" as const,
              text: e.text,
              select: `mark:emode:${m.key}`,
              label: `${e.text} in ${m.name}${e.n > 0 ? `, switched ${e.n.toLocaleString("en-US")} time${e.n === 1 ? "" : "s"}` : ""}`,
            },
          }
        : {}),
    });
    y += B.heading;
    const Z = y;
    const blocks: Block[] = [];
    let by = Z + B.first;
    // A reserve's block has no head (its lines' icons name it): Supply
    // `bare` under its top.
    const up = B.supply - B.bare;
    for (const r of rs.filter((x) => state.used[x.key])) {
      blocks.push({
        key: r.key,
        Z: by,
        T: by - up,
        h: B.block - up,
        used: true,
        reserve: r,
        others: [],
        covered: r.covered,
      });
      by += B.block - up;
    }
    const others = rs.filter((x) => !state.used[x.key]);
    if (others.length) {
      // Its names on a line under the title.
      blocks.push({
        key: `other-${m.key}`,
        Z: by,
        T: by + B.line,
        h: B.block + B.line,
        used: false,
        reserve: null,
        others,
        covered: others.some((x) => x.covered),
      });
      by += B.block + B.line;
    }
    const lastDebt = blocks.at(-1)!.T + B.debt;
    const yP = lastDebt + B.loop + B.share / 2;
    const yS = yP + B.share / 2;
    const h = yS + B.foot - Z;
    markets.push({
      key: m.key,
      name: m.name,
      Z,
      h,
      used: blocks.some((b) => b.used),
      blocks,
      yL: Z + B.liq,
      yP,
      yS,
    });
    y = Z + h + B.gap;
  }
  const first = markets[0];
  const last = markets[markets.length - 1];
  const blocks = markets.flatMap((m) => m.blocks);
  /** Where the stations end; the rewards' row a trunk step under it; the
   *  Treasury a trunk step under the last reserve factor, the lowest line
   *  its trunk collects. */
  const BOTTOM = y - B.gap;
  const FOOT = BOTTOM + C.trunk;
  const TRE_Y = last ? last.yP + C.trunk : FOOT;
  /** The trunks' stations at the top of the first market each serves,
   *  their names just above it (decision 0075 point 9); the Liquidators a
   *  step up where the cover's stands there too. */
  const coverFirst = markets.find((m) => m.blocks.some((b) => b.covered));
  const COVER_Y = coverFirst ? coverFirst.Z : TOP;
  const LIQ_Y = first ? first.Z - (hasCover && coverFirst === first ? LIQ_RISE : 0) : TOP;

  // ── Drawn once: the Liquidators, the cover, the Treasury ──
  /** A market's liquidations: those whose seized or repaid reserve is one
   *  of its blocks. A liquidation acts on the market's one account. */
  const actsOf = (m: Market) =>
    state.liquidations.filter((l) => m.blocks.some((b) => b.used && (l.seized === b.key || l.repaid === b.key)));
  const hitRows = markets.filter((m) => actsOf(m).length > 0).map((m) => m.yL);
  const lowHit = hitRows.length ? Math.max(...hitRows) : null;
  const liqEnd = last ? last.yL : TOP;
  // The Liquidators' trunk, cased as their act: in its tone down to the
  // lowest market a liquidation reached, idle below it, that stretch
  // starting where the bend leaves the trunk and drawn under it (as Liquity
  // V2's redemption trunk).
  if (lowHit != null)
    lanes.push({
      id: "liq-trunk:hot",
      select: "station:liquidators",
      group: null,
      look: "critical",
      dashed: true,
      points: [
        [LIQ_X, LIQ_Y],
        [LIQ_X, lowHit],
      ],
      way: "two",
      label: "",
      labelAt: [LIQ_X, LIQ_Y],
    });
  if (lowHit == null || lowHit < liqEnd)
    lanes.push({
      id: "liq-trunk:idle",
      select: "station:liquidators",
      group: null,
      look: "idle",
      dashed: true,
      points: [
        [LIQ_X, lowHit != null ? lowHit - RAIL_ONE_LANE_BEND : LIQ_Y],
        [LIQ_X, liqEnd],
      ],
      way: "two",
      label: "",
      labelAt: [LIQ_X, LIQ_Y],
    });
  stations.push({
    id: "liquidators",
    select: "station:liquidators",
    group: null,
    at: [LIQ_X, LIQ_Y],
    shape: "pill",
    label: "Liquidators",
    name: { side: "above", at: [LIQ_X, LIQ_Y] },
  });
  const coverLow = Math.max(...blocks.filter((b) => b.covered).map((b) => b.T + B.debt), -Infinity);
  if (hasCover && dep.cover) {
    const bad = state.badDebt.some((k) => state.reserves.find((r) => r.key === k)?.covered);
    lanes.push({
      id: "cover-trunk",
      select: "station:cover",
      group: null,
      look: bad ? "lane" : "idle",
      points: [
        [COVER_X, COVER_Y],
        [COVER_X, coverLow],
      ],
      way: "one",
      label: "",
      labelAt: [COVER_X, COVER_Y],
    });
    stations.push({
      id: "cover",
      select: "station:cover",
      group: null,
      at: [COVER_X, COVER_Y],
      shape: "pill",
      label: dep.cover,
      name: { side: "right", at: [COVER_X, COVER_Y] },
    });
  }
  if (first) {
    lanes.push({
      id: "treasury-trunk",
      select: "station:treasury",
      group: null,
      look: markets.some((m) => m.used) ? "lane" : "idle",
      head: "down",
      points: [
        [TRE_X, first.yP],
        [TRE_X, TRE_Y],
      ],
      way: "one",
      label: "",
      labelAt: [TRE_X, TRE_Y],
    });
    stations.push({
      id: "treasury",
      select: "station:treasury",
      group: null,
      at: [TRE_X, TRE_Y],
      shape: "pill",
      label: "Treasury",
      name: { side: "below", at: [TRE_X, TRE_Y], align: "end" },
    });
  }

  // ── The markets ──
  for (const mk of markets) {
    const { Z, key: m, used: mUsed } = mk;
    const mg = `market-${m}`;
    const mLook: RailOneLook = mUsed ? "lane" : "idle";
    zones.push({ id: `band:${m}`, box: { x: BAND_X, y: Z, w: BAND_W, h: mk.h }, ...(mUsed ? {} : { dim: true }) });
    const stops: Pt[] = [[SX, mk.yL]];

    for (const b of mk.blocks) {
      const { key: k, used, T } = b;
      const g = k;
      const sy = T + B.supply;
      const dy = T + B.debt;
      const r = b.reserve;
      const names = b.others.map((x) => x.symbol);
      bands.push({
        key: k,
        symbol: r ? r.symbol : mk.name,
        used,
        // Ending short of the station, so a greyed block's names stop
        // before its line.
        box: { x: BAND_X, y: b.Z, w: BLOCK_W, h: b.h },
        head: [BAND_X + 10, b.Z + B.head],
        ...(r
          ? // Its lines' icons name the reserve (Miles, ui-jobs 998).
            { bare: true as const }
          : {
              // "other" while a reserve of the market is drawn above it;
              // alone (a market unused, or every market under a gap), its
              // count.
              title: `${names.length} ${mUsed ? "other " : ""}${mk.name} reserve${names.length === 1 ? "" : "s"}`,
              idleWords: state.gap ? ", not counted" : ", not used by this address",
              names: [
                ...names.slice(0, NAMES_SHOWN),
                ...(names.length > NAMES_SHOWN ? [`+${names.length - NAMES_SHOWN}`] : []),
              ].join(" · "),
              icons: names.slice(0, 4),
            }),
      });

      // A repay with aTokens spends this reserve's supply, so it lights
      // Supply too; Supply's count stays the address's supply moves.
      const spent = r != null && route(`atoken:${k}`).state === "used";
      // The address's routes: Supply a blue strand, Borrow a green one, each
      // ending on the market's station.
      for (const [kind, side, at] of [
        ["supply", "collateral", sy],
        ["borrow", "debt", dy],
      ] as const) {
        const id = `${kind}:${k}`;
        const rt = r ? route(id) : { state: "untouched" as RailRouteState, n: 0, words: "", timeline: null };
        tracks.push({
          route: id,
          select: `route:${id}`,
          group: g,
          look: rt.state === "used" || (kind === "supply" && spent) ? "own" : "idle",
          points: [
            [BAND_X, at],
            [SX, at],
          ],
          strands: railStrands([side]),
          pill: [PIP_X, at],
          // A reserve's icon as its stop, the count over it.
          ...(r ? { icon: r.symbol } : {}),
          // Under a gap no route is counted, a greyed block's too: dotted
          // (decision 0075 point 6), where solid would say not used.
          ...(rt.state === "not-counted" || state.gap ? { dotted: true as const } : {}),
        });
        if (rt.state === "used") counts.push(own(`route:${id}`, [PIP_X, at], rt, g));
        stops.push([SX, at]);
      }

      // Supply and Debt: each its line's stop on the market's station,
      // named before it, its settings and third parties after the name.
      const st = (id: string, at: number, label: string): RailOneStation => ({
        id: `${id}:${k}`,
        select: `station:${id}:${k}`,
        group: g,
        at: [SX, at],
        shape: "pill",
        label,
        name: { side: "above", at: [NAME_X, at], align: "end" },
        symbols: "after",
        ...(used ? {} : { idle: true as const }),
      });
      stations.push(st("supply", sy, "Supply"), st("debt", dy, "Debt"));

      // A setting or a third party after its line's name (decision 0075
      // point 3): collateral on Supply, a credit delegate on Debt.
      const c = state.collateral[k];
      if (r && c && (c.on || c.n > 0))
        rates.push({
          select: `mark:collateral:${k}`,
          group: g,
          station: `station:supply:${k}`,
          at: [NAME_X, sy],
          own: c.n,
          delegates: [],
          glyph: "tick",
          ...(c.on ? {} : { off: true as const }),
          label: `Collateral ${c.on ? "on" : "off"} now${c.n > 0 ? `, switched ${c.n.toLocaleString("en-US")} time${c.n === 1 ? "" : "s"}` : ""}`,
        });
      const d = state.delegates[k];
      if (r && d)
        parties.push({
          id: d.id,
          group: g,
          role: d.role,
          sub: d.sub,
          counted: true,
          words: d.words,
          does: "borrowed on this address’s credit",
          n: d.n,
          station: `station:debt:${k}`,
          at: [NAME_X, dy],
        });

      // A repay with aTokens: its own blue and green pair from Supply to
      // Debt (decision 0075 point 7), left of the station.
      const at = route(`atoken:${k}`);
      if (r && at.state === "used") {
        // Over the middle, clear of Debt's name over its line.
        const mid = sy + Math.round((dy - sy) / 2) - 8;
        tracks.push({
          route: `atoken:${k}`,
          select: `route:atoken:${k}`,
          group: g,
          look: "own",
          points: [
            [AT_X, sy],
            [AT_X, dy],
          ],
          // Blue left of green, as Supply sits over Debt.
          strands: railStrands(["debt", "collateral"]),
          pill: [AT_X, mid],
        });
        counts.push({ ...own(`route:atoken:${k}`, [AT_X, mid], at, g), side: "left" });
        texts.push({
          text: `repay with ${dep.aToken}s`,
          at: [AT_X - 50, mid],
          anchor: "end",
          group: g,
          select: `route:atoken:${k}`,
        });
      }

      // The cover's branch into Debt, on the reserves it covers alone.
      if (b.covered && dep.cover) {
        const covered = r ? [] : b.others.filter((x) => x.covered).map((x) => x.symbol);
        const bad = r != null && state.badDebt.includes(k);
        lanes.push({
          id: `cover:${k}`,
          select: `lane:cover:${k}`,
          group: g,
          look: bad ? "lane" : "idle",
          points: [
            [COVER_X, dy],
            [SX, dy],
          ],
          way: "one",
          label: r ? "covers bad debt" : `covers ${railAnd(covered)}`,
          labelAt: [SX + 12, dy - 9],
          labelNear: true,
          anchor: "start",
          ...(dy < liqEnd ? { bridges: [[LIQ_X, dy] as Pt] } : {}),
        });
      }
    }

    // The market's one account: the liquidations' line in at its top, every
    // reserve's lines, and the interest's loop at its foot, one station.
    stops.push([SX, mk.yP], [SX, mk.yS]);
    stations.push({
      id: `market:${m}`,
      select: `station:market:${m}`,
      group: null,
      at: [SX, (mk.yL + mk.yS) / 2],
      shape: "pill",
      stops,
      label: "",
      title: `${mk.name} market`,
      ...(mUsed ? {} : { idle: true as const }),
    });

    // The pool's loop, service lines all (decision 0075 point 8), once for
    // the market: borrowers' interest out to the split, the suppliers' share
    // back, the reserve factor on to the Treasury.
    stations.push({
      id: `split:${m}`,
      select: `station:split:${m}`,
      group: null,
      at: [SPLIT_X, mk.yP],
      shape: "dot",
      label: "",
      title: "Interest split",
      ...(mUsed ? {} : { idle: true as const }),
    });
    lanes.push(
      {
        id: `interest:${m}`,
        select: `lane:interest:${m}`,
        group: null,
        look: mLook,
        head: "right",
        points: [
          [SX, mk.yP],
          [SPLIT_X, mk.yP],
        ],
        way: "one",
        label: mUsed ? "interest" : "",
        // From the near zoom, as Liquity V2's "liquidations" (ui-jobs 1000).
        labelNear: true,
        labelAt: [(SX + SPLIT_X) / 2, mk.yP - 8],
        anchor: "middle",
      },
      {
        id: `suppliers:${m}`,
        select: `lane:interest:${m}`,
        group: null,
        look: mLook,
        head: "left",
        points: [
          [SPLIT_X, mk.yP],
          [SPLIT_X, mk.yS],
          [SX, mk.yS],
        ],
        way: "one",
        // Its share in the sheet, not on the map (decision 0075 point 10).
        label: "",
        labelAt: [SPLIT_X - 8, mk.yS],
        anchor: "end",
      },
    );
    const rfCross: Pt[] = [];
    if (mk.yP < liqEnd) rfCross.push([LIQ_X, mk.yP]);
    if (hasCover && mk.yP < coverLow) rfCross.push([COVER_X, mk.yP]);
    lanes.push({
      id: `reserve-factor:${m}`,
      select: `lane:reserve-factor:${m}`,
      group: null,
      look: mLook,
      points: [
        [SPLIT_X, mk.yP],
        [TRE_X, mk.yP],
      ],
      way: "one",
      // The factors in the sheet, not on the map (decision 0075 point 10).
      label: "",
      labelAt: [(SPLIT_X + LIQ_X) / 2, mk.yP - 16],
      anchor: "middle",
      ...(rfCross.length ? { bridges: rfCross } : {}),
      ...(mUsed ? { via: "station:treasury" } : {}),
    });

    // The Liquidators' one line into the market's station, cased as another
    // address's act (decision 0075 point 6): a liquidation acts on the whole
    // account; which reserve it seized and which debt it repaid are in its
    // sheet. Its △ per act on the line, one press for the act.
    const acts = actsOf(mk);
    lanes.push({
      id: `liquidated:${m}`,
      select: acts.length === 1 ? `hit:liquidation:${acts[0].id}` : `lane:liquidated:${m}`,
      group: null,
      look: acts.length ? "critical" : "idle",
      dashed: true,
      points: [
        [LIQ_X, mk.yL],
        [SX, mk.yL],
      ],
      way: "two",
      label: acts.length ? "liquidated" : "",
      // From the near zoom, as Liquity V2's "liquidations" (ui-jobs 1000).
      labelNear: true,
      labelAt: [SX + 12, mk.yL - 9],
      anchor: "start",
      ...(acts.length ? { via: "station:liquidators" } : {}),
    });
    acts.forEach((l, i) =>
      counts.push({
        select: `hit:liquidation:${l.id}`,
        // Under the line, clear of its words over it.
        at: [SPLIT_X + 18 - 44 * i, mk.yL],
        side: "below",
        n: l.txs.length,
        tone: "critical",
        group: mg,
      }),
    );
  }

  // ── Rewards at the foot ──
  const rw = route("rewards");
  tracks.push({
    route: "rewards",
    select: "route:rewards",
    group: null,
    look: rw.state === "used" ? "own" : "idle",
    ...(rw.state !== "used" ? { dotted: true as const } : {}),
    points: [
      [BAND_X, FOOT],
      [REWARD_X, FOOT],
    ],
    name: { text: "Rewards", at: [BAND_X + 8, FOOT] },
    pill: [PIP_X, FOOT],
  });
  stations.push({
    id: "incentives",
    select: "station:incentives",
    group: null,
    at: [REWARD_X, FOOT],
    shape: "pill",
    label: "Rewards controller",
    name: { side: "right", at: [REWARD_X, FOOT] },
  });

  // ── The address ──
  const fan = tracks
    .filter((t) => t.route === "rewards" || /^(supply|borrow):/.test(t.route))
    .sort((a, b) => a.points[0][1] - b.points[0][1]);
  const half = Math.ceil(fan.length / 2);
  const DX = Math.max(72, RX + 30 + LANE * half - BAND_X);
  railOneShift({ zones, bands, stations, tracks, lanes, parties, rates, counts, texts }, DX);
  const { circles, ry: RY } = railOneFan(fan, RX, () => false, FOOT / 2, LANE, CH);
  const HX = RX - NODE_STEP;
  const HY = RY;
  const hub = { at: [RX, RY] as Pt, circles, stem: [HX, HY] as Pt, label: circles[0]?.at ?? ([RX, RY] as Pt) };
  texts.push({
    text: `OUTSIDE ${dep.house.toUpperCase()}`,
    at: [HX - 10, HY - 16],
    anchor: "end",
    group: null,
    kind: "caps",
  });
  const tr = route("transfers");
  let wEnd = 0;
  if (state.routes.transfers) {
    // Its arrow clear of the row's circles.
    const low = Math.max(HY + 70, (circles.at(-1)?.at[1] ?? HY) + 28);
    const end = low + 80;
    wEnd = end;
    tracks.push({
      route: "transfers",
      select: "route:transfers",
      group: null,
      look: tr.state === "used" ? "own" : "idle",
      ...(tr.state === "not-counted" ? { dotted: true as const } : {}),
      holderInk: true,
      leaves: true,
      points: [
        [HX, HY],
        [HX, end],
      ],
    });
    stations.push({
      id: "transfers",
      select: "route:transfers",
      group: null,
      at: [HX, end],
      shape: "arrow",
      label: "Other addresses",
      labelAt: [HX - 10, end - 4],
      anchor: "end",
    });
    // No count on Other addresses (the manager's ruling for ui-jobs 998):
    // its line opens no filtered timeline. The station opens the sheet.
  }

  railOneFinish({ zones, stations, tracks, lanes, counts, hub });

  // The drawing order at the trunks (ui-jobs 1000): a branch under the
  // trunk it merges into, a line crossing a trunk over it through its
  // bridge. In order: the idle liquidation lines, the idle trunk, the
  // liquidated lines, the trunk in its tone, the cover's branches and
  // trunk, the reserve factors, the Treasury trunk; the rest first.
  const layer = (l: RailOneLane) =>
    l.id.startsWith("liquidated:")
      ? l.look === "idle"
        ? 1
        : 3
      : l.id === "liq-trunk:idle"
        ? 2
        : l.id === "liq-trunk:hot"
          ? 4
          : l.id.startsWith("cover:")
            ? 5
            : l.id === "cover-trunk"
              ? 6
              : l.id.startsWith("reserve-factor:")
                ? 7
                : l.id === "treasury-trunk"
                  ? 8
                  : 0;
  lanes.sort((a, b) => layer(a) - layer(b));

  return {
    // The foot under the lowest of the stations, the Rewards controller's
    // and the Treasury's names, and the arrow to other addresses. Right of
    // the Treasury's trunk, the cover's name (the Treasury's ends at its
    // node).
    size: { w: TRE_X + 90 + DX, h: Math.max(BOTTOM, FOOT + 24, TRE_Y + 30, wEnd + 30) + 24 },
    zones,
    bands,
    hub,
    stations,
    tracks,
    lanes,
    parties,
    rates,
    counts,
    texts,
  };
}

/** The band a reserve's key centres: its own where the address used it,
 *  else its market's greyed band (`other-<market>`); null where none. */
export function aaveOneFocus(state: AaveOneMapState, key: string | null | undefined): string | null {
  if (!key) return null;
  if (state.used[key]) return key;
  const r = state.reserves.find((x) => x.key === key);
  if (r) return `other-${r.market}`;
  return /^other-/.test(key) ? key : null;
}
