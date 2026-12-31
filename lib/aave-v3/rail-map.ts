// How one address used Aave V3 on Ethereum, as a rail map (ui-jobs 963):
// which of the fixed network's routes (lib/aave-v3/rail-map-layout.ts) its
// transactions travelled, which protocol flows its activity touched, and what
// each route's pop-up says. Built on the Next server from the rail answer
// (GET /api/aave-v3/rail/<address>), read through ONE adapter,
// `aaveRailAnswer`, so the answer's field names live in one place. The one
// route-state rule, its words and the route records are the shared rail
// map's (lib/shared/rail-map); the family is lib/aave-v3/rail-map-family.ts.
//
// COUNTING. A transaction counts once on each route its row lists. A
// delegate's borrow on the address's debt is on no route of the address:
// it touches the debt's flows (`debt:<reserve>`) and its transaction counts
// in the total. While the answer is not served (too heavy, or the route not
// deployed), every route and flow is not counted and the map says why.
// `?tx=<hash>` draws one row of the rows read, the address's whole map under
// its sheet.
//
// Each route's pop-up has a section per action (ui-jobs 961's rule), read
// from the row's way: Supply's Supplied (to), Withdrawn (from), Used to
// repay (a repay with aTokens) and Seized in a liquidation (no way);
// Borrow's Borrowed (from), Repaid (to), Repaid in a liquidation and Bad
// debt written off (no way, told apart by the legs' action). A leg with no
// way draws a plain dot under its section's head.
//
// SETTINGS AND DELEGATES (decision 0075). The answer's `marks` draw a tick
// inside each supply whose collateral switched (filled while collateral is
// on now, an empty ring while off) and a bolt at each market's title where
// its E-Mode switched, each not counted where the answer says so; its
// `footpaths` draw an allowance mark, a key with the delegate's badge,
// inside the end of the debt a delegate borrowed on, and on the reserve's
// map a footpath from that debt to the delegate. Both count the whole
// history, so a transaction's map draws no settings mark, and a footpath
// only on the delegate's borrow.
//
// Pure, and imports nothing through `@/`, so scripts/test loads it directly.

import type {
  RailFootpathModel,
  RailStationMarkModel,
  RailFlow,
  RailGap,
  RailLaneModel,
  RailLink,
  RailModel,
  RailRoute,
  RailRouterModel,
  RailStationModel,
  RailViewFacts,
  RailWay,
  RailWholeModel,
} from "../shared/rail-map/types";
import type { MapReceipt } from "../shared/protocol-map/types";
import {
  railDecide,
  railGapLine,
  railLaneBlindBy,
  railLaneTouchedBy,
  railListWords,
  railTxWords,
  RAIL_NOT_COUNTED_LINE,
} from "../shared/rail-map/decision";
import {
  railFlowsOf,
  railRouteOf,
  railTimeOf,
  railWholeOf,
  type RailAct,
  type RailAmountText,
  type RailLeg,
  type RailRouteHits,
} from "../shared/rail-map/build";
import { railPickTx } from "../shared/rail-map/tx";
import { formatCompact } from "../shared/format-compact";
import {
  AAVE_NOT_COUNTED,
  AAVE_ROUTE_NAME,
  AAVE_SWAP_ADAPTER_NOT_COUNTED,
  aaveRailFamily,
  aaveRouteColour,
  type AaveRouteKind,
} from "./rail-map-family";
import {
  AAVE_V3_RAIL,
  aaveDelegateName,
  aaveOutsideDrawn,
  aavePercent,
  type AaveRailDeployment,
  type AaveRailMarket,
  type AaveRailReserve,
} from "./rail-map-layout";
import { printCount } from "../shared/plural.ts";

const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();
const ZERO = BigInt(0);
const big = (raw: unknown): bigint => {
  const s = typeof raw === "string" ? raw.split(".")[0] : typeof raw === "number" ? String(Math.trunc(raw)) : "";
  return /^-?\d+$/.test(s) ? BigInt(s) : ZERO;
};
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
const str = (x: unknown): string | null => (typeof x === "string" ? x : typeof x === "number" ? String(x) : null);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const isMarketOf =
  (dep: AaveRailDeployment) =>
  (x: unknown): x is AaveRailMarket =>
    dep.markets.some((m) => m.key === x);

/** A reserve as the map names it from the answer's: its underlying
 *  token's address, lower-cased; where the deployment names reserves by id
 *  (Aave V4), `<market>/<id>`, or null where `raw` is no id. */
const reserveOf = (dep: AaveRailDeployment, market: string, raw: string | null): string | null => {
  if (dep.reserveIds !== "id") return /^0x[0-9a-f]{40}$/i.test(raw ?? "") ? lc(raw) : null;
  return /^\d+$/.test(raw ?? "") ? `${market}/${Number(raw)}` : null;
};

/** An id deployment's reserve field: `reserve_id`, else `reserve`. */
const idField = (x: Record<string, unknown>): string | null => str(x.reserve_id) ?? str(x.reserve);

// ── The adapter: every read of the rail answer ──────────────────────────────

/** A route of the answer as the map names it: its kind, and for a reserve
 *  route its market and underlying token. */
export interface AaveRailRouteRef {
  kind: "supply" | "borrow" | "transfers";
  market: AaveRailMarket | null;
  reserve: string | null;
}

/** One leg of a route: an amount moved into Aave from the address (`in`),
 *  out of it to the address (`out`), or by a liquidation (`none`). */
export interface AaveRailLeg {
  action: string;
  reserve: string;
  raw: string;
  dir: "in" | "out" | "none";
}

export interface AaveRailHit extends AaveRailRouteRef {
  way: "to" | "from" | "none";
  legs: AaveRailLeg[];
}

export interface AaveRailRow {
  hash: string;
  block: string | null;
  time: number | null;
  routes: AaveRailHit[];
  /** "liquidated" or "bad_debt" on a market's reserve. */
  signals: { name: string; market: AaveRailMarket; reserve: string }[];
  /** A delegate's borrow on this address's debt. */
  footpath: { delegate: string } | null;
}

export interface AaveRailFootpath {
  market: AaveRailMarket;
  reserve: string;
  delegate: string;
  borrows: number;
  /** The debt its borrows added, in the reserve's smallest unit. */
  raw: string;
  txs: string[];
  /** Aave V4: the position manager the account acted through ("giver",
   *  "taker", "config"; null where the address book does not list it), and
   *  what it did ("supply", "repay", "withdraw", "borrow", "collateral"). */
  manager?: string | null;
  action?: string;
  /** Its events (Aave V4: every action, where `borrows` counts borrows). */
  events?: number;
  /** Where the value went where not to the owner: "manager_caller", the
   *  account that called the manager. */
  valueTo?: string | null;
}

