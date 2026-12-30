// The Aave V3 one map's band model (ui-jobs 998, anatomy O13.20), Liquity
// V2's band builder's counterpart (lib/liquity-v2/rail-one-map.ts), drawn by
// the shared one map (lib/shared/rail-map/one-map.ts). SparkLend draws
// through it on its deployment. A market is one account under one health
// factor, so each is one band and one station, its name at the box's foot
// with its E-Mode mark: one Supply line in blue and one Debt line in green,
// each reserve the line moved an icon on it (six at most, then a "+N"
// pill), its count over them; collateral is marked by asset in Supply's
// sheet. What an account can do on its position is drawn in every market,
// muted until used: a repay with aTokens as a blue and green U between
// Supply and Debt, E-Mode, and a credit delegate as a spur hanging from
// Debt left of the protocol bar; under a gap nothing is known unused, so
// every line stands muted (dotted only what Rails cannot see) and E-Mode has
// no mark. Once per market:
// the Liquidators' line into the station on Supply's row, its △ per act;
// the interest paid out of Debt to a split, on to Suppliers and the reserve
// factor to the Treasury, and the interest earned in from Borrowers;
// Umbrella's branch where it covers any of the market's reserves (SparkLend
// has none). On the right, from the boxes' east edge: Umbrella's trunk, the
// Treasury's, the Liquidators' lines under them. The protocol bar marks
// where the protocol starts. Left: the address, Other addresses tapering,
// rewards dotted to the Rewards controller at the foot. A route's count
// holds the address's moves; every coloured line opens its timeline
// (`box=`), a service line its words only. Liquidating others, flash loans
// and the periphery helpers are not drawn yet. Agreed with Miles 8 to 12
// Dec 2026 (rails-ops TO-DO-ui-jobs.md 998); decision 0075 for the line
// patterns and the timelines. Pure, and imports nothing through `@/`.

import type { Pt, RailGap, RailModel, RailRouteState, RailZone } from "../shared/rail-map/types";
import { railStrands } from "../shared/rail-map/layout";
import type {
  RailOneBand,
  RailOneCount,
  RailOneIcon,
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
  railOneDotted,
  railOneFinish,
  railOneShift,
  RAIL_ONE_COMPACT,
  RAIL_ONE_LANE_BEND,
  RAIL_ONE_STATION,
} from "../shared/rail-map/one-map";
import { railRouteMarkWords, railTxWords } from "../shared/rail-map/decision";
import type { AaveRailAnswer, AaveRailHit, AaveRailRow } from "./rail-map";
import type { AaveRailDeployment, AaveRailReserve } from "./rail-map-layout";
import { timesInWords } from "../shared/times-in-words.ts";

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
  deployment: Pick<AaveRailDeployment, "id" | "name" | "house" | "aToken" | "cover" | "markets" | "chainId">;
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
  /** Drawn for no address: the protocol map (ui-jobs 1027). */
  anyone?: true;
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

/** A market's transactions on one side: its reserves' own moves there,
 *  each transaction once, newest first as the reserves list them. */
export function aaveOneMarketTxs(
  own: RailModel,
  reserves: readonly { key: string }[],
  kind: "supply" | "borrow",
): string[] {
  return [...new Set(reserves.flatMap((r) => own.routes[`${kind}:${r.key}`]?.txs ?? []))];
}

/** "USDC, USDT, WETH and GHO". */
export const railAnd = (xs: readonly string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? "");

/** What a transaction lights on the one map (`?tx=`): its market's Supply
 *  or Debt line (one per market since ui-jobs 998), its repay with aTokens,
 *  its liquidation and its transfers; `focus` the first reserve it moved. */