/** An Aave V4 collateral mark's switches another account made. */
export interface AaveRailActingSwitches {
  delegate: string;
  manager: string | null;
  switches: number;
}

/** The answer's settings marks: a reserve's collateral switches, a
 *  market's E-Mode switches. */
export interface AaveRailMarks {
  collateral: (AaveRailSetAt & {
    market: AaveRailMarket;
    reserve: string;
    enabledNow: boolean;
    on: number;
    off: number;
    /** Aave V4: the switches another account made, where served. */
    acting?: AaveRailActingSwitches[];
  })[];
  emode: (AaveRailSetAt & { market: AaveRailMarket; categoryNow: number; switches: number })[];
}

/** The block and transaction of the latest switch a mark's state is read
 *  from (`set_block`, `set_tx`), or null where the answer does not say. */
export interface AaveRailSetAt {
  setBlock: string | null;
  setTx: string | null;
}

const setAtOf = (x: Record<string, unknown>): AaveRailSetAt => {
  const block = str(x.set_block);
  const tx = lc(str(x.set_tx));
  return {
    setBlock: block && /^\d+$/.test(block) ? block : null,
    setTx: /^0x[0-9a-f]{64}$/.test(tx) ? tx : null,
  };
};

/** The rail answer as the map reads it; `unserved`: the route answered 404
 *  (not deployed); `reading`: a status the map does not know. */
export interface AaveRailAnswer {
  status: "ok" | "too_heavy" | "reading" | "unserved";
  notCounted: string[];
  /** Why each of `notCounted` is, in the answer's words. */
  notCountedReason: Record<string, string>;
  totalRows: number | null;
  rows: AaveRailRow[] | null;
  /** The newest block the answer's events are served through. */
  block: string | null;
  /** The address's whole history as counts, by the answer's route ids. */
  routeTotals: Record<string, number> | null;
  signalTotals: Record<string, number> | null;
  footpaths: AaveRailFootpath[];
  marks: AaveRailMarks | null;
  /** Each market's reserves where the answer serves them; an id
   *  deployment's with their decimals and underlying token where served. */
  reserves:
    | { market: AaveRailMarket; address: string; symbol: string; decimals?: number; underlying?: string }[]
    | null;
  /** The answer's sentence on how its events are read (`events_note`). */
  eventsNote?: string;
}

/** A route id of the answer ("supply:core:0xc02a…", "transfers"), or null
 *  where the map does not draw it. */
export function aaveRouteRef(raw: string, dep: AaveRailDeployment = AAVE_V3_RAIL): AaveRailRouteRef | null {
  if (raw === "transfers") return { kind: "transfers", market: null, reserve: null };
  const [kind, market, reserve] = raw.split(":");
  if (kind !== "supply" && kind !== "borrow") return null;
  const r = isMarketOf(dep)(market) ? reserveOf(dep, market, reserve ?? null) : null;
  return r ? { kind, market, reserve: r } : null;
}

/** A signal id of the answer ("liquidated:core:0x…"), or null. */
function signalRef(raw: string, dep: AaveRailDeployment): AaveRailRow["signals"][number] | null {
  const [name, market, reserve] = raw.split(":");
  if (name !== "liquidated" && name !== "bad_debt") return null;
  const r = isMarketOf(dep)(market) ? reserveOf(dep, market, reserve ?? null) : null;
  return r ? { name, market, reserve: r } : null;
}

/** The adapter: the rail answer's JSON (the contract's shape) as the map
 *  reads it. A route the map does not draw is left out. `dep`: the
 *  deployment whose markets the answer names (SparkLend's "spark"). */