export function aaveOneTxMarks(
  hash: string,
  reserves: readonly AaveRailReserve[],
  models: { whole: RailModel; own: RailModel; atoken: RailModel },
  one: Pick<AaveOneMapState, "liquidations">,
): { marked: string[]; focus: string | null } {
  const marked = new Set<string>();
  let focus: string | null = null;
  const on = (m: RailModel, id: string) => m.routes[id]?.txs.includes(hash) ?? false;
  for (const r of reserves) {
    for (const [m, id, sel] of [
      [models.own, `supply:${r.key}`, `route:supply:${r.market}`],
      [models.own, `borrow:${r.key}`, `route:borrow:${r.market}`],
      [models.atoken, `supply:${r.key}`, `route:atoken:${r.key}`],
    ] as const)
      if (on(m, id)) {
        marked.add(sel);
        focus ??= r.key;
      }
  }
  for (const l of one.liquidations)
    if (l.txs.includes(hash)) {
      marked.add(`hit:liquidation:${l.id}`);
      focus ??= l.seized ?? l.repaid;
    }
  if (on(models.whole, "transfers")) marked.add("route:transfers");
  return { marked: [...marked], focus };
}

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
  // A market's line: its reserves' moves on that side.
  const mk = own && one.deployment.markets.find((m) => m.key === own[2]);
  if (own && mk)
    return out(
      aaveOneMarketTxs(
        models.own,
        one.reserves.filter((r) => r.market === mk.key),
        own[1] as "supply" | "borrow",
      ),
      `${mk.name} ${own[1] === "supply" ? "Supply" : "Borrow"}`,
    );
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
  // Each market's Supply and Debt lines (one per side, Miles 11 Dec 2026):
  // the address's own moves on any of its reserves, each transaction once.
  for (const m of dep.markets) {
    const rs = reserves.filter((r) => r.market === m.key);
    for (const kind of ["supply", "borrow"] as const) {
      const txs = aaveOneMarketTxs(models.own, rs, kind);
      const n = txs.length;
      const assets = rs.filter((r) => routes[`${kind}:${r.key}`]?.state === "used").map((r) => r.symbol);
      if (n > 0)
        routes[`${kind}:${m.key}`] = {
          state: "used",
          n,
          words: `${railTxWords(n)} on ${railAnd(assets)}`,
          timeline: timeline(`route:${kind}:${m.key}`, m.key, n),
        };
      else if (kind === "supply") {
        // Lit by a repay with aTokens alone: that repay's timeline.
        const at = rs.map((r) => routes[`atoken:${r.key}`]).find((x) => x != null);
        if (at) routes[`supply:${m.key}`] = { state: "untouched", n: 0, words: "", timeline: at.timeline };
      }
    }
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
      ...(dep.chainId != null ? { chainId: dep.chainId } : {}),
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

/** A market's rows below its top, compact (decision 0075 point 9): the
 *  liquidations' stop, Supply and Debt a row apart (one line each, its
 *  assets' icons on it), then the interest's stop and the suppliers'
 *  share's (`loop`, `share`), then the foot. Markets one step apart, a
 *  market's name inside its box at its top left (Miles, 11 Dec 2026). */
export const AAVE_ONE_BAND = {
  liq: 40,
  supply: 40,
  debt: 40 + C.row,
  loop: 16,
  share: 40,
  foot: 18,
  gap: C.bandGap,
  heading: 0,
  /** The market's name's baseline over its box's foot, and its indent
   *  (Miles, 12 Dec 2026). */
  name: 14,
  indent: 16,
} as const;

const BAND_X = 256;
/** The first asset's icon on a line; the next a step right. */
const PIP_X = BAND_X + 34;
export const AAVE_ICON_STEP = 44;
/** A line's assets' icons bunched in a row, overlapping, under one count
 *  for the line (Miles, 11 Dec 2026); its sheet splits the count by asset. */
export const AAVE_BUNCH_STEP = 12;
/** The step between interest's dots, overlapped as a bunch of icons is. */
export const AAVE_SMALL_STEP = 5.5;
/** The most icons a line draws; past it, one fewer and a "+N" pill for the
 *  rest, so the station sits close after them (Miles, 12 Dec 2026). */
export const AAVE_ICONS_MAX = 6;
/** The icons a line of `n` assets draws. */
export const aaveIconsShown = (n: number) => (n > AAVE_ICONS_MAX ? AAVE_ICONS_MAX - 1 : n);
/** A "+N" pill's centre past its line's last icon's. */
const MORE_PAST = 20;
/** A line's name ends this far past its last icon, clear of its count. */
const NAME_PAST_ICONS = 70;
/** Half the room a line's name takes: Supply's and Debt's centre this far
 *  before where the longer ends. */
const NAME_HALF = 24;
/** A symbol's room after a line's name, past the first's. */
const SYMBOL_W = 48;
/** The longest name written up a credit delegate's spur. */
const DELEGATE_NAME_MAX = 14;
/** A repay with aTokens' level run along Supply and Debt before its turn. */
const AT_RUN = 40;
const TOP = 48;
/** A one-market map's stubs: a row each, and how far past the bar each runs. */
const STUB_STEP = 36;
const STUB_LEN = 120;
/** The address's bar's right edge, where its lines leave; left of it,
 *  room for Other addresses' spur. The protocol's bar `GAP_X` past it; a
 *  market's Supply and Debt leaving `PAIR` apart, parting `PART_X` out. */
const RX = 168;
const GAP_X = 104;
const PAIR = 14;
const PART_X = 18;
const REWARD_X = BAND_X + 150;
/** An interchange's two nodes, as the address's stem is spaced. */
const NODE_STEP =
  2 * (RAIL_ONE_STATION.r + RAIL_ONE_STATION.ring / 2) + 2 * (RAIL_ONE_STATION.r - RAIL_ONE_STATION.ring / 2);
/** Supply's and Debt's 45° bends into the station: their rows a step from
 *  the middle, their circles a node either side of it. */
const BEND = (AAVE_ONE_BAND.debt - AAVE_ONE_BAND.supply) / 2 - NODE_STEP / 2;

/** The reserves a market's Supply or Debt carries, each its icon on the
 *  line: those the address moved on that side. A reserve reached only another way (a repay with
 *  aTokens, a collateral switch, a liquidation, a credit delegate, bad
 *  debt) has its own line or mark and no icon here (Miles, 11 Dec 2026). */
export function aaveOneSideReserves(
  state: AaveOneMapState,
  market: string,
  kind: "supply" | "borrow",
): AaveOneMapState["reserves"] {
  return state.reserves.filter((r) => {
    const rt = state.routes[`${kind}:${r.key}`];
    return r.market === market && rt?.state === "used" && rt.n > 0;
  });
}

/** The reserves of a market the address pays interest in (those it
 *  borrowed, or a delegate borrowed on its credit) or earns it in (those it
 *  supplied, or held as aTokens): the icons on its interest's lines, and the
 *  rows of their sheets (Miles, 11 Dec 2026). */
export function aaveOneInterestIn(
  state: AaveOneMapState,
  market: string,
  way: "paid" | "earned",
): AaveOneMapState["reserves"] {
  const used = (id: string) => {
    const r = state.routes[id];
    return r?.state === "used" && r.n > 0;
  };
  return state.reserves.filter(
    (r) =>
      r.market === market &&
      (way === "paid"
        ? used(`borrow:${r.key}`) || state.delegates[r.key] != null
        : used(`supply:${r.key}`) || state.routes[`atoken:${r.key}`]?.state === "used"),
  );
}

export function aaveOneMapView(
  state: AaveOneMapState,
  /** `stubs`: the other markets of a one-market map; `anyone`: drawn for
   *  no address, the protocol's map (ui-jobs 1027). */
  opts: { stubs?: readonly AaveOneStub[]; anyone?: true } = {},
): RailOneMapView {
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

  /** A market's one station: its box, its two lines' reserves, its stops. */
  interface Market {
    key: string;
    name: string;
    Z: number;
    h: number;
    used: boolean;
    reserves: AaveOneMapState["reserves"];
    supply: AaveOneMapState["reserves"];
    debt: AaveOneMapState["reserves"];
    covered: boolean;
    /** The liquidations' stop, Supply's, Debt's; the interest paid's row,
     *  the Suppliers' stop and the interest earned's row. */
    yL: number;
    sy: number;
    dy: number;
    /** The station's circles for the liquidations, Supply and Debt. */
    sL: number;
    sS: number;
    sD: number;
    yP: number;
    yS: number;
    yE: number;
  }
  const texts: RailOneText[] = [];
  const markets: Market[] = [];
  let y = TOP;
  for (const m of dep.markets) {
    const rs = state.reserves.filter((r) => r.market === m.key);
    if (rs.length === 0) continue;
    y += B.heading;
    const Z = y;
    const dy = Z + B.debt;
    // The station two touching circles (as Liquity V2's, Miles 11 Dec 2026)
    // centred between Supply and Debt: Supply, the liquidations and the
    // cover into the top one; Debt, the interest paid out and the interest
    // earned in on the bottom one; each line bending at 45° into its circle.
    const mid = Z + (B.supply + B.debt) / 2;
    const at = (i: number) => mid + (i - 1.5) * NODE_STEP;
    const yP = at(2);
    /** The Suppliers' row under the split, and the interest earned's in
     *  from Borrowers under it, each named over its fading end (Miles, 11
     *  Dec 2026). */
    const yS = at(4);
    const yE = at(6);
    const h = Math.max(yE + B.foot, dy + B.foot + B.loop) - Z;
    // The market's name at its box's bottom left, the box's top kept for
    // the counts (Miles, 12 Dec 2026), its E-Mode mark after it: muted
    // while off, as every act the address can take is drawn (the rule,
    // Miles 12 Dec 2026); under a gap its setting is unknown, so no mark.
    const e = state.emode[m.key];
    texts.push({
      text: m.name.toUpperCase(),
      at: [BAND_X + B.indent, Z + h - B.name],
      anchor: "start",
      group: null,
      kind: "caps",
      ...(e
        ? {
            mark: {
              glyph: "bolt" as const,
              text: e.text,
              select: `mark:emode:${m.key}`,
              label: `${e.text} in ${m.name}${e.n > 0 ? `, switched ${timesInWords(e.n)}` : ""}`,
            },
          }
        : state.gap
          ? {}
          : {
              mark: {
                glyph: "bolt" as const,
                text: "E-Mode",
                select: `mark:emode:${m.key}`,
                label: `E-Mode off in ${m.name}`,
                off: true as const,
              },
            }),
    });
    markets.push({
      key: m.key,
      name: m.name,
      Z,
      h,
      used: rs.some((r) => state.used[r.key]),
      reserves: rs,
      supply: aaveOneSideReserves(state, m.key, "supply"),
      debt: aaveOneSideReserves(state, m.key, "borrow"),
      covered: rs.some((r) => r.covered),
      yL: Z + B.liq,
      sy: Z + B.supply,
      dy,
      sL: at(1),
      sS: at(1),
      sD: at(2),
      yP,
      yS,
      yE,
    });
    y = Z + h + B.gap;
  }

  // The other markets on a one-market map (ui-jobs 1027): a stub each under
  // the market, from the address's row out past the protocol's bar, its
  // name over it and its link to the address's position there.
  const stubRows = (opts.stubs ?? []).map((st, i) => ({ ...st, y: y + STUB_STEP / 2 + i * STUB_STEP }));
  if (stubRows.length > 0) y += stubRows.length * STUB_STEP + STUB_STEP / 2;

  // The station's column: right of the most icons a line carries, its name
  // and the most symbols after a name.
  const collateralOn = (k: string) => {
    const c = state.collateral[k];
    return c != null && (c.on || c.n > 0);
  };
  const lens = markets.flatMap((m) => [m.supply.length, m.debt.length]);
  /** Where the longest row of icons ends: its last icon's centre, or its pill's. */
  const iconsEnd = Math.max(
    PIP_X,
    ...lens.map(
      (n) => PIP_X + (aaveIconsShown(Math.max(1, n)) - 1) * AAVE_BUNCH_STEP + (n > AAVE_ICONS_MAX ? MORE_PAST : 0),
    ),
  );
  /** The most repays with aTokens one market draws, their Us stepping left. */
  const pairsMost = Math.max(
    1,
    ...markets.map((m) => m.reserves.filter((r) => route(`atoken:${r.key}`).state === "used").length),
  );
  const symbols = Math.max(1, ...markets.map((m) => m.reserves.filter((r) => state.delegates[r.key]).length));
  const NAME_X = iconsEnd + NAME_PAST_ICONS;
  // Room for the Us of the repays with aTokens past the icons.
  const SX = Math.max(
    NAME_X + 72 + BEND + (symbols - 1) * SYMBOL_W,
    iconsEnd + 30 + AT_RUN + 22 + C.row + (pairsMost - 1) * AAVE_ICON_STEP,
  );
  /** A repay with aTokens' pair, left of the station between Supply and
   *  Debt; a second a step left of it. */
  const AT_X = SX - 22;
  const paidIn = (mk: Market) => aaveOneInterestIn(state, mk.key, "paid");
  const earnedIn = (mk: Market) => aaveOneInterestIn(state, mk.key, "earned");
  /** Where a lane's icons start past its turn, and their row's room. */
  const LOOP_PAD = 20;
  /** A row of interest's dots, from its first's centre to its last's edge. */
  const dotsW = (n: number) => (n > 0 ? 4 + (n - 1) * AAVE_SMALL_STEP + 4 : 0);
  /** The fork past the station by the least that keeps clear (Miles, 12
   *  Dec 2026): the interest paid's dots, then its arrow before the fork's
   *  curve; the interest earned's dots on Borrowers' row before
   *  "Borrowers" and its fade, which end `CROWD_PAST` after the fork. */
  const CROWD_PAST = 100;
  const loopMost = Math.max(
    0,
    ...markets.map((mk) =>
      Math.max(
        LOOP_PAD + dotsW(paidIn(mk).length) + 60,
        mk.yE - mk.yP + LOOP_PAD + dotsW(earnedIn(mk).length) + 86 - CROWD_PAST,
      ),
    ),
  );
  const SPLIT_X = SX + Math.max(2.5 * C.lane, loopMost);
  /** Where the Suppliers' and Borrowers' lines fade out past the split. */
  const CROWD_X = SPLIT_X + CROWD_PAST;
  /** The market's east edge, past those lines' ends. */
  const BAND_W = CROWD_X + 16 - BAND_X;
  /** The trunks drawn once, close past the east edge (decision 0075 point
   *  9): the cover, then the Treasury a step on; the Liquidators' lines
   *  passing under them and fading past, their name clear of the last
   *  trunk (Miles, 12 Dec 2026). */
  const COVER_X = BAND_X + BAND_W + C.trunk / 2;
  /** The cover serving the first market alone: its station on that
   *  market's row, no trunk, the Treasury's trunk under it in its column
   *  (Miles, 11 Dec 2026). */
  const coverOne = markets.filter((m) => m.covered).length === 1 && markets[0]?.covered === true;
  const TRE_X = hasCover && !coverOne ? COVER_X + C.trunkStep : COVER_X;
  const LIQ_X = TRE_X + 96;

  const zones: RailZone[] = [];
  const bands: RailOneBand[] = [];
  const stations: RailOneStation[] = [];
  const tracks: RailOneTrack[] = [];
  const lanes: RailOneLane[] = [];
  const parties: RailOneParty[] = [];
  const rates: RailOneRate[] = [];
  const counts: RailOneCount[] = [];
  const icons: RailOneIcon[] = [];
  /** The credit delegates, drawn once the address's row stands. */
  const delegated: { r: { key: string; symbol: string }; m: string; dy: number; n: number; party: RailOneParty }[] = [];
  /** Supply's and Debt's last point, on the station past the bend. */
  const bends = new Map<string, Pt>();

  const first = markets[0];
  const last = markets[markets.length - 1];
  /** Where the stations end; the rewards' row a trunk step under it; the
   *  Treasury a trunk step under the last reserve factor, the lowest line
   *  its trunk collects. */
  const BOTTOM = y - B.gap;
  const FOOT = BOTTOM + C.trunk;
  const TRE_Y = last ? last.yP + C.trunk : FOOT;
  /** The trunks' stations at the top of the first market each serves,
   *  their names just above it (decision 0075 point 9); the Liquidators on
   *  the first market's liquidations' row, its line level into them (Miles,
   *  11 Dec 2026). */
  const coverFirst = markets.find((m) => m.covered);
  const COVER_Y = coverFirst ? (coverOne ? coverFirst.sS : coverFirst.Z) : TOP;

  // ── Drawn once: the Liquidators, the cover, the Treasury ──
  /** A market's liquidations: those whose seized or repaid reserve is one
   *  of its reserves. A liquidation acts on the market's one account. */
  const actsOf = (m: Market) =>
    state.liquidations.filter((l) => m.reserves.some((r) => l.seized === r.key || l.repaid === r.key));
  // The Liquidators are anyone, no one address: no trunk or station, each
  // market's line breaking into dashes at its far end, named over it, as
  // Suppliers' and Borrowers' are (Miles, 12 Dec 2026).
  const coverLow = Math.max(...markets.filter((m) => m.covered).map((m) => m.sS), -Infinity);
  if (hasCover && dep.cover) {
    const bad = state.badDebt.some((k) => state.reserves.find((r) => r.key === k)?.covered);
    if (!coverOne)
      lanes.push({
        id: "cover-trunk",
        select: "station:cover",
        group: null,
        look: bad ? "lane" : "idle",
        points: [
          [COVER_X, COVER_Y],
          [COVER_X, coverLow],
        ],
        bridges: markets.filter((m) => m.yL > COVER_Y && m.yL < coverLow).map((m): Pt => [COVER_X, m.yL]),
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
      // Over the Liquidators' lines, which pass under it.
      bridges: markets.filter((m) => m.yL > first.yP && m.yL < TRE_Y).map((m): Pt => [TRE_X, m.yL]),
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
      // Right of its node, clear of the last market's Borrowers.
      name: { side: "right", at: [TRE_X, TRE_Y] },
    });
  }

  // ── The markets ──
  for (const mk of markets) {
    const { Z, key: m, used: mUsed, sy, dy } = mk;
    zones.push({ id: `band:${m}`, box: { x: BAND_X, y: Z, w: BAND_W, h: mk.h }, ...(mUsed ? {} : { dim: true }) });
    // The market is the band (its card, its focus): its lines' icons name
    // its reserves, so it has no head.
    bands.push({
      key: m,
      symbol: mk.name,
      used: mUsed,
      box: { x: BAND_X, y: Z, w: BAND_W, h: mk.h },
      head: [BAND_X + 10, Z + 10],
      bare: true,
      icons: (mUsed ? [...new Set([...mk.supply, ...mk.debt])] : mk.reserves).slice(0, 4).map((r) => r.symbol),
      ...(mUsed ? {} : { idleWords: state.gap ? ", not counted" : opts.anyone ? "" : ", not used by this address" }),
    });
    const stops: Pt[] = [];

    // Supply in blue and Borrow in green, one line each, ending on the
    // market's station; the reserves the line carries bunched in a row of
    // icons on it, each opening the line's sheet, the line's count over them.
    const spent = mk.reserves.some((r) => route(`atoken:${r.key}`).state === "used");
    for (const [kind, side, at, stop, carried] of [
      ["supply", "collateral", sy, mk.sS, mk.supply],
      ["borrow", "debt", dy, mk.sD, mk.debt],
    ] as const) {
      const id = `${kind}:${m}`;
      const rt = route(id);
      tracks.push({
        route: id,
        select: `route:${id}`,
        group: m,
        // A repay with aTokens spends Supply, so it lights it.
        look: rt.state === "used" || (kind === "supply" && spent) ? "own" : "idle",
        // Level to the bend; its 45° into the station added once the
        // address's row has laid the level run (`bends`).
        points: [
          [BAND_X, at],
          [SX - Math.abs(stop - at), at],
        ],
        strands: railStrands([side]),
        pill: [PIP_X, at],
        ...railOneDotted(rt.state, state.gap),
      });
      const shown = aaveIconsShown(carried.length);
      if (carried.length > shown)
        icons.push({
          select: `route:${id}`,
          group: m,
          at: [PIP_X + (shown - 1) * AAVE_BUNCH_STEP + MORE_PAST, at],
          symbol: "",
          line: `route:${id}`,
          words: `${carried.length - shown} more: ${carried
            .slice(shown)
            .map((r) => r.symbol)
            .join(", ")}`,
          more: carried.length - shown,
        });
      carried.slice(0, shown).forEach((r, i) => {
        const rr = route(`${kind}:${r.key}`);
        icons.push({
          select: `route:${id}`,
          group: m,
          at: [PIP_X + i * AAVE_BUNCH_STEP, at],
          symbol: r.symbol,
          line: `route:${id}`,
          words: `${r.symbol} ${kind === "supply" ? "Supply" : "Borrow"}${rr.n > 0 ? `, ${railTxWords(rr.n)}` : ""}`,
        });
      });
      if (carried.length && rt.state === "used" && rt.n > 0)
        counts.push(own(`route:${id}`, [PIP_X + ((shown - 1) * AAVE_BUNCH_STEP) / 2, at], rt, m));
      bends.set(id, [SX, stop]);
      stops.push([SX, stop]);
    }

    // Supply and Debt: each its line's stop on the market's station,
    // named before it, its settings and third parties after the name.
    const st = (id: string, at: number, stop: number, label: string): RailOneStation => ({
      id: `${id}:${m}`,
      select: `station:${id}:${m}`,
      group: m,
      at: [SX, stop],
      shape: "pill",
      label,
      // Over its line's level run, before the bend.
      // Supply's and Debt's centred one over the other (Miles, 11 Dec 2026).
      name: { side: "above", at: [NAME_X - NAME_HALF, at], align: "middle" },
      symbols: "after",
      nameSide: id === "supply" ? "collateral" : "debt",
      ...(mUsed ? {} : { idle: true as const }),
    });
    stations.push(st("supply", sy, mk.sS, "Supply"), st("debt", dy, mk.sD, "Debt"));

    // A third party after its line's name (decision 0075 point 3): on Debt
    // a credit delegate with its reserve's icon. Collateral is marked by
    // asset in Supply's sheet (Miles, 11 Dec 2026).
    for (const r of mk.reserves) {
      const d = state.delegates[r.key];
      if (d)
        delegated.push({
          r,
          m,
          dy,
          n: d.n,
          party: {
            id: d.id,
            group: m,
            role: d.role,
            sub: d.sub,
            counted: true,
            words: d.words,
            does: `borrowed ${r.symbol} on this address’s credit`,
            n: d.n,
            station: `station:debt:${m}`,
            at: [NAME_X, dy],
            icon: r.symbol,
          },
        });
    }

    // A repay with aTokens: its own blue and green pair from Supply to Debt
    // (decision 0075 point 7), a U left of the station (Miles, 11 Dec 2026):
    // along Supply, round a half circle, back along Debt; its reserve's
    // icon at the turn's far point, its count inside the U.
    const pairs = mk.reserves.filter((r) => route(`atoken:${r.key}`).state === "used");
    // Never used in the market: one pair in an unused line's ink, what the
    // address can do (Miles, 12 Dec 2026).
    if (pairs.length === 0) {
      const R = (dy - sy) / 2;
      const cx = AT_X - R;
      const mid = sy + R;
      const arc: Pt[] = Array.from({ length: 13 }, (_, j) => {
        const a = -Math.PI / 2 + (j * Math.PI) / 12;
        return [Math.round((cx + R * Math.cos(a)) * 10) / 10, Math.round((mid + R * Math.sin(a)) * 10) / 10];
      });
      tracks.push({
        route: `atoken:${m}`,
        select: `route:atoken:${m}`,
        group: m,
        look: "idle",
        points: [[cx - AT_RUN, sy], ...arc, [cx - AT_RUN, dy]],
        strands: railStrands(["collateral"]),
      });
    }
    pairs.forEach((r, i) => {
      const at = route(`atoken:${r.key}`);
      const R = (dy - sy) / 2;
      const cx = AT_X - R - i * AAVE_ICON_STEP;
      const x = cx + R;
      const x1 = cx - AT_RUN;
      const sel = `route:atoken:${r.key}`;
      const mid = sy + R;
      const arc: Pt[] = Array.from({ length: 13 }, (_, j) => {
        const a = -Math.PI / 2 + (j * Math.PI) / 12;
        return [Math.round((cx + R * Math.cos(a)) * 10) / 10, Math.round((mid + R * Math.sin(a)) * 10) / 10];
      });
      // Blue from Supply to the icon, green on from it to Debt (Miles, 11
      // Dec 2026): one line, its colour changing where the reserve does.
      tracks.push(
        {
          route: `atoken:${r.key}`,
          select: sel,
          group: m,
          look: "own",
          points: [[x1, sy], ...arc.slice(0, 7)],
          strands: railStrands(["collateral"]),
          pill: [x, mid],
        },
        {
          route: `atoken:${r.key}:debt`,
          select: sel,
          group: m,
          look: "own",
          points: [...arc.slice(6), [x1, dy]],
          strands: railStrands(["debt"]),
        },
      );
      icons.push({
        select: sel,
        group: m,
        at: [x, mid],
        symbol: r.symbol,
        line: sel,
        words: `${r.symbol} repay with ${dep.aToken}s, ${railTxWords(at.n)}`,
      });
      counts.push({ ...own(sel, [x, mid], at, m), side: "left" });
    });

    // The cover's branch into Debt, where it covers any of the market's
    // reserves; its sheet names them.
    if (mk.covered && dep.cover) {
      const bad = state.badDebt.some((k) => mk.reserves.some((r) => r.key === k));
      lanes.push({
        id: `cover:${m}`,
        select: `lane:cover:${m}`,
        group: m,
        look: bad ? "lane" : "idle",
        points: [
          // Level into the top circle, under the liquidations' bend
          // (Miles, 11 Dec 2026).
          [COVER_X, mk.sS],
          [SX, mk.sS],
        ],
        way: "one",
        // Its sheet names it (Miles, 11 Dec 2026).
        label: "",
        // Clear of the liquidations' 45° into the same circle.
        labelAt: [SX + 26, mk.sS - 9],
        labelNear: true,
        anchor: "start",
      });
    }

    // The market's one account, Supply's circle and Debt's one station.
    stations.push({
      id: `market:${m}`,
      select: `station:market:${m}`,
      group: null,
      at: [SX, (mk.sS + mk.sD) / 2],
      shape: "pill",
      stops,
      // The address's position in the market (Miles, 11 Dec 2026), named
      // centred over its connector at Supply's name's level.
      label: "Position",
      title: `${mk.name} position`,
      name: { side: "above", at: [SX, sy], align: "middle" },
      ...(mUsed ? {} : { idle: true as const }),
    });

    // The interest, service lines all (decision 0075 point 8), once for the
    // market (Miles, 11 Dec 2026): what the address pays out of Debt in each
    // token it borrowed, to a split, on to the reserve's Suppliers and the
    // reserve factor to the Treasury; what it earns into the station in each
    // token it supplied, from the reserve's Borrowers.
    const paid = paidIn(mk);
    const earned = earnedIn(mk);
    const paidLook: RailOneLook = mUsed && paid.length ? "lane" : "idle";
    const earnedLook: RailOneLook = mUsed && earned.length ? "lane" : "idle";
    const PAID = `lane:interest-paid:${m}`;
    const EARNED = `lane:interest-earned:${m}`;
    // The split a fork in the line, no interchange (Miles, 11 Dec 2026).
    // Suppliers and Borrowers are groups, no one address: each line breaks
    // into dashes at its end, named over it, as a credit delegate's is.
    const SUPPLIERS = `station:suppliers:${m}`;
    const BORROWERS = `station:borrowers:${m}`;
    texts.push(
      { text: "Suppliers", at: [CROWD_X, mk.yS - 14], anchor: "end", group: m, select: SUPPLIERS },
      { text: "Borrowers", at: [CROWD_X, mk.yE - 14], anchor: "end", group: m, select: BORROWERS },
    );
    lanes.push(
      {
        id: `interest-paid:${m}`,
        select: PAID,
        group: null,
        look: paidLook,
        head: "right",
        points: [
          [SX, mk.yP],
          [SPLIT_X, mk.yP],
        ],
        way: "one",
        // Its tokens' icons name it (Miles, 11 Dec 2026).
        label: "",
        labelAt: [(SX + SPLIT_X) / 2, mk.yP - 8],
        anchor: "middle",
      },
      {
        id: `to-suppliers:${m}`,
        select: SUPPLIERS,
        group: null,
        look: paidLook,
        points: [
          // Along the paid's line into the fork, so it leaves it curving.
          [SPLIT_X - C.lane, mk.yP],
          [SPLIT_X, mk.yP],
          // Down at 45° from the split, as the interest earned rises into
          // the station (Miles, 11 Dec 2026).
          [SPLIT_X + (mk.yS - mk.yP), mk.yS],
          [CROWD_X, mk.yS],
        ],
        fades: "end",
        // Its way on the 45° from the split.
        chevronLeg: 2,
        way: "one",
        // Its share in the sheet, not on the map (decision 0075 point 10).
        label: "",
        labelAt: [SPLIT_X - 8, mk.yS],
        anchor: "end",
      },
      {
        id: `interest-earned:${m}`,
        select: EARNED,
        group: null,
        look: earnedLook,
        head: "left",
        points: [
          [CROWD_X, mk.yE],
          // Up at 45° into Debt's circle, where the interest paid leaves level.
          [SX + (mk.yE - mk.yP), mk.yE],
          [SX, mk.yP],
        ],
        // Its way on the 45°, its level run carrying the icons.
        chevronLeg: 2,
        fades: "start",
        way: "one",
        label: "",
        labelAt: [SPLIT_X - 8, mk.yE],
        anchor: "end",
      },
    );
    // Each token's icon, bunched along its line, as on Supply and Debt.
    if (mUsed)
      for (const [rs, x0, y, sel, what] of [
        [paid, SX + LOOP_PAD, mk.yP, PAID, "interest paid"],
        [earned, SX + (mk.yE - mk.yP) + LOOP_PAD, mk.yE, EARNED, "interest earned"],
      ] as const)
        rs.forEach((r, i) =>
          icons.push({
            select: sel,
            group: m,
            at: [x0 + 4 + i * AAVE_SMALL_STEP, y],
            symbol: r.symbol,
            line: sel,
            words: `${r.symbol} ${what}`,
            small: true,
          }),
        );
    // The reserve factor's cut of the interest paid on to the Treasury, in
    // the same tokens.
    if (mUsed)
      paid.forEach((r, i) =>
        icons.push({
          select: `lane:reserve-factor:${m}`,
          group: m,
          at: [SPLIT_X + LOOP_PAD + 4 + i * AAVE_SMALL_STEP, mk.yP],
          symbol: r.symbol,
          line: `lane:reserve-factor:${m}`,
          words: `${r.symbol} reserve factor to the Treasury`,
          small: true,
        }),
      );
    const rfCross: Pt[] = [];
    if (hasCover && mk.yP < coverLow) rfCross.push([COVER_X, mk.yP]);
    lanes.push({
      id: `reserve-factor:${m}`,
      select: `lane:reserve-factor:${m}`,
      group: null,
      look: paidLook,
      points: [
        // A step back over the paid's end, so the two meet without a seam.
        [SPLIT_X - 2, mk.yP],
        [TRE_X, mk.yP],
      ],
      way: "one",
      // The factors in the sheet, not on the map (decision 0075 point 10).
      label: "",
      labelAt: [(SPLIT_X + TRE_X) / 2, mk.yP - 16],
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
        [SX + (mk.sL - mk.yL), mk.yL],
        [SX, mk.sL],
      ],
      way: "two",
      // Its tokens' icons name it (Miles, 11 Dec 2026).
      label: "",
      labelAt: [SX + (mk.sL - mk.yL) + 8, mk.yL - 9],
      anchor: "start",
      fades: "start",
      ...(acts.length ? { via: "station:liquidators" } : {}),
    });
    texts.push({
      text: "Liquidators",
      at: [LIQ_X, mk.yL - 14],
      anchor: "end",
      group: m,
      select: "station:liquidators",
    });
    // The collateral seized and the debt repaid, each token once, bunched
    // on the line's level run past its bend.
    const liqSel = acts.length === 1 ? `hit:liquidation:${acts[0].id}` : `lane:liquidated:${m}`;
    const moved = [
      ...new Map(
        acts
          .flatMap(
            (l) =>
              [
                [l.seized, "seized"],
                [l.repaid, "repaid"],
              ] as const,
          )
          .map(([k, w]) => [mk.reserves.find((r) => r.key === k), w] as const)
          .filter((x): x is readonly [AaveOneMapState["reserves"][number], "seized" | "repaid"] => x[0] != null)
          .map(([r, w]) => [`${r.key}:${w}`, { r, w }]),
      ).values(),
    ];
    moved.forEach(({ r, w }, i) =>
      icons.push({
        select: liqSel,
        group: m,
        at: [SX + (mk.sL - mk.yL) + LOOP_PAD + 9 + i * AAVE_BUNCH_STEP, mk.yL],
        symbol: r.symbol,
        line: liqSel,
        words: `${r.symbol} ${w} in a liquidation`,
      }),
    );
  }

  for (const st of stubRows) {
    tracks.push({
      route: `stub:${st.key}`,
      select: `stub:${st.key}`,
      group: null,
      look: "idle",
      points: [
        [BAND_X, st.y],
        [BAND_X + STUB_LEN, st.y],
      ],
      fades: true,
      inert: true,
    });
    texts.push({
      text: st.name.toUpperCase(),
      at: [BAND_X + B.indent, st.y - 12],
      anchor: "start",
      group: null,
      kind: "caps",
      ...(st.href ? { link: { href: st.href, text: st.linkText } } : {}),
    });
  }

  // ── Rewards at the foot ──
  // Rails does not count reward claims (`AAVE_NOT_COUNTED.rewards`): dotted
  // for an address. A position's map draws it as its stubs are drawn, with
  // no controller; the protocol map runs it to the controller (Miles, 13
  // Dec 2026).
  const rw = route("rewards");
  const stub = opts.stubs != null;
  tracks.push({
    route: "rewards",
    select: "route:rewards",
    group: null,
    look: rw.state === "used" ? "own" : "idle",
    ...(rw.state !== "used" && !opts.anyone ? { dotted: true as const } : {}),
    points: [
      [BAND_X, FOOT],
      [stub ? BAND_X + STUB_LEN : REWARD_X, FOOT],
    ],
    name: { text: "Rewards", at: [BAND_X + 8, FOOT] },
    ...(stub ? {} : { pill: [PIP_X, FOOT] as Pt }),
  });
  if (!stub)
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
    .filter((t) => t.route === "rewards" || /^(supply|borrow|stub):/.test(t.route))
    .sort((a, b) => a.points[0][1] - b.points[0][1]);
  /** The protocol's bar (Miles, 12 Dec 2026): the card's sidebar stood
   *  upright between the address's bar and the markets, its lines
   *  entering the protocol through it; Other addresses stay outside it. */
  const WALL_W = 40;
  const WALL_X = RX + GAP_X;
  const DX = WALL_X + WALL_W + 24 - BAND_X;
  railOneShift({ zones, bands, stations, tracks, lanes, parties, rates, counts, texts, icons }, DX);
  // Each line leaves the address's bar level with its row (Miles, 13 Dec
  // 2026); a market's Supply and Debt leave as a pair, `PAIR` apart about
  // the middle of their rows, and part at 45° to them, level again before
  // a delegate's spur.
  for (const t of fan) {
    const [far, y] = t.points[t.points.length - 1];
    const mk = /^(supply|borrow):/.test(t.route) ? markets.find((x) => x.key === t.group) : undefined;
    const ly = mk ? (mk.sy + mk.dy) / 2 + ((y < (mk.sy + mk.dy) / 2 ? -1 : 1) * PAIR) / 2 : y;
    t.points =
      ly === y
        ? [
            [RX, y],
            [far, y],
          ]
        : [
            [RX, ly],
            [RX + PART_X, ly],
            [RX + PART_X + Math.abs(y - ly), y],
            [far, y],
          ];
  }
  const circles = fan.map((t) => ({ at: t.points[0], ...(t.look === "idle" ? { idle: true as const } : {}) }));
  const RY = first ? (first.sy + first.dy) / 2 : FOOT / 2;
  for (const t of fan) {
    const b = bends.get(t.route);
    if (b) t.points.push([b[0] + DX, b[1]]);
  }
  // A stub fades at its far end: its dashes start there.
  for (const t of fan) if (t.route.startsWith("stub:")) t.points.reverse();
  const WALL_TOP = (first?.Z ?? TOP) - 8;
  const WALL_H = FOOT + 32 - WALL_TOP;
  // The address's bar (Miles, 13 Dec 2026): the protocol's bar's twin,
  // left of the turns, its lines leaving its right edge.
  const BAR_X = RX - WALL_W;
  const hub = {
    at: [RX, RY] as Pt,
    circles,
    stem: [RX, RY] as Pt,
    // The phone's thumbnail starts at the bar's top, its face in view.
    label: [RX, WALL_TOP + 8] as Pt,
    bar: { x: BAR_X, y: WALL_TOP, w: WALL_W, h: WALL_H },
    ...(opts.anyone ? { name: "Any address" } : {}),
  };
  // With several markets, the protocol's bar a segment each, matching the
  // markets' boxes, the Rewards controller's line through one of its own at
  // the foot, the chain's mark at the last market's (Miles, 13 Dec 2026).
  // The address's bar stays whole.
  const segments =
    markets.length > 1
      ? [
          ...markets.map((mk, i) => {
            const top = i === 0 ? WALL_TOP : mk.Z - 4;
            const foot = mk.Z + mk.h + 4;
            return { y: top, h: foot - top, ...(i === markets.length - 1 ? { chain: true as const } : {}) };
          }),
          {
            y: (last ? last.Z + last.h : BOTTOM) + 20,
            h: WALL_TOP + WALL_H - ((last ? last.Z + last.h : BOTTOM) + 20),
            bare: true as const,
          },
        ]
      : undefined;
  const wall = {
    box: { x: WALL_X, y: WALL_TOP, w: WALL_W, h: WALL_H },
    protocol: dep.id,
    chainId: dep.chainId ?? 1,
    ...(segments ? { segments } : {}),
  };
  const tr = route("transfers");
  if (state.routes.transfers) {
    // Other addresses: a spur off the bar's left edge near its foot,
    // fading out, its name above it.
    const sy = WALL_TOP + WALL_H - 36;
    const sx = BAR_X - 72;
    tracks.push({
      route: "transfers",
      select: "route:transfers",
      group: null,
      look: tr.state === "used" ? "own" : "idle",
      ...railOneDotted(tr.state, state.gap),
      holderInk: true,
      // Other addresses are anyone: the line fades out (Miles, 12 Dec 2026).
      fades: true,
      points: [
        [sx, sy],
        [BAR_X, sy],
      ],
    });
    stations.push({
      id: "transfers",
      select: "route:transfers",
      group: null,
      at: [sx, sy],
      shape: "arrow",
      label: "Other addresses",
      labelAt: [BAR_X - 8, sy - 12],
      anchor: "end",
    });
    // No count on Other addresses (the manager's ruling for ui-jobs 998):
    // its line opens no filtered timeline. The station opens the sheet.
  }

  // A credit delegate (Miles, 12 Dec 2026): a spur hanging from its
  // market's Debt between the address's lines and the protocol bar, its
  // name written up its axis below the fade; the same in every market, the
  // address's own row included. Used: Debt's ink, its reserve's icon and
  // count on it. Not used: an unused line's ink, what the address can grant.
  const SPUR_X = WALL_X - 12;
  const SPUR = 40;
  for (const x of delegated) {
    const sel = `party:${x.party.id}`;
    const p: Pt = [SPUR_X, x.dy + 18];
    tracks.push({
      route: `delegate:${x.r.key}`,
      select: sel,
      group: x.m,
      look: "own",
      points: [
        [SPUR_X, x.dy + SPUR + 16],
        [SPUR_X, x.dy],
      ],
      strands: railStrands(["debt"]),
      fades: true,
    });
    texts.push({
      // A long name keeps to the spur's room; the sheet names it in full.
      text: x.party.role === "Credit delegate" || x.party.role.length > DELEGATE_NAME_MAX ? "Delegate" : x.party.role,
      at: [SPUR_X, x.dy + SPUR + 22],
      anchor: "middle",
      along: "axis",
      group: x.m,
      select: sel,
    });
    icons.push({
      select: sel,
      group: x.m,
      at: p,
      symbol: x.r.symbol,
      line: sel,
      words: `${x.party.role} ${x.party.sub}, ${x.party.does}${x.n > 0 ? `, ${railTxWords(x.n)}` : ""}`,
    });
    if (x.n > 0)
      counts.push({ select: sel, at: p, n: x.n, tone: "own", group: x.m, words: railTxWords(x.n), side: "left" });
  }
  for (const mk of markets) {
    if (delegated.some((x) => x.m === mk.key)) continue;
    const sel = `route:delegate:${mk.key}`;
    tracks.push({
      route: `delegate:${mk.key}`,
      select: sel,
      group: mk.key,
      look: "idle",
      points: [
        [SPUR_X, mk.dy + SPUR],
        [SPUR_X, mk.dy],
      ],
      fades: true,
    });
    texts.push({
      text: "Delegate",
      at: [SPUR_X, mk.dy + SPUR + 6],
      anchor: "middle",
      along: "axis",
      group: mk.key,
      select: sel,
    });
  }

  railOneFinish({ zones, stations, tracks, lanes, counts, hub, icons });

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
  // The unused lines under the used, where one runs along or across
  // another (Miles, 12 Dec 2026).
  tracks.sort((a, b) => (a.look === "idle" ? 0 : 1) - (b.look === "idle" ? 0 : 1));

  return {
    // The foot under the lowest of the stations, the Rewards controller's
    // and the Treasury's names, and the bars' feet. Right of
    // the Treasury's trunk, the cover's name (the Treasury's ends at its
    // node).
    size: {
      w: Math.max(TRE_X + 90, LIQ_X + 8) + DX,
      h: Math.max(BOTTOM, FOOT + 24, TRE_Y + 30, WALL_TOP + WALL_H) + 24,
    },
    zones,
    ...(state.gap ? { gap: true as const } : {}),
    bands,
    wall,
    hub,
    stations,
    tracks,
    lanes,
    parties,
    rates,
    counts,
    icons,
    texts,
  };
}