export function aaveRailAnswer(json: unknown, dep: AaveRailDeployment = AAVE_V3_RAIL): AaveRailAnswer {
  const isMarket = isMarketOf(dep);
  const d = obj(json);
  const status: AaveRailAnswer["status"] = d.status === "ok" || d.status === "too_heavy" ? d.status : "reading";
  const rows =
    d.rows == null || status !== "ok"
      ? null
      : arr(d.rows).flatMap((raw): AaveRailRow[] => {
          const r = obj(raw);
          const hash = lc(str(r.tx_hash));
          if (!/^0x[0-9a-f]{64}$/.test(hash)) return [];
          const fp = r.footpath ? obj(r.footpath) : null;
          return [
            {
              hash,
              block: str(r.block_number),
              time: railTimeOf(Date.parse(str(r.block_timestamp) ?? "") / 1000),
              routes: arr(r.routes).flatMap((x): AaveRailHit[] => {
                const h = obj(x);
                const ref = aaveRouteRef(str(h.id) ?? "", dep);
                if (!ref) return [];
                const way = h.way === "to" || h.way === "from" ? h.way : "none";
                return [
                  {
                    ...ref,
                    way,
                    legs: arr(h.legs).map((l) => {
                      const g = obj(l);
                      return {
                        action: str(g.action) ?? "",
                        // An id deployment's leg names its reserve's id, or
                        // is the hit's reserve.
                        reserve:
                          dep.reserveIds === "id"
                            ? (reserveOf(dep, ref.market ?? "", idField(g)) ?? ref.reserve ?? "")
                            : lc(str(g.reserve)),
                        raw: str(g.amount_raw) ?? "0",
                        dir: g.dir === "in" || g.dir === "out" ? g.dir : "none",
                      };
                    }),
                  },
                ];
              }),
              signals: arr(r.signals).flatMap((x) => {
                const s = signalRef(str(obj(x).id) ?? "", dep);
                return s && num(obj(x).n) > 0 ? [s] : [];
              }),
              footpath: fp ? { delegate: lc(str(fp.delegate)) } : null,
            },
          ];
        });
  const totals = (x: unknown): Record<string, number> | null =>
    x && typeof x === "object"
      ? Object.fromEntries(Object.entries(obj(x)).flatMap(([k, n]) => (num(n) > 0 ? [[k, num(n)]] : [])))
      : null;
  const reserves = d.reserves
    ? Object.entries(obj(d.reserves)).flatMap(([m, list]) =>
        isMarket(m)
          ? arr(list).flatMap((x) => {
              const symbol = str(obj(x).symbol);
              if (dep.reserveIds === "id") {
                const r = obj(x);
                const address = reserveOf(dep, m, idField(r));
                const underlying = lc(str(r.underlying));
                return address && symbol
                  ? [
                      {
                        market: m,
                        address,
                        symbol,
                        ...(typeof r.decimals === "number" ? { decimals: r.decimals } : {}),
                        ...(/^0x[0-9a-f]{40}$/.test(underlying) ? { underlying } : {}),
                      },
                    ]
                  : [];
              }
              const address = lc(str(obj(x).reserve));
              return /^0x[0-9a-f]{40}$/.test(address) && symbol ? [{ market: m, address, symbol }] : [];
            })
          : [],
      )
    : null;
  const eventsNote = str(d.events_note) ?? str(obj(d.served_thru_block).events_note);
  return {
    status,
    notCounted: arr(d.not_counted).flatMap((x) => (str(x) ? [str(x)!] : [])),
    notCountedReason: Object.fromEntries(
      Object.entries(obj(d.not_counted_reason)).flatMap(([k, v]) => (str(v) ? [[k, str(v)!]] : [])),
    ),
    totalRows: typeof d.total_rows === "number" ? d.total_rows : null,
    rows,
    block: str(obj(d.served_thru_block).events),
    routeTotals: status === "ok" ? totals(d.route_totals) : null,
    signalTotals: status === "ok" ? totals(d.signal_totals) : null,
    footpaths: arr(d.footpaths).flatMap((x): AaveRailFootpath[] => {
      const f = obj(x);
      if (!isMarket(f.market)) return [];
      if (dep.reserveIds === "id") {
        const reserve = reserveOf(dep, f.market, idField(f));
        // The answer names every footpath's action; one it does not is a
        // borrow, as the server's footpaths default.
        const action = str(f.action) ?? "borrow";
        return reserve
          ? [
              {
                market: f.market,
                reserve,
                delegate: lc(str(f.delegate)),
                borrows: num(f.borrows),
                raw: str(f.amount_raw) ?? "0",
                txs: arr(f.tx_hashes).map((t) => lc(str(t))),
                manager: str(f.manager),
                ...(action ? { action } : {}),
                ...(typeof f.events === "number" ? { events: f.events } : {}),
                valueTo: str(f.value_to),
              },
            ]
          : [];
      }
      return [
        {
          market: f.market,
          reserve: lc(str(f.reserve)),
          delegate: lc(str(f.delegate)),
          borrows: num(f.borrows),
          raw: str(f.amount_raw) ?? "0",
          txs: arr(f.tx_hashes).map((t) => lc(str(t))),
        },
      ];
    }),
    marks: d.marks
      ? {
          collateral: arr(obj(d.marks).collateral).flatMap((x) => {
            const c = obj(x);
            const reserve = !isMarket(c.market)
              ? null
              : dep.reserveIds === "id"
                ? reserveOf(dep, c.market, idField(c))
                : lc(str(c.reserve));
            return isMarket(c.market) && reserve != null
              ? [
                  {
                    market: c.market,
                    reserve,
                    enabledNow: c.enabled_now === true,
                    on: num(c.on),
                    off: num(c.off),
                    ...setAtOf(c),
                    ...(Array.isArray(c.acting)
                      ? {
                          acting: arr(c.acting).map((x) => ({
                            delegate: lc(str(obj(x).delegate)),
                            manager: str(obj(x).manager),
                            switches: num(obj(x).switches),
                          })),
                        }
                      : {}),
                  },
                ]
              : [];
          }),
          emode: arr(obj(d.marks).emode).flatMap((x) => {
            const e = obj(x);
            return isMarket(e.market)
              ? [{ market: e.market, categoryNow: num(e.category_now), switches: num(e.switches), ...setAtOf(e) }]
              : [];
          }),
        }
      : null,
    reserves,
    ...(eventsNote ? { eventsNote } : {}),
  };
}

/** The answer while the route is not deployed: nothing served. */
export const AAVE_RAIL_UNSERVED: AaveRailAnswer = {
  status: "unserved",
  notCounted: [],
  notCountedReason: {},
  totalRows: null,
  rows: null,
  block: null,
  routeTotals: null,
  signalTotals: null,
  footpaths: [],
  marks: null,
  reserves: null,
};

/** A whole-address answer's JSON as the route answers `?tx=<hash>`: rows
 *  holds that transaction's row alone; the totals stay; total_rows, limit
 *  and offset are null. The development fixture's `?tx=` read. */
export function aaveRailTxJson(json: unknown, tx: string): Record<string, unknown> {
  const d = obj(json);
  const hash = tx.toLowerCase();
  // The route's `summary` on `?tx=` is the answer's status.
  const summary = d.status === "ok" ? "ok" : d.status;
  if (d.status !== "ok") return { ...d, tx: hash, summary };
  return {
    ...d,
    summary,
    total_rows: null,
    limit: null,
    offset: null,
    tx: hash,
    rows: arr(d.rows).filter((r) => lc(str(obj(r).tx_hash)) === hash),
  };
}

/** Every reserve the answer names, by market, for the reserves list
 *  (`aaveRailReserves`): its served lists, its routes, signals and
 *  footpaths. `symbolOf` names a token. */
export function aaveRailAnswerReserves(
  a: AaveRailAnswer,
  symbolOf: (address: string) => string,
  dep: AaveRailDeployment = AAVE_V3_RAIL,
): { market: AaveRailMarket; address: string; symbol: string }[] {
  const out = [...(a.reserves ?? [])];
  const add = (market: AaveRailMarket | null, address: string | null) => {
    if (!market || !address || out.some((x) => x.market === market && x.address === address)) return;
    out.push({ market, address, symbol: symbolOf(address) });
  };
  for (const r of a.rows ?? []) {
    for (const h of r.routes) add(h.market, h.reserve);
    for (const s of r.signals) add(s.market, s.reserve);
  }
  for (const k of [...Object.keys(a.routeTotals ?? {}), ...Object.keys(a.signalTotals ?? {})]) {
    const ref = aaveRouteRef(k, dep) ?? signalRef(k, dep);
    if (ref) add(ref.market, ref.reserve);
  }
  for (const f of a.footpaths) add(f.market, f.reserve);
  return out;
}

// ── The model ────────────────────────────────────────────────────────────────

/** What the model reads beside the answer: the map's reserves, each
 *  token's symbol and decimals (an amount whose decimals are not known is
 *  left out), and the page of the address's position in a market. */
export interface AaveRailContext {
  reserves: readonly AaveRailReserve[];
  tokens: Readonly<Record<string, { symbol: string; decimals: number; address?: string }>>;
  positionHref: (market: AaveRailMarket) => string;
  /** Each market's E-Mode categories' labels by id, where the roster loaded. */
  emodeLabels?: Partial<Record<AaveRailMarket, Record<string, string>>>;
  /** The deployment drawn; Aave V3's where unset. */
  deployment?: AaveRailDeployment;
  /** Drawn for no address (the protocol map, ui-jobs 1027): no line words
   *  an address's part. */
  anyone?: boolean;
}

/** An address short: "0x51d6…b4c5". */
export const aaveShort = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;

const amountText: RailAmountText = (raw, token) => {
  const d = token.decimals ?? 18;
  const base = BigInt(10) ** BigInt(d);
  return formatCompact(Number(raw / base) + Number(raw % base) / 10 ** d);
};

const OUTSIDE_KINDS: AaveRouteKind[] = ["transfers", "rewards", "as-liquidator", "flash-loans"];

/** Every route id the map draws over these reserves. */
export function aaveRailRouteIds(
  reserves: readonly AaveRailReserve[],
  dep: AaveRailDeployment = AAVE_V3_RAIL,
): string[] {
  const outside = OUTSIDE_KINDS.filter((k) => aaveOutsideDrawn(dep, k));
  return [...outside, ...reserves.flatMap((r) => [`supply:${r.key}`, `borrow:${r.key}`])];
}

/** Whether a third party's acts reach the debt: a credit delegate's
 *  borrows; Aave V4's borrows and repayments for the position. */
const onDebt = (f: AaveRailFootpath): boolean => f.action == null || f.action === "borrow" || f.action === "repay";

/** The map's route id for a route of the answer, or null where its reserve
 *  is not on the map. */
const mapId = (reserves: readonly AaveRailReserve[], ref: AaveRailRouteRef): string | null => {
  if (ref.kind === "transfers") return "transfers";
  const r = reserves.find((x) => x.market === ref.market && x.address === ref.reserve);
  return r ? `${ref.kind}:${r.key}` : null;
};
const keyOf = (reserves: readonly AaveRailReserve[], market: string, reserve: string): string | null =>
  reserves.find((x) => x.market === market && x.address === reserve)?.key ?? null;

const BAD_DEBT = /bad|deficit/i;

/** A hit's action on its route (ui-jobs 961), from its way and, with no
 *  way, its legs' action. */
export function aaveRailAct(
  h: Pick<AaveRailHit, "kind" | "way" | "legs">,
  dep: AaveRailDeployment = AAVE_V3_RAIL,
): RailAct {
  const liquidation = { one: "liquidation", many: "liquidations" };
  switch (h.kind) {
    case "supply":
      if (h.way === "to") return { key: "supplied", head: "Supplied", way: "to", rank: 0 };
      if (h.way === "from") return { key: "withdrawn", head: "Withdrawn", way: "from", rank: 1 };
      // A repay with aTokens: the supply's value went to the debt.
      if (h.legs.some((l) => l.action === "repay_with_atokens"))
        return {
          key: "repay",
          head: "Used to repay",
          way: null,
          rank: 2,
          words: { one: `repay with ${dep.aToken}s`, many: `repays with ${dep.aToken}s` },
        };
      return { key: "seized", head: "Seized in a liquidation", way: null, rank: 3, words: liquidation };
    case "borrow":
      if (h.way === "from") return { key: "borrowed", head: "Borrowed", way: "from", rank: 0 };
      if (h.way === "to") return { key: "repaid", head: "Repaid", way: "to", rank: 1 };
      if (h.legs.some((l) => BAD_DEBT.test(l.action)))
        return {
          key: "bad-debt",
          head: "Bad debt written off",
          way: null,
          rank: 3,
          words: { one: "bad debt write-off", many: "bad debt write-offs" },
        };
      return { key: "liquidation", head: "Repaid in a liquidation", way: null, rank: 2, words: liquidation };
    default:
      if (h.way === "to") return { key: "sent", head: "Sent to another address", way: "to", rank: 0 };
      if (h.way === "from") return { key: "received", head: "Received from another address", way: "from", rank: 1 };
      return { key: "none", head: "Direction not recorded", way: null, rank: 9 };
  }
}

const gapOf = (a: AaveRailAnswer): RailGap | null =>
  a.status === "too_heavy" || a.status === "unserved" ? a.status : a.status !== "ok" || !a.rows ? "reading" : null;

function allRows(a: AaveRailAnswer): AaveRailRow[] {
  const seen = new Set<string>();
  return (a.rows ?? []).filter((r) => (seen.has(r.hash) ? false : (seen.add(r.hash), true)));
}

/** The address's rail map, from its answer; with `tx`, that one
 *  transaction's. */