/** The band a key centres: a market's; a reserve's market (a link from
 *  before each market drew one band per reserve); `other-<market>`'s. */
export function aaveOneFocus(state: AaveOneMapState, key: string | null | undefined): string | null {
  if (!key) return null;
  if (state.deployment.markets.some((m) => m.key === key)) return key;
  const r = state.reserves.find((x) => x.key === key);
  if (r) return r.market;
  const o = /^other-(.+)$/.exec(key)?.[1];
  return o && state.deployment.markets.some((m) => m.key === o) ? o : null;
}

/** Another market on a one-market map (ui-jobs 1027): its stub's name, and
 *  the address's position there where it has one. */
export interface AaveOneStub {
  key: string;
  name: string;
  href: string | null;
  linkText: string;
}

/** The state cut to one market: its reserves, their routes' marks, its
 *  liquidations, E-Mode and bad debt. The routes stay keyed as they were. */
export function aaveOneMarketState(state: AaveOneMapState, market: string): AaveOneMapState {
  const reserves = state.reserves.filter((r) => r.market === market);
  const keys = new Set(reserves.map((r) => r.key));
  return {
    ...state,
    deployment: { ...state.deployment, markets: state.deployment.markets.filter((m) => m.key === market) },
    reserves,
    liquidations: state.liquidations.filter(
      (l) => (l.seized && keys.has(l.seized)) || (l.repaid && keys.has(l.repaid)),
    ),
    badDebt: state.badDebt.filter((k) => keys.has(k)),
    emode: Object.fromEntries(Object.entries(state.emode).filter(([k]) => k === market)),
  };
}

/** The stubs beside `market`: every other market where the address used
 *  a reserve, each linked to its position there (the unused left off,
 *  Miles 13 Dec 2026). */
export function aaveOneStubs(
  state: AaveOneMapState,
  market: string,
  positionHref: (market: string) => string,
): AaveOneStub[] {
  return state.deployment.markets
    .filter((m) => m.key !== market && state.reserves.some((r) => r.market === m.key && state.used[r.key]))
    .map((m) => ({ key: m.key, name: m.name, href: positionHref(m.key), linkText: "View position" }));
}