export function buildAaveRailModel(
  a: AaveRailAnswer,
  ctx: AaveRailContext,
  opts: { tx?: string | null } = {},
): RailModel {
  const { reserves } = ctx;
  const dep = ctx.deployment ?? AAVE_V3_RAIL;
  const family = aaveRailFamily(reserves, dep);
  const gap = gapOf(a);
  const all = gap ? [] : allRows(a);
  const partial =
    !gap && a.totalRows != null && all.length < a.totalRows ? { read: all.length, total: a.totalRows } : null;
  const { picked, notice } = railPickTx(all, (r) => r.hash, opts.tx, partial, gap != null);
  const one = picked != null;
  const rows = picked ? [picked] : all;

  const perRoute = new Map<string, RailRouteHits & { places: RailLink[]; unread: Set<string> }>();
  const signals = new Set<string>();
  for (const r of rows) {
    for (const h of r.routes) {
      const id = mapId(reserves, h);
      if (!id) continue;
      const e = perRoute.get(id) ?? {
        txs: [],
        zapTxs: new Set<string>(),
        legs: [],
        places: [],
        unread: new Set<string>(),
        ways: new Map<string, Set<RailWay>>(),
        acts: new Map<string, RailAct>(),
      };
      if (!e.txs.includes(r.hash)) e.txs.push(r.hash);
      const act = aaveRailAct(h, dep);
      // A transaction on the route twice counts once, under its first action.
      const had = e.acts!.get(r.hash);
      const use = had && had.rank <= act.rank ? had : act;
      e.acts!.set(r.hash, use);
      e.ways!.set(r.hash, new Set(use.way ? [use.way] : []));
      for (const l of h.legs) {
        const token = ctx.tokens[l.reserve];
        // A token whose decimals did not load has no amount to show: the
        // route's notes name it, so its sections never read as everything
        // the route moved (ui-jobs 998).
        if (!token) {
          const listed = reserves.find((x) => x.address === l.reserve)?.symbol;
          e.unread.add(listed ?? (/^0x[0-9a-f]{40}$/i.test(l.reserve) ? aaveShort(l.reserve) : l.reserve));
          continue;
        }
        // A leg's way is Aave's side of it; a transfer's, neither in nor out
        // of Aave, is its action's (sent: to, received: from). A leg with
        // neither (a liquidation's, a repay with aTokens) draws a plain dot.
        const leg: RailLeg = {
          way: l.dir === "out" ? "from" : l.dir === "in" ? "to" : (act.way ?? "none"),
          // A reserve by id ("main/7") is no token address: its token's
          // address where the page knows it, else none.
          token: {
            symbol: token.symbol,
            address: token.address ?? (dep.reserveIds === "id" ? undefined : l.reserve),
            decimals: token.decimals,
          },
          raw: big(l.raw),
          field: `legs · ${l.action || "amount_raw"}`,
        };
        e.legs.push({ leg, tx: r.hash });
      }
      if (h.market) {
        const href = ctx.positionHref(h.market);
        if (!e.places.some((p) => p.href === href))
          e.places.push({ label: `${marketName(h.market, dep)} position`, href });
      }
      perRoute.set(id, e);
    }
    for (const s of r.signals) {
      const k = keyOf(reserves, s.market, s.reserve);
      if (k) signals.add(`${s.name === "bad_debt" ? "bad-debt" : "liquidated"}:${k}`);
    }
  }
  // A delegate's borrow on the address's debt touches the debt's flows: over
  // the whole history, or on one transaction's map where it is one of them.
  for (const f of a.footpaths) {
    const k = keyOf(reserves, f.market, f.reserve);
    if (!k || gap || !onDebt(f)) continue;
    if (!one || f.txs.includes(picked!.hash)) signals.add(`debt:${k}`);
  }

  const facts: RailViewFacts = { gap: gap != null, one };
  const states = aaveRailStates(
    reserves,
    Object.fromEntries([...perRoute].map(([id, e]) => [id, e.txs.length])),
    signals,
    facts,
    gap,
    dep,
  );
  for (const s of states.signals) signals.add(s);
  const routes: Record<string, RailRoute> = {};
  for (const id of aaveRailRouteIds(reserves, dep)) {
    const [kindRaw, keyRaw] = id.split(":");
    const kind = kindRaw as AaveRouteKind;
    const key = keyRaw ?? null;
    const e = perRoute.get(id);
    const place = where(reserves, kind, key, dep);
    routes[id] = railRouteOf({
      rules: family,
      id,
      kind,
      market: key,
      name: AAVE_ROUTE_NAME[kind],
      colour: aaveRouteColour(kind, key),
      hits: e,
      facts,
      partial,
      gap,
      via: null,
      place,
      flows: (h) => railFlowsOf(AAVE_ROUTE_NAME[kind], place, h.legs, dep.via, a.block, one, amountText),
      places: e?.places ?? [],
      timelineHref: null,
    });
  }
  const other = routes.transfers;
  if (other && other.state === "used")
    other.notes.push(`Each is an ${dep.aToken} sent to or received from another address.`);
  for (const [id, e] of perRoute) {
    const xs = [...e.unread];
    if (xs.length > 0 && routes[id]?.state === "used")
      routes[id].notes.push(
        `${xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]} moved; ${xs.length > 1 ? "their amounts" : "its amount"} did not load.`,
      );
  }

  // Drawn for no address: no route speaks of one.
  if (ctx.anyone) for (const rt of Object.values(routes)) Object.assign(rt, { notes: [], status: "" });
  const footpathTxs = new Set(a.footpaths.flatMap((f) => f.txs));
  return {
    total: all.filter((r) => r.routes.length > 0 || r.footpath != null || footpathTxs.has(r.hash)).length,
    partial,
    gap,
    routes,
    lanes: laneModels(reserves, routes, signals, states.whole, gap, partial, one, dep, ctx.anyone ?? false),
    stations: stationModels(reserves, dep, ctx.anyone ?? false),
    signals: [...signals].sort(),
    holder: [],
    tx: picked ? { hash: picked.hash, time: picked.time, zap: false, eventHref: null } : null,
    txNotice: notice,
    times: Object.fromEntries(all.map((r) => [r.hash, r.time])),
    ...(dep.swapAdapter ? { router: swapAdapter() } : {}),
    // The answer counts settings over the whole history, not by transaction.
    stationMarks: gap || one ? [] : aaveStationMarks(a, ctx, routes),
    footpaths: gap ? [] : footpathsOf(dep)(a, ctx, picked?.hash ?? null),
    ...(one ? wholeOf(a, ctx) : {}),
  };
}

/** A sentence from the answer's reason for not counting something. */
const reasonLine = (a: AaveRailAnswer, id: string, fallback: string): string => {
  const r = a.notCountedReason[id];
  return r ? `Not counted: ${r.replace(/\.$/, "")}.` : fallback;
};

/** The settings marks (decision 0075; ui-jobs 963): a tick inside the start
 *  of each supply whose collateral switched, filled while it is collateral
 *  now and an empty ring while not, its switches counted on the reserve's
 *  map alone; a bolt at each market's title where its E-Mode switched; each
 *  not counted where the answer says so; and each delegate's allowance
 *  (`aaveAllowanceMarks`). */
function aaveStationMarks(
  a: AaveRailAnswer,
  ctx: AaveRailContext,
  routes: Record<string, RailRoute>,
): RailStationMarkModel[] {
  const out: RailStationMarkModel[] = [];
  const blind = (m: string) => a.notCounted.includes(`collateral:${m}`);
  for (const c of a.marks?.collateral ?? []) {
    const k = keyOf(ctx.reserves, c.market, c.reserve);
    if (!k || blind(c.market)) continue;
    out.push({
      id: `collateral:${k}`,
      market: k,
      station: `supply:${k}`,
      name: "Collateral",
      glyph: "tick",
      place: "start",
      txs: [],
      changes: c.on + c.off,
      state: null,
      stateLine: c.enabledNow ? "Collateral now" : "Not collateral now",
      stateReceipts: [
        {
          text: c.enabledNow ? "Collateral now" : "Not collateral now",
          receipt: switchReceipt(
            c,
            a.block,
            `${c.enabledNow ? "Collateral now" : "Not collateral now"} — whether this address’s ${
              ctx.reserves.find((r) => r.key === k)?.symbol ?? "reserve"
            } supply counts as collateral, from its latest collateral switch`,
            `${c.enabledNow ? "ReserveUsedAsCollateralEnabled" : "ReserveUsedAsCollateralDisabled"} log · reserve, user`,
          ),
        },
      ],
      ...(c.enabledNow ? {} : { off: true }),
      overviewCount: false,
      sections: [
        ...(c.on > 0 ? [{ kind: "to" as const, n: c.on, head: "Switched on", flows: [] }] : []),
        ...(c.off > 0 ? [{ kind: "from" as const, n: c.off, head: "Switched off", flows: [] }] : []),
      ],
      timelineHref: null,
    });
  }
  // A market the answer cannot count: the mark on each supply this address used there.
  const dep = ctx.deployment ?? AAVE_V3_RAIL;
  for (const m of dep.markets)
    if (blind(m.key))
      for (const r of ctx.reserves.filter((x) => x.market === m.key && routes[`supply:${x.key}`]?.state === "used"))
        out.push({
          id: `collateral:${r.key}`,
          market: r.key,
          station: `supply:${r.key}`,
          name: "Collateral",
          glyph: "tick",
          place: "start",
          txs: [],
          state: null,
          notCounted: reasonLine(a, `collateral:${m.key}`, "Rails does not count this market’s collateral switches."),
          sections: [],
          timelineHref: null,
        });
  for (const m of dep.markets) {
    const e = a.marks?.emode.find((x) => x.market === m.key);
    const notCounted = a.notCounted.includes(`emode:${m.key}`);
    if (!notCounted && !e) continue;
    const label = e && e.categoryNow > 0 ? ctx.emodeLabels?.[m.key]?.[String(e.categoryNow)] : undefined;
    out.push({
      id: `emode:${m.key}`,
      market: null,
      station: `zone:${m.key}`,
      name: `E-Mode in ${m.name}`,
      glyph: "bolt",
      txs: [],
      state: null,
      ...(notCounted
        ? { notCounted: reasonLine(a, `emode:${m.key}`, "Rails does not count this market’s E-Mode switches.") }
        : {
            changes: e!.switches,
            stateLine: emodeLine(e!.categoryNow, label),
            stateReceipts: [
              {
                text: emodeLine(e!.categoryNow, label),
                receipt: switchReceipt(
                  e!,
                  a.block,
                  `E-Mode now — this address’s E-Mode category in ${m.name}, from its latest E-Mode switch`,
                  "UserEModeSet log · categoryId",
                ),
              },
            ],
          }),
      sections: !notCounted && e!.switches > 0 ? [{ kind: "dot", n: e!.switches, head: "Switched", flows: [] }] : [],
      timelineHref: null,
    });
  }
  return [...out, ...aaveAllowanceMarks(a, ctx)];
}

/** An E-Mode mark's state line. */
const emodeLine = (category: number, label: string | undefined) =>
  category === 0 ? "E-Mode off" : `E-Mode: ${label ?? `category ${category}`}`;

/** A collateral or E-Mode state's receipt (ui-jobs 969): the latest switch
 *  event, at its block and transaction; an answer that names neither says
 *  the block its events are read through. */
function switchReceipt(at: AaveRailSetAt, served: string | null, summary: string, via: string): MapReceipt {
  return {
    summary: `${summary}${at.setBlock == null && served ? `, read through block ${Number(served).toLocaleString("en-US")}` : ""}.`,
    kind: "chain",
    pclass: "emitted",
    via,
    ...(at.setBlock ? { source: { block: at.setBlock, ...(at.setTx ? { txHash: at.setTx } : {}) } } : {}),
  };
}

/** The allowance marks (decision 0075; ui-jobs 963): a key inside the end
 *  of each debt a delegate borrowed on, carrying the delegate's footpath
 *  (`delegate:<reserve>`) as its party, so on the overview it stands for
 *  the footpath's mark, a drawing inside the reserve's box. On the
 *  reserve's map, where it opens, its pop-up names the delegate, counts
 *  its borrows and says the allowance is not read. */
function aaveAllowanceMarks(a: AaveRailAnswer, ctx: AaveRailContext): RailStationMarkModel[] {
  const dep = ctx.deployment ?? AAVE_V3_RAIL;
  const words = dep.third?.mark;
  return footpathsOf(dep)(a, ctx, null).map((f) => {
    const n = (f.sections ?? []).reduce((t, x) => t + x.n, 0);
    return {
      // Aave V4's supply side: "allowance-supply:<reserve>".
      id: f.id.startsWith("delegate:") ? `allowance:${f.market}` : f.id.replace(/^delegate/, "allowance"),
      market: f.market,
      station: f.station,
      name: words?.name ?? "Allowance",
      glyph: "key",
      place: "end",
      party: f.id,
      txs: [],
      changes: n,
      unit: words?.unit ?? { one: "borrow by the delegate", many: "borrows by the delegate" },
      overviewCount: false,
      state: null,
      sections: [{ kind: "from", n, head: words?.head ?? "Borrowed by the delegate", flows: [] }],
      note: words?.note ?? AAVE_ALLOWANCE_NOT_COUNTED,
      timelineHref: null,
    };
  });
}

/** A deployment's footpaths: its third party's, else the credit delegates'. */
const footpathsOf = (dep: AaveRailDeployment) => dep.third?.footpaths ?? aaveFootpaths;

/** The delegation allowance's line in a footpath's pop-up. */
export const AAVE_ALLOWANCE_NOT_COUNTED =
  "Rails does not read the delegation allowance yet, so the map does not say how much more the delegate may borrow.";

/** The delegates that borrowed on this address's debt (decision 0075;
 *  ui-jobs 963), one footpath per reserve: on the reserve's map a footpath
 *  down to the delegate; on the overview its allowance mark carries its
 *  badge. On one transaction's map, only where that transaction is one of
 *  the delegate's borrows. */
function aaveFootpaths(a: AaveRailAnswer, ctx: AaveRailContext, tx: string | null): RailFootpathModel[] {
  const via = (ctx.deployment ?? AAVE_V3_RAIL).via;
  const out: RailFootpathModel[] = [];
  for (const r of ctx.reserves) {
    const fs = a.footpaths.filter(
      (f) => f.market === r.market && f.reserve === r.address && (!tx || f.txs.includes(tx)),
    );
    if (fs.length === 0) continue;
    const who = fs.length === 1 ? aaveShort(fs[0].delegate) : `${fs.length} delegates`;
    const token = ctx.tokens[r.address];
    // The debt added: the answer's sum over the whole history. One
    // transaction's map draws the count alone: the answer gives no amount
    // for one delegated borrow, and its borrow legs are the address's.
    const raw = tx ? ZERO : fs.reduce((t, f) => t + big(f.raw), ZERO);
    const n = fs.reduce((t, f) => t + (tx ? 1 : f.borrows), 0);
    // Read with no block bound (the server's footpath query), so it cites
    // no block.
    const receipt: MapReceipt = {
      summary: `Borrowed by the delegate — the ${r.symbol} the delegate borrowed on this address’s debt, summed over ${printCount(n)} ${n === 1 ? "borrow" : "borrows"}.`,
      kind: "chain-derived",
      pclass: "indexed",
      via: `${via} · footpaths.amount_raw`,
      formula: "Σ footpaths.amount_raw over the delegate's borrows",
      rows: n,
    };
    const amounts =
      token && raw > ZERO
        ? [
            {
              asset: token.symbol,
              address: r.address,
              raw: raw.toString(),
              decimals: token.decimals,
              text: amountText(raw, { symbol: token.symbol, address: r.address, decimals: token.decimals }, []),
              receipt,
            },
          ]
        : [];
    out.push({
      id: `delegate:${r.key}`,
      market: r.key,
      station: `debt:${r.key}`,
      third: "delegate",
      name: aaveDelegateName(fs.map((f) => aaveShort(f.delegate))),
      words: `This address let ${who} borrow ${r.symbol} against its collateral. The debt is this address’s.`,
      sections: [
        {
          kind: "from",
          n,
          head: "Borrowed by the delegate",
          // One borrow, one row: the debt this address took on is what
          // went to the delegate (Miles, 11 Dec 2026).
          flows: amounts.length ? [{ words: `debt added, sent to ${who}`, amounts }] : [],
        },
      ],
      notCounted: AAVE_ALLOWANCE_NOT_COUNTED,
    });
  }
  return out;
}

/** The Swap adapter while the answer does not count it. */
const swapAdapter = (): RailRouterModel => ({
  count: 0,
  routes: [],
  unrouted: 0,
  timelineHref: null,
  legs: [],
  notCounted: AAVE_SWAP_ADAPTER_NOT_COUNTED,
});

/** The address's whole map under one transaction's sheet: from its rows on
 *  the address's answer, from its totals on one transaction's. */
function wholeOf(a: AaveRailAnswer, ctx: AaveRailContext): { whole?: RailWholeModel } {
  const dep = ctx.deployment ?? AAVE_V3_RAIL;
  if (a.totalRows != null) return { whole: railWholeOf(buildAaveRailModel(a, ctx)) };
  if (!a.routeTotals) return {};
  const counts: Record<string, number> = {};
  for (const [raw, n] of Object.entries(a.routeTotals)) {
    const ref = aaveRouteRef(raw, dep);
    const id = ref && mapId(ctx.reserves, ref);
    if (id) counts[id] = (counts[id] ?? 0) + n;
  }
  const signals = new Set<string>();
  for (const raw of Object.keys(a.signalTotals ?? {})) {
    const s = signalRef(raw, dep);
    const k = s && keyOf(ctx.reserves, s.market, s.reserve);
    if (s && k) signals.add(`${s.name === "bad_debt" ? "bad-debt" : "liquidated"}:${k}`);
  }
  for (const f of a.footpaths) {
    const k = keyOf(ctx.reserves, f.market, f.reserve);
    if (k && onDebt(f)) signals.add(`debt:${k}`);
  }
  return { whole: aaveRailStates(ctx.reserves, counts, signals, { gap: false, one: false }, null, dep).whole };
}

/** Every flow the map draws: its key, its rule's id and its reserve. */
function aaveLaneSpecs(
  reserves: readonly AaveRailReserve[],
  dep: AaveRailDeployment,
): { key: string; id: string; group: string | null }[] {
  const per = ["lent-out", "borrowed", "interest", "seized", "fee", "to-treasury", ...(dep.cover ? ["umbrella"] : [])];
  return [
    { key: "reserve-factor", id: "reserve-factor", group: null },
    ...reserves.map((r) => ({ key: `reserve-factor:${r.key}`, id: `reserve-factor:${r.key}`, group: null })),
    ...reserves.flatMap((r) => per.map((id) => ({ key: `${id}:${r.key}`, id, group: r.key }))),
  ];
}

/** The one rule from counts to states: each route's state from its
 *  transactions, each flow's touch from the signals plus the routes used.
 *  The overview and the whole map under a sheet both come through here. */
export function aaveRailStates(
  reserves: readonly AaveRailReserve[],
  counts: Record<string, number>,
  signals: ReadonlySet<string>,
  facts: RailViewFacts,
  gap: RailGap | null,
  dep: AaveRailDeployment = AAVE_V3_RAIL,
): { whole: RailWholeModel; signals: Set<string> } {
  const family = aaveRailFamily(reserves, dep);
  const all = new Set(signals);
  const routes: RailWholeModel["routes"] = {};
  for (const id of aaveRailRouteIds(reserves, dep)) {
    const n = counts[id] ?? 0;
    const state = railDecide(family, id.split(":")[0], n, facts).state;
    // zap 0: the answer counts no transaction through a swap adapter, and
    // the map says so in its place (AAVE_SWAP_ADAPTER_NOT_COUNTED); its
    // not_counted lists collateral and E-Mode switches alone.
    routes[id] = { state, zap: 0, direct: n };
    if (state === "used") all.add(id);
  }
  const lanes: RailWholeModel["lanes"] = {};
  for (const l of aaveLaneSpecs(reserves, dep))
    lanes[l.key] = { touched: gap ? null : railLaneTouchedBy(family, l.id, all, l.group) };
  return { whole: { routes, lanes, gap, tx: null }, signals: all };
}

const marketName = (m: string, dep: AaveRailDeployment) => dep.markets.find((x) => x.key === m)?.name ?? m;

const where = (
  reserves: readonly AaveRailReserve[],
  kind: AaveRouteKind,
  key: string | null,
  dep: AaveRailDeployment,
): string => {
  const r = reserves.find((x) => x.key === key);
  switch (kind) {
    case "supply":
      return `the ${marketName(r?.market ?? "", dep)} ${r?.symbol ?? ""} supply`;
    case "borrow":
      return `the ${marketName(r?.market ?? "", dep)} ${r?.symbol ?? ""} debt`;
    case "transfers":
      return "other addresses";
    case "rewards":
      return "the rewards";
    case "as-liquidator":
      return "other accounts’ liquidations";
    default:
      return "flash loans";
  }
};

function laneModels(
  reserves: readonly AaveRailReserve[],
  routes: Record<string, RailRoute>,
  signals: Set<string>,
  states: RailWholeModel,
  gap: RailGap | null,
  partial: { read: number } | null,
  one: boolean,
  dep: AaveRailDeployment,
  anyone: boolean,
): Record<string, RailLaneModel> {
  const out: Record<string, Omit<RailLaneModel, "faded">> = {};
  const n = (id: string) => routes[id]?.txs.length ?? 0;
  const who = one ? "This transaction" : "This address";
  const none = (full: string) =>
    partial && !one ? full.replace(/\.$/, ` in the newest ${railTxWords(partial.read)} read.`) : full;
  const add = (key: string, id: string, note: string, part: string, amounts: RailFlow[] = []) => {
    out[key] = { id, touched: states.lanes[key]?.touched ?? null, note, part, amounts };
  };
  /** The address's borrows and a delegate's on its debt, in words. */
  const debtWords = (rs: readonly AaveRailReserve[]) => {
    const own = rs
      .filter((r) => n(`borrow:${r.key}`) > 0)
      .map((r) => (one ? r.symbol : `${r.symbol} on ${railTxWords(n(`borrow:${r.key}`))}`));
    const lent = rs.filter((r) => signals.has(`debt:${r.key}`)).map((r) => r.symbol);
    const parts = [
      own.length ? `${who} borrowed ${railListWords(own)}.` : null,
      lent.length
        ? (dep.third?.lane(railListWords(lent)) ?? `A delegate borrowed ${railListWords(lent)} on this address’s debt.`)
        : null,
    ].filter((x): x is string => x != null);
    return parts.length ? parts.join(" ") : none(`${who} had no debt here.`);
  };
  const fee = dep.fee ?? "reserve factor";
  add(
    "reserve-factor",
    "reserve-factor",
    `Each reserve sends a share of the interest its borrowers pay, the ${fee}, to the Treasury.`,
    debtWords(reserves),
  );
  for (const r of reserves) {
    const k = r.key;
    const sym = r.symbol;
    add(
      `reserve-factor:${k}`,
      `reserve-factor:${k}`,
      `The ${sym} reserve sends its ${fee} to the Treasury.`,
      debtWords([r]),
    );
    const supplied =
      n(`supply:${k}`) > 0
        ? one
          ? `${who} moved ${sym} on its supply.`
          : `${who} moved ${sym} on its supply on ${railTxWords(n(`supply:${k}`))}.`
        : none(`${who} made no ${sym} supply change.`);
    const liq = signals.has(`liquidated:${k}`);
    const g = (id: string, note: string, part: string) => add(`${id}:${k}`, id, note, part);
    g("lent-out", `What suppliers deposit, the reserve lends to borrowers.`, supplied);
    g("borrowed", `Borrowers take their ${sym} from the reserve.`, debtWords([r]));
    g("interest", `Borrowers’ interest goes to the ${sym} suppliers, less the reserve factor.`, supplied);
    g(
      "seized",
      `A liquidator repays part of an account’s debt and takes as much of its collateral, with a ${
        r.bonus != null ? `${aavePercent(r.bonus)} ` : ""
      }bonus on top.`,
      liq ? `${who} had a liquidation take ${sym}.` : none(`${who} had no liquidation take ${sym}.`),
    );
    g(
      "fee",
      "A share of the liquidation bonus goes to the Treasury.",
      liq ? `${who} had a liquidation take ${sym}.` : none(`${who} had no liquidation take ${sym}.`),
    );
    g(
      "to-treasury",
      `A share of the interest borrowers pay, the ${fee}${
        r.reserveFactor != null ? ` (${aavePercent(r.reserveFactor)})` : ""
      }, goes to the Treasury.`,
      debtWords([r]),
    );
    if (dep.cover)
      g(
        "umbrella",
        `${dep.cover} covers bad debt. Bad debt is what a liquidation leaves once an account has no collateral left.`,
        signals.has(`bad-debt:${k}`)
          ? `${who} had ${sym} debt written off as bad debt.`
          : none(`${who} had no ${sym} debt written off.`),
      );
  }
  for (const l of Object.values(out)) {
    const blind = l.touched === null ? railLaneBlindBy({ laneRules: {}, notCounted: AAVE_NOT_COUNTED }, l.id) : null;
    if (blind) l.part = RAIL_NOT_COUNTED_LINE;
  }
  if (gap) for (const l of Object.values(out)) Object.assign(l, { part: railGapLine(gap), amounts: [] });
  if (anyone) for (const l of Object.values(out)) l.part = "";
  return Object.fromEntries(
    Object.entries(out).map(([k, l]) => [k, { ...l, faded: one ? l.touched === false : false }]),
  );
}

function stationModels(
  reserves: readonly AaveRailReserve[],
  dep: AaveRailDeployment,
  anyone = false,
): Record<string, RailStationModel> {
  const s: Record<string, RailStationModel> = {};
  const add = (key: string, id: string, name: string, blurb: string) => {
    s[key] = { id, name, blurb };
  };
  add(
    "treasury",
    "treasury",
    "Treasury",
    `${dep.house}’s Treasury: it takes each reserve’s ${dep.fee ?? "reserve factor"} and a share of liquidation bonuses.`,
  );
  add("transfers", "transfers", "Other addresses", `${dep.aToken}s sent to and received from other addresses.`);
  add("rewards", "rewards", "Rewards", "Incentives paid on supplies and borrows, claimed from the rewards controller.");
  add(
    "as-liquidator",
    "as-liquidator",
    "As liquidator",
    anyone ? "An address liquidating other accounts." : "This address liquidating other accounts.",
  );
  if (aaveOutsideDrawn(dep, "flash-loans"))
    add("flash-loans", "flash-loans", "Flash loans", "Loans taken and repaid in one transaction.");
  for (const r of reserves) {
    const m = marketName(r.market, dep);
    add(
      `supply:${r.key}`,
      "supply",
      `${r.symbol} supply`,
      `Every ${m} account’s ${r.symbol} supplied to ${dep.house}. It earns the interest borrowers pay.`,
    );
    add(`debt:${r.key}`, "debt", `${r.symbol} debt`, `Every ${m} account’s ${r.symbol} debt, which pays interest.`);
    add(
      `reserve:${r.key}`,
      "reserve",
      `${r.symbol} reserve`,
      `The ${r.symbol} the ${m} market holds, shared by all its accounts: what suppliers deposit and borrowers draw.`,
    );
    if (r.delegates?.length)
      add(
        `delegate:${r.key}`,
        "delegate",
        (dep.third?.name ?? aaveDelegateName)(r.delegates),
        dep.third?.blurb(r.symbol) ?? `Borrows ${r.symbol} on this address’s debt, against its collateral.`,
      );
    if (r.supplyParties?.length && dep.third)
      add(`delegate-supply:${r.key}`, "delegate-supply", dep.third.name(r.supplyParties), dep.third.blurb(r.symbol));
    add(
      `liquidators:${r.key}`,
      "liquidators",
      "Liquidators",
      "Anyone may liquidate an account whose health factor falls below 1.",
    );
  }
  return s;
}
