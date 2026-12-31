// How one address used Liquity V2, as a rail map (ui-jobs 875): which of the
// fixed network's routes (lib/liquity-v2/rail-map-layout.ts) its
// transactions travelled, which protocol flows its activity touched, and what
// each route's pop-up says. Built on the Next server from the rail answer
// (GET /api/liquity-v2/rail/<address>), read through ONE adapter,
// `liquityRailAnswer`, so the answer's field names live in one place. The
// one route-state rule, its words and the route records are the shared rail
// map's (lib/shared/rail-map); the family is LIQUITY_V2_RAIL
// (lib/liquity-fork/rail-map-family.ts).
//
// COUNTING. A transaction counts once on each route the answer lists for
// it. While the answer is not served (still read, too heavy, or the route
// not deployed), every route and flow is not counted and the map says why.
// `?tx=<hash>` draws one row of the rows read, as the Polaris map does.
//
// The whole map under the sheet (ui-jobs 954). One function,
// `liquityRailStates`, turns per-route counts and the map's signals into
// route states and flow touches, for the overview and for `whole` alike.
// The overview's counts and signals come from its rows. On the address's
// answer `whole` comes from its rows too, unless they are the newest of more
// and the answer has 954's shape, when it comes from the summary
// (route_totals, signal_totals, flows); on one transaction's answer it
// comes from the summary the route carries on `?tx=`. Without that summary
// (too heavy, incomplete, or a route that predates it) `whole` is left out
// and the map draws without the sheet.
//
// RATE NOW (ui-jobs 956). Where the answer carries `marks.rate`, each
// branch's rate mark states the rate of the address's Troves held now and
// who sets it (the owner, or a batch manager with its fee), and `footpaths`
// names each batch manager; without them (an older answer) the footpaths are
// read from the rows' Trove operations and the mark states nothing.
//
// Pure, and imports nothing through `@/`, so scripts/test loads it directly.

import type {
  RailFlow,
  RailGap,
  RailHitPopup,
  RailLaneHit,
  RailLaneModel,
  RailLink,
  RailModel,
  RailRoute,
  RailSection,
  RailFootpathModel,
  RailStationMarkModel,
  RailStationModel,
  RailWay,
  RailWholeModel,
} from "../shared/rail-map/types";
import { mapExact, type MapReceipt } from "../shared/protocol-map/types";
import { timesInWords } from "../shared/times-in-words.ts";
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
  railSections,
  railTimeOf,
  railWholeOf,
  type RailAct,
  type RailAmountText,
  type RailLeg,
  type RailRouteHits,
} from "../shared/rail-map/build";
import { formatCompact } from "../shared/format-compact";
import { fmtColl, fmtDebt, fmtGain, fmtKept, fmtRate } from "../liquity/figure-format";
import { railPickTx } from "../shared/rail-map/tx";
import {
  LIQUITY_ROUTE_NAME,
  liquityRailFamily,
  liquityRouteColour,
  type LiquityRouteKind,
  type LiquityViewFacts,
} from "../liquity-fork/rail-map-family";
import { LIQUITY_BRANCH_ROUTES, LIQUITY_STATION, type LiquityRailConfig } from "./rail-map-layout";
import { printCount } from "../shared/plural.ts";

const ETHEREUM_CHAIN_ID = 1;
const VIA = "GET /api/liquity-v2/rail/<address>";
const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();
const ZERO = BigInt(0);
const big = (raw: unknown): bigint => {
  const s = typeof raw === "number" ? String(Math.trunc(raw)) : typeof raw === "string" ? raw.split(".")[0] : "";
  return /^-?\d+$/.test(s) ? BigInt(s) : ZERO;
};

/** A raw amount as a number of tokens. */
function tokens(raw: bigint, decimals: number): number {
  const base = BigInt(10) ** BigInt(decimals);
  return Number(raw / base) + Number(raw % base) / 10 ** decimals;
}

/** A map figure as the Liquity V2 event panel writes that leg's field
 *  (ui-jobs 954): a Trove's collateral and debt as the Trove card's grid,
 *  a deposit's BOLD and its collateral gain as the Stability Pool row. */
const amountText: RailAmountText = (raw, token, fields) => {
  const n = tokens(raw, token.decimals ?? 18);
  switch (fields[0]?.replace(/^legs · /, "")) {
    case "collateral":
      return fmtColl(n);
    case "debt":
      return fmtDebt(n);
    case "coll_gain":
      return fmtGain(n);
    case "deposit":
    case "yield":
      return fmtKept(n);
    default:
      return formatCompact(n);
  }
};

/** Liquity V2 as the map names it: its branches in the overview's order
 *  (WETH Piccadilly blue, wstETH a DLR teal, rETH London Overground orange,
 *  cased on the light canvas, where it reads under 3:1). */
export const LIQUITY_V2_RAIL_CONFIG: LiquityRailConfig = {
  protocol: "Liquity V2",
  short: "Liquity",
  stable: "BOLD",
  branches: [
    { key: "weth", symbol: "WETH", colour: { light: "#003688", dark: "#5C85E0" } },
    { key: "wsteth", symbol: "wstETH", colour: { light: "#00A4A7", dark: "#2BC4C6", ink: "#00787A", cased: true } },
    { key: "reth", symbol: "rETH", colour: { light: "#EE7C0E", dark: "#F28C28", ink: "#C2410C", cased: true } },
  ],
  interest: { pool: 75, gov: 25 },
  staking: "LQTY staking",
  initiatives: "PIL initiatives",
  initiativesTag: "PIL",
};

export const LIQUITY_V2_RAIL = liquityRailFamily({
  ...LIQUITY_V2_RAIL_CONFIG,
  id: "liquity-v2",
  chainId: ETHEREUM_CHAIN_ID,
  protocolIcon: "liquity",
});

// ── The adapter: every read of the rail answer ──────────────────────────────

/** One leg of a route: a token moved into Liquity V2 (`in`, from the
 *  address) or out of it (`out`, to the address). */
export interface LiquityRailLeg {
  symbol: string;
  decimals: number;
  kind: string;
  dir: "in" | "out";
  raw: string;
}

/** One route a row travelled, with the map's route id ("borrow:weth"). */
export interface LiquityRailHit {
  id: string;
  kind: LiquityRouteKind;
  /** The branch key (lower-cased), or null. */
  branch: string | null;
  troveId: string | null;
  operations: string[];
  /** It came through Multiply (read only where the answer serves it). */
  viaMultiply: boolean;
  legs: LiquityRailLeg[];
  nft: { dir: "sent" | "received"; counterparty: string | null } | null;
}

export interface LiquityRailRow {
  hash: string;
  block: string | null;
  time: number | null;
  index: number;
  routes: LiquityRailHit[];
  signals: LiquityRailSignal[];
}

/** A flow that reached a Trove of the address in this transaction
 *  (`redeemed_against`, `liquidated`, `in_batch`). A redemption's or a
 *  liquidation's row is another address's transaction; it carries the
 *  Trove's debt and collateral changes, negative raw amounts. */
export interface LiquityRailSignal {
  signal: string;
  branch: string | null;
  troveId: string | null;
  debtChangeRaw: string | null;
  collChangeRaw: string | null;
}

/** The rail answer as the map reads it. `incomplete`: a Trove NFT left the
 *  address with no stored arrival, so no rows are served (`ownership_gaps`
 *  names the Troves); `reading`: a status the map does not know; `unserved`:
 *  the route answered 404 (not deployed). */
export interface LiquityRailAnswer {
  status: "ok" | "incomplete" | "too_heavy" | "reading" | "unserved";
  /** The server's route ids it cannot see ("surplus:WETH", "via-multiply"). */
  notCounted: string[];
  totalRows: number | null;
  rows: LiquityRailRow[] | null;
  /** The branches (keys) where the address held a Trove at some point, so
   *  its interest flow touched the branch (`flows.<branch>.interest`). */
  interest: string[];
  /** The newest block the answer's sources are served through. */
  block: string | null;
  /** The address's whole history as counts: each map route id's
   *  transactions and the map's signals (`summaryOf`). Null where the
   *  answer carries no route_totals, signal_totals and flows. */
  summary: LiquityRailSummary | null;
  /** Why each kind of `notCounted` is ("rate-delegate", the part before the
   *  colon), in the answer's words. */
  notCountedReason: Record<string, string>;
  /** The rate mark's transactions per branch key over the whole history
   *  (`rate_totals`), or null where the answer carries none. */
  rateTotals: Record<string, number> | null;
  /** Whether the answer serves a batch manager's rate changes on the
   *  address's Troves: some row carries one and `not_counted` does not list
   *  "rate-delegate:batch". Rails stores no BatchUpdated per Trove, so
   *  rails-server serves none yet. */
  batchRateServed: boolean;
  /** Each Trove held now and open, its rate and who sets it (`marks.rate`,
   *  ui-jobs 956), or null where the answer carries none. */
  rateNow: LiquityRateNow[] | null;
  /** Each batch manager holding the rate of a Trove held now
   *  (`footpaths`), or null where the answer carries none. */
  footpaths: LiquityBatchFootpath[] | null;
}

/** A Trove's rate now (`marks.rate`): an annual fraction at `decimals`
 *  (1e18 = 100 %), null for a batched Trove whose manager has no stored
 *  rate; set by its owner or by its batch manager (`delegate`), whose
 *  management fee is at the same decimals. */
export interface LiquityRateNow {
  /** The branch key ("weth"). */
  branch: string;
  troveId: string;
  rateRaw: string | null;
  decimals: number;
  setBy: "owner" | "batch_manager";
  delegate: string | null;
  feeRaw: string | null;
  /** The block and transaction of the event its rate is read from
   *  (`as_of_block`, `as_of_tx`), or null. */
  asOfBlock: string | null;
  asOfTx: string | null;
}

/** A batch manager holding the rate of the address's Troves on a branch. */
export interface LiquityBatchFootpath {
  branch: string;
  delegate: string;
  troveIds: string[];
}

export interface LiquityRailSummary {
  routes: Record<string, number>;
  signals: string[];
  /** The answer has ui-jobs 954's shape (rails-server b791bc5a): a
   *  `summary` field, or `sp_gain` in its flows. An older answer's flows
   *  carry no Stability Pool gain, so its summary misses that signal. */
  complete: boolean;
}

/** A server signal's name on the map ("redeemed_against" → "redeemed"). */
const SIGNAL_OF: Record<string, string> = {
  redeemed_against: "redeemed",
  liquidated: "liquidated",
  in_batch: "batched",
};

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
const str = (x: unknown): string | null => (typeof x === "string" ? x : typeof x === "number" ? String(x) : null);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** A server branch id ("WETH") as the map's key ("weth"), where it names one. */
const branchKey = (raw: unknown): string | null => {
  const k = lc(str(raw));
  return LIQUITY_V2_RAIL_CONFIG.branches.some((b) => b.key === k) ? k : null;
};

/** A route id of the answer ("borrow:WETH") as the map's ("borrow:weth"),
 *  or null where the map does not draw it. */
function mapRouteId(
  raw: string,
  branchRaw?: unknown,
): { id: string; kind: LiquityRouteKind; branch: string | null } | null {
  const [kindRaw, inId] = raw.split(":");
  const kind = kindRaw as LiquityRouteKind;
  if (!(kind in LIQUITY_ROUTE_NAME)) return null;
  const branch = branchKey(inId ?? branchRaw);
  const isBranchRoute = (LIQUITY_BRANCH_ROUTES as readonly string[]).includes(kind);
  if (isBranchRoute && !branch) return null;
  return { id: isBranchRoute ? `${kind}:${branch}` : kind, kind, branch };
}

/** A whole-address answer's JSON as the route answers `?tx=<hash>`
 *  (rails-server liquityV2Rail.ts): on "ok", rows holds that transaction's
 *  row alone ([] where the address has none in it); total_rows, limit and
 *  offset are null. `summary` "ok" keeps route_totals, signal_totals and
 *  flows; "too_heavy" nulls them, as past the route's gate; "none" nulls
 *  them with no `summary` field, as a route that predates it. The
 *  development fixture's `?tx=` read. */
export function liquityRailTxJson(
  json: unknown,
  tx: string,
  summary: "ok" | "too_heavy" | "none" = "ok",
): Record<string, unknown> {
  const d = obj(json);
  const hash = tx.toLowerCase();
  if (d.status !== "ok") return { ...d, tx: hash, ...(d.status === "incomplete" ? { summary: "incomplete" } : {}) };
  const nulls = {
    route_totals: null,
    rate_totals: null,
    signal_totals: null,
    flows: null,
    marks: null,
    footpaths: null,
  };
  return {
    ...d,
    ...(summary === "ok" ? {} : nulls),
    ...(summary === "none" ? {} : { summary }),
    total_rows: null,
    limit: null,
    offset: null,
    tx: hash,
    rows: arr(d.rows).filter((r) => lc(str(obj(r).tx_hash)) === hash),
  };
}

/** The answer's summary as the map counts it: route_totals by map route
 *  id, and the map's signals from signal_totals and flows (`interest:<b>`,
 *  `sp-gain:<b>`). Null where any of the three is missing. */
function summaryOf(d: Record<string, unknown>): LiquityRailSummary | null {
  if (!d.route_totals || !d.signal_totals || !d.flows || typeof d.route_totals !== "object") return null;
  const routes: Record<string, number> = {};
  for (const [raw, n] of Object.entries(obj(d.route_totals))) {
    const r = mapRouteId(raw);
    if (r && typeof n === "number" && n > 0) routes[r.id] = (routes[r.id] ?? 0) + n;
  }
  const signals = new Set<string>();
  for (const [raw, n] of Object.entries(obj(d.signal_totals))) {
    const [name, b] = raw.split(":");
    const branch = branchKey(b);
    if (branch && SIGNAL_OF[name] && typeof n === "number" && n > 0) signals.add(`${SIGNAL_OF[name]}:${branch}`);
  }
  let spGain = false;
  for (const [k, v] of Object.entries(obj(d.flows))) {
    const branch = branchKey(k);
    if (!branch) continue;
    if ("sp_gain" in obj(v)) spGain = true;
    if (obj(v).interest === true) signals.add(`interest:${branch}`);
    if (obj(v).sp_gain === true) signals.add(`sp-gain:${branch}`);
  }
  return { routes, signals: [...signals].sort(), complete: "summary" in d || spGain };
}

// The Trove operations that set the interest rate or who sets it (ui-jobs
// 964): a rate change, a batch joined or left, and a batch manager's rate
// change where the answer carries one. rails-server's
// services/liquity-v2-rail.ts keeps a copy (RATE_OPS); change both.
export const LIQUITY_RATE_OPS: ReadonlySet<string> = new Set([
  "adjustTroveInterestRate",
  "setInterestBatchManager",
  "removeFromBatch",
  "setBatchManagerAnnualInterestRate",
]);

// The Trove operations that hand the rate to a batch manager: a join, and an
// open that joins a batch, which counts on the rate mark and stays a Borrow
// open. rails-server's services/liquity-v2-rail.ts keeps a copy (JOIN_OPS);
// change both. An individual interest delegate sets the rate through
// BorrowerOperations, which emits no Trove operation of its own: its rate
// changes read as the owner's (`adjustTroveInterestRate`), and the answer
// lists it in not_counted ("rate-delegate:individual").
const LIQUITY_JOIN_OPS: ReadonlySet<string> = new Set(["setInterestBatchManager", "openTroveAndJoinBatch"]);

/** A row's routes with its rate-only Borrow hits taken off Borrow
 *  (decision 0075, ui-jobs 964): where every Borrow operation the
 *  transaction made on a branch is rate-only, its Borrow hits there become
 *  `rate:<branch>`, which no route draws: they count on the Troves
 *  station's rate mark alone. One that also moved value (an open, an
 *  adjustment, a close) stays on Borrow and counts on the mark too; a
 *  pending-debt apply alone stays a Borrow adjustment. */
export function liquityRateRouted(routes: LiquityRailHit[]): LiquityRailHit[] {
  const rateOnly = new Map<string, boolean>();
  for (const h of routes) {
    if (h.kind !== "borrow" || !h.branch) continue;
    const only = h.operations.length > 0 && h.operations.every((o) => LIQUITY_RATE_OPS.has(o));
    rateOnly.set(h.branch, (rateOnly.get(h.branch) ?? true) && only);
  }
  return routes.map((h) =>
    h.kind === "borrow" && h.branch && rateOnly.get(h.branch)
      ? { ...h, id: `rate:${h.branch}`, kind: "rate" as const }
      : h,
  );
}

/** The adapter: the rail answer's JSON (rails-server b791bc5a's shape) as
 *  the map reads it. A route the map does not draw is left out. */
export function liquityRailAnswer(json: unknown): LiquityRailAnswer {
  const d = obj(json);
  const status: LiquityRailAnswer["status"] =
    d.status === "too_heavy" || d.status === "incomplete" || d.status === "ok" ? d.status : "reading";
  const notCounted = arr(d.not_counted)
    .map((x) => str(x) ?? "")
    .filter(Boolean);
  const multiply = !notCounted.includes("via-multiply");
  const rows =
    d.rows == null || status !== "ok"
      ? null
      : arr(d.rows).flatMap((raw): LiquityRailRow[] => {
          const r = obj(raw);
          const hash = lc(str(r.tx_hash));
          if (!/^0x[0-9a-f]{64}$/.test(hash)) return [];
          const routes = arr(r.routes).flatMap((x): LiquityRailHit[] => {
            const h = obj(x);
            const route = mapRouteId(str(h.route) ?? "", h.branch);
            if (!route) return [];
            const nft = h.nft ? obj(h.nft) : null;
            return [
              {
                ...route,
                troveId: str(h.trove_id),
                operations: arr(h.operations).map((o) => str(o) ?? ""),
                viaMultiply: multiply && h.via_multiply === true,
                legs: arr(h.legs).map((l) => {
                  const g = obj(l);
                  return {
                    symbol: str(g.symbol) ?? "?",
                    decimals: typeof g.decimals === "number" ? g.decimals : 18,
                    kind: str(g.kind) ?? "",
                    dir: g.dir === "out" ? "out" : "in",
                    raw: str(g.raw) ?? "0",
                  };
                }),
                nft: nft
                  ? { dir: nft.dir === "sent" ? "sent" : "received", counterparty: lc(str(nft.counterparty)) || null }
                  : null,
              },
            ];
          });
          return [
            {
              hash,
              block: str(r.block_number),
              time: railTimeOf(str(r.block_timestamp)),
              index: typeof r.transaction_index === "number" ? r.transaction_index : 0,
              routes: liquityRateRouted(routes),
              signals: arr(r.signals).map((x) => {
                const s = obj(x);
                const signed = (x: unknown) => (/^-?\d+$/.test(str(x) ?? "") ? str(x) : null);
                return {
                  signal: str(s.signal) ?? "",
                  branch: branchKey(s.branch),
                  troveId: str(s.trove_id),
                  debtChangeRaw: signed(s.debt_change_raw),
                  collChangeRaw: signed(s.coll_change_raw),
                };
              }),
            },
          ];
        });
  const interest = Object.entries(obj(d.flows)).flatMap(([k, v]) => {
    const key = branchKey(k);
    return key && obj(v).interest === true ? [key] : [];
  });
  const blocks = Object.values(obj(d.served_thru_block))
    .map((b) => str(b))
    .filter((b): b is string => b != null && /^\d+$/.test(b));
  return {
    status,
    notCounted,
    totalRows: typeof d.total_rows === "number" ? d.total_rows : null,
    rows,
    interest,
    block: blocks.length ? blocks.reduce((a, b) => (BigInt(a) > BigInt(b) ? a : b)) : null,
    summary: status === "ok" ? summaryOf(d) : null,
    notCountedReason: Object.fromEntries(
      Object.entries(obj(d.not_counted_reason)).flatMap(([k, v]) => (str(v) ? [[k, str(v)!]] : [])),
    ),
    rateTotals: status === "ok" && d.rate_totals && typeof d.rate_totals === "object" ? rateTotalsOf(d) : null,
    // Inferred from the rows until rails-server sends an explicit flag. It
    // serves no batch rate change yet, so this is false on every real page
    // today; only a fixture's row makes it true.
    batchRateServed:
      !notCounted.includes("rate-delegate:batch") &&
      (rows ?? []).some((r) => r.routes.some((h) => h.operations.includes("setBatchManagerAnnualInterestRate"))),
    rateNow: status === "ok" && d.marks && Array.isArray(obj(d.marks).rate) ? rateNowOf(arr(obj(d.marks).rate)) : null,
    footpaths: status === "ok" && Array.isArray(d.footpaths) ? footpathsOf(d.footpaths) : null,
  };
}

/** `rate_totals` by branch key ("rate:WETH" → "weth"). */
function rateTotalsOf(d: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [raw, n] of Object.entries(obj(d.rate_totals))) {
    const [kind, b] = raw.split(":");
    const branch = branchKey(b);
    if (kind === "rate" && branch && typeof n === "number") out[branch] = (out[branch] ?? 0) + n;
  }
  return out;
}

const rawOrNull = (x: unknown): string | null => {
  const s = str(x);
  return s != null && /^\d+$/.test(s) ? s : null;
};

/** `marks.rate`: a mark on a branch the map draws, with a Trove id. */
function rateNowOf(raw: unknown[]): LiquityRateNow[] {
  return raw.flatMap((x): LiquityRateNow[] => {
    const m = obj(x);
    const branch = branchKey(m.branch);
    const troveId = str(m.trove_id);
    if (!branch || !troveId) return [];
    const batched = m.set_by === "batch_manager";
    return [
      {
        branch,
        troveId,
        rateRaw: rawOrNull(m.rate_raw),
        decimals: typeof m.decimals === "number" ? m.decimals : 18,
        setBy: batched ? "batch_manager" : "owner",
        delegate: batched ? lc(str(m.delegate)) || null : null,
        feeRaw: batched ? rawOrNull(m.management_fee_raw) : null,
        asOfBlock: rawOrNull(m.as_of_block),
        asOfTx: /^0x[0-9a-f]{64}$/.test(lc(str(m.as_of_tx))) ? lc(str(m.as_of_tx)) : null,
      },
    ];
  });
}

/** `footpaths`: the batch managers' (`kind` "batch_manager"; an entry of
 *  another kind is left out). */
function footpathsOf(raw: unknown[]): LiquityBatchFootpath[] {
  return raw.flatMap((x): LiquityBatchFootpath[] => {
    const f = obj(x);
    const branch = branchKey(f.branch);
    const delegate = lc(str(f.delegate));
    if ((f.kind != null && f.kind !== "batch_manager") || !branch || !/^0x[0-9a-f]{40}$/.test(delegate)) return [];
    return [{ branch, delegate, troveIds: arr(f.trove_ids).flatMap((t) => (str(t) ? [str(t)!] : [])) }];
  });
}

/** The answer while the route is not deployed: nothing served. */
export const LIQUITY_RAIL_UNSERVED: LiquityRailAnswer = {
  status: "unserved",
  notCounted: [],
  totalRows: null,
  rows: null,
  interest: [],
  block: null,
  summary: null,
  notCountedReason: {},
  rateTotals: null,
  batchRateServed: false,
  rateNow: null,
  footpaths: null,
};

// ── The model ────────────────────────────────────────────────────────────────

/** The links a route's pop-up makes. */
export interface LiquityRailContext {
  /** A Trove's page, by branch symbol and id. */
  troveHref: (symbol: string, id: string) => string;
  /** The address's Stability Pool deposit page on a branch. */
  depositHref: (symbol: string) => string;
  /** A route's place's timeline filtered to the route's transactions
   *  (ui-jobs 947), where the route has one place. */
  timelineHref?: (routeId: string, place: RailLink) => string;
}

const KINDS: LiquityRouteKind[] = ["redeem", "stake-vote", "other-addresses", "pools", "dex-swaps"];

/** Every route id the map draws. */
export function liquityRailRouteIds(): string[] {
  return [
    ...KINDS,
    ...LIQUITY_V2_RAIL_CONFIG.branches.flatMap((b) => LIQUITY_BRANCH_ROUTES.map((k) => `${k}:${b.key}`)),
  ];
}

const symbolOf = (key: string | null) => LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === key)?.symbol ?? "";

const where = (kind: LiquityRouteKind, branch: string | null): string => {
  const sym = symbolOf(branch);
  switch (kind) {
    case "borrow":
      return `the ${sym} Troves`;
    case "rate":
      return `the ${sym} Troves’ interest rate`;
    case "earn":
      return `the ${sym} Stability Pool`;
    case "surplus":
      return `the ${sym} collateral surplus`;
    case "redeem":
      return "Redemptions";
    case "stake-vote":
      return LIQUITY_V2_RAIL_CONFIG.staking;
    case "other-addresses":
      return "other addresses";
    default:
      return "the pools";
  }
};

const gapOf = (a: LiquityRailAnswer): RailGap | null =>
  a.status === "too_heavy" || a.status === "unserved"
    ? a.status
    : a.status === "incomplete"
      ? "ownership"
      : a.status !== "ok" || !a.rows
        ? "reading"
        : null;

/** The transactions the map draws, lower-cased: the rows read, none while
 *  the answer is not served. */
function allRows(a: LiquityRailAnswer): LiquityRailRow[] {
  const seen = new Set<string>();
  return (a.rows ?? []).filter((r) => (seen.has(r.hash) ? false : (seen.add(r.hash), true)));
}

// A Trove operation's action on Borrow (the TroveManager's TroveOperation
// names, tx-troves-words.ts). The answer's operations come in no fixed
// order, so a transaction with several takes the first by precedence:
// open, then close, then adjustment.
const TROVE_OPEN = new Set(["openTrove", "openTroveAndJoinBatch"]);
const TROVE_CLOSE = new Set(["closeTrove"]);
const TROVE_ADJUST = new Set([
  "adjustTrove",
  "adjustTroveInterestRate",
  "applyPendingDebt",
  "setInterestBatchManager",
  "removeFromBatch",
]);

const NOT_RECORDED: RailAct = { key: "none", head: "Direction not recorded", way: null, rank: 9 };

/** A hit's action on its route (ui-jobs 961), the pop-up section its
 *  transaction goes under whole, read with no dependence on the answer's
 *  order. Borrow: Trove opens (to), Trove closes (from), Trove adjustments
 *  (no fixed way), by that precedence over its operations. Earn, whose
 *  answer names no operation: from its `deposit` legs' net, Deposits (into
 *  the pool, to) or Withdrawals (from), else Claims (from) where it only
 *  claimed gains. Redeem: Redemptions (to). Other addresses: Troves sent
 *  (to), Troves received (from). Stake & vote: Stakes (to), Unstakes
 *  (from); any other operation Direction not recorded until its strings
 *  are confirmed. Surplus claim: Claims (from). Interest rate (ui-jobs
 *  964, 956), none moving value: Batch joins, then Batch exits, Batch
 *  rate changes and Rate changes, by that precedence. Anything else:
 *  Direction not recorded. */
export function liquityRailAct(h: Pick<LiquityRailHit, "kind" | "operations" | "legs" | "nft">): RailAct {
  const has = (set: ReadonlySet<string>) => h.operations.some((o) => set.has(o));
  const moved = (kind: string) => h.legs.some((l) => l.kind === kind && big(l.raw) > ZERO);
  switch (h.kind) {
    case "borrow":
      if (has(TROVE_OPEN)) return { key: "open", head: "Trove opens", way: "to", rank: 0 };
      if (has(TROVE_CLOSE)) return { key: "close", head: "Trove closes", way: "from", rank: 2 };
      if (has(TROVE_ADJUST))
        return {
          key: "adjust",
          head: "Trove adjustments",
          way: null,
          rank: 1,
          words: { one: "Trove adjustment", many: "Trove adjustments" },
        };
      return NOT_RECORDED;
    case "rate":
      if (h.operations.some((o) => LIQUITY_JOIN_OPS.has(o)))
        return {
          key: "delegate",
          head: "Batch joins",
          way: null,
          rank: 1,
          words: { one: "batch join", many: "batch joins" },
        };
      if (h.operations.includes("removeFromBatch"))
        return {
          key: "undelegate",
          head: "Batch exits",
          way: null,
          rank: 2,
          words: { one: "batch exit", many: "batch exits" },
        };
      if (h.operations.includes("setBatchManagerAnnualInterestRate"))
        return {
          key: "batch-rate",
          head: "Batch rate changes",
          way: null,
          rank: 3,
          words: { one: "batch rate change", many: "batch rate changes" },
        };
      if (h.operations.includes("adjustTroveInterestRate"))
        return {
          key: "rate",
          head: "Rate changes",
          way: null,
          rank: 0,
          words: { one: "rate change", many: "rate changes" },
        };
      return NOT_RECORDED;
    case "earn": {
      // The deposit's net change, whatever order its legs come in.
      const net = h.legs
        .filter((l) => l.kind === "deposit")
        .reduce((k, l) => (l.dir === "in" ? k + big(l.raw) : k - big(l.raw)), ZERO);
      if (net > ZERO) return { key: "deposit", head: "Deposits", way: "to", rank: 0 };
      if (net < ZERO) return { key: "withdraw", head: "Withdrawals", way: "from", rank: 1 };
      if (moved("yield") || moved("coll_gain")) return { key: "claim", head: "Claims", way: "from", rank: 2 };
      return NOT_RECORDED;
    }
    case "redeem":
      return { key: "redeem", head: "Redemptions", way: "to", rank: 0 };
    case "other-addresses":
      if (!h.nft) return NOT_RECORDED;
      return h.nft.dir === "sent"
        ? { key: "sent", head: "Troves sent", way: "to", rank: 0 }
        : { key: "received", head: "Troves received", way: "from", rank: 1 };
    case "stake-vote":
      if (h.operations.includes("stake")) return { key: "stake", head: "Stakes", way: "to", rank: 0 };
      if (h.operations.includes("unstake")) return { key: "unstake", head: "Unstakes", way: "from", rank: 1 };
      return NOT_RECORDED;
    case "surplus":
      return { key: "claim", head: "Claims", way: "from", rank: 0 };
    default:
      return NOT_RECORDED;
  }
}

// The actions by precedence where one transaction has several on a route:
// what changed the position's existence first (open, close), then what
// moved value one way, then no fixed way, then not recorded.
const ACT_PRECEDENCE = [
  "open",
  "close",
  "deposit",
  "withdraw",
  "sent",
  "received",
  "stake",
  "unstake",
  "redeem",
  "claim",
  "adjust",
  "delegate",
  "undelegate",
  "batch-rate",
  "rate",
  "none",
];

/** Of a transaction's actions on one route, the one it counts under. */
export function liquityActFirst(a: RailAct | undefined, b: RailAct): RailAct {
  if (!a) return b;
  const at = (x: RailAct) => {
    const i = ACT_PRECEDENCE.indexOf(x.key);
    return i < 0 ? ACT_PRECEDENCE.length : i;
  };
  return at(b) < at(a) ? b : a;
}

/** The rate operations of a row's hits on a branch, Borrow's or rate-only. */
const rateOpsOn = (r: LiquityRailRow, branch: string): string[] => [
  ...new Set(
    r.routes
      .filter((h) => h.branch === branch && (h.kind === "borrow" || h.kind === "rate"))
      .flatMap((h) => h.operations.filter((o) => LIQUITY_RATE_OPS.has(o) || LIQUITY_JOIN_OPS.has(o))),
  ),
];

/** An address as the map writes it: "0x0000…73ba". */
export const liquityShort = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** An 18-decimal annual fraction (1e18 = 100 %) as a percentage. */
const pctOf = (raw: string, decimals: number): number => tokens(big(raw), decimals) * 100;

/** The rates of a branch's Troves in short words: one rate ("4.20%"), or
 *  the lowest to the highest ("4.20–5.00%"); null where none is stored. */
function rateRange(rates: readonly LiquityRateNow[]): string | null {
  const pcts = rates.flatMap((r) => (r.rateRaw != null ? [pctOf(r.rateRaw, r.decimals)] : []));
  if (pcts.length === 0) return null;
  const lo = fmtRate(Math.min(...pcts));
  const hi = fmtRate(Math.max(...pcts));
  return lo === hi ? lo : `${lo.replace(/%$/, "")}–${hi}`;
}

/** The rate mark's state line (ui-jobs 956): each Trove's rate now and who
 *  sets it, its owner or a batch manager with its management fee; with
 *  several Troves, each named. The batch managers' addresses are linked. */
function rateLine(
  rates: readonly LiquityRateNow[],
  sym: string,
): {
  line: string;
  links: { text: string; address: string }[];
  receipts: { text: string; value: string; receipt: MapReceipt }[];
  party: { line: string; receipts: { text: string; value: string; receipt: MapReceipt }[] } | null;
} | null {
  if (rates.length === 0) return null;
  const links: { text: string; address: string }[] = [];
  const receipts: { text: string; value: string; receipt: MapReceipt }[] = [];
  // The fee again for the batch manager's sheet, the same figure and receipt.
  const fees = new Map<string, { text: string; value: string; receipt: MapReceipt }>();
  const clauses = rates.map((r) => {
    const rate = r.rateRaw != null ? fmtRate(pctOf(r.rateRaw, r.decimals)) : null;
    if (rate)
      receipts.push({
        text: rate,
        value: pctExact(r.rateRaw!, r.decimals),
        receipt: rateReceipt(r, r.rateRaw!, "rate", sym),
      });
    let who = "set by its owner";
    if (r.setBy === "batch_manager" && r.delegate) {
      const short = liquityShort(r.delegate);
      links.push({ text: short, address: r.delegate });
      const fee = r.feeRaw != null && big(r.feeRaw) > ZERO ? fmtRate(pctOf(r.feeRaw, r.decimals)) : null;
      if (fee) {
        const said = {
          text: fee,
          value: pctExact(r.feeRaw!, r.decimals),
          receipt: rateReceipt(r, r.feeRaw!, "fee", sym),
        };
        receipts.push(said);
        if (!fees.has(r.delegate)) fees.set(r.delegate, said);
      }
      who = `set by batch manager ${short}${fee ? ` with a ${fee} management fee` : ""}`;
    } else if (r.setBy === "batch_manager") who = "set by a batch manager";
    const said = rate ? `now ${rate}, ${who}` : `${who}; its rate isn’t recorded yet`;
    return rates.length === 1 ? said : `Trove ${r.troveId.slice(0, 6)}… ${said}`;
  });
  const line = clauses.join("; ");
  const party = fees.size
    ? {
        line: [...fees.values()].map((f) => `Management fee ${f.text}`).join("; "),
        receipts: [...fees.values()],
      }
    : null;
  return { line: line.charAt(0).toUpperCase() + line.slice(1), links, receipts, party };
}

/** `streamVia()` (lib/liquity/event-provenance.ts), which this pure module
 *  cannot import. */
const STREAM_VIA = "rails-server index of decoded Liquity V2 logs";

/** A rate's exact percentage, from its raw fraction. */
const pctExact = (raw: string, decimals: number): string =>
  mapExact({ asset: "%", raw, decimals: decimals - 2, text: "" });

/** A rate's or a management fee's receipt: the field of the stored event it is
 *  read from, the Trove's last TroveUpdated or its batch manager's last
 *  BatchUpdated, at that event's block and transaction. */
function rateReceipt(r: LiquityRateNow, raw: string, what: "rate" | "fee", sym: string): MapReceipt {
  const batch = r.setBy === "batch_manager";
  const field = what === "fee" ? "_annualManagementFee" : "_annualInterestRate";
  const places = r.decimals - 2;
  const who = r.delegate ? `batch manager ${liquityShort(r.delegate)}` : "its batch manager";
  return {
    summary:
      what === "fee"
        ? `Management fee — the yearly fee ${who} takes from the ${sym} Troves in its batch, from its last BatchUpdated.`
        : batch
          ? `Interest rate — the yearly rate ${who} sets for the ${sym} Troves in its batch, from its last BatchUpdated.`
          : `Interest rate — the ${sym} Trove’s yearly rate, from the Trove’s last TroveUpdated.`,
    kind: "chain",
    pclass: "emitted",
    via: `${STREAM_VIA} · ${batch ? "BatchUpdated" : "TroveUpdated"} log · ${field} · ÷10^${places}`,
    scaling: {
      raw,
      places,
      why: "Liquity writes a rate as a fraction with 18 decimal places, where 1 means 100%",
      unit: "%",
    },
    ...(r.asOfBlock ? { source: { block: r.asOfBlock, ...(r.asOfTx ? { txHash: r.asOfTx } : {}) } } : {}),
  };
}

/** Each branch's interest rate mark on its Troves station (decision 0075,
 *  ui-jobs 964, 956): the transactions whose Trove operations set the rate
 *  or who sets it, each under one action (`liquityRailAct` on its rate
 *  operations): Rate changes, Batch joins, Batch exits, Batch rate changes.
 *  Where the answer carries `marks.rate`, the rate of each Trove held now
 *  is its state; on one transaction's map the mark states nothing. Where
 *  the rows read are the newest of more, the count is the answer's
 *  `rate_totals`, and the sections and the pop-up's read line count the
 *  rows read. With the answer not served, none. */
export function liquityRateMarks(
  rows: readonly LiquityRailRow[],
  ctx: LiquityRailContext,
  a: LiquityRailAnswer,
  gap: boolean,
  one: boolean,
  partial: boolean,
): RailStationMarkModel[] {
  if (gap) return [];
  // In the reader's words, not the answer's: what it misses, not why.
  const reason = a.notCounted.includes("rate-delegate:individual")
    ? "An individual interest delegate isn’t counted yet: a rate it sets shows here as this address’s."
    : null;
  return LIQUITY_V2_RAIL_CONFIG.branches.flatMap((b): RailStationMarkModel[] => {
    const acts = new Map<string, RailAct>();
    const log: NonNullable<RailStationMarkModel["log"]> = [];
    const places: RailLink[] = [];
    for (const r of rows) {
      const ops = rateOpsOn(r, b.key);
      if (ops.length === 0 || acts.has(r.hash)) continue;
      const act = liquityRailAct({ kind: "rate", operations: ops, legs: [], nft: null });
      acts.set(r.hash, act);
      log.push({
        tx: r.hash,
        time: r.time,
        by: act.key === "batch-rate" ? "delegate" : "own",
        what: LIQUITY_RATE_WHAT[act.key] ?? act.head,
      });
      for (const h of r.routes) {
        if (h.branch !== b.key || !h.troveId || (h.kind !== "borrow" && h.kind !== "rate")) continue;
        const href = ctx.troveHref(b.symbol, h.troveId);
        if (!places.some((p) => p.href === href)) places.push({ label: `${b.symbol} Trove`, href });
      }
    }
    const txs = [...acts.keys()];
    const rates = one ? [] : (a.rateNow ?? []).filter((r) => r.branch === b.key);
    const total = partial && !one ? a.rateTotals?.[b.key] : undefined;
    const changes = total != null ? Math.max(total, txs.length) : txs.length;
    if (changes === 0 && rates.length === 0) return [];
    const id = `rate:${b.key}`;
    const said = rateLine(rates, b.symbol);
    // A batch manager's rate change is its own act on the batch; the rest
    // are the address's, the whole history's count less the manager's read.
    // Where the answer serves the manager's changes and the rows read are
    // the newest of more, the unread changes are not told apart: both
    // counts are the rows read.
    const byDelegate = log.filter((x) => x.by === "delegate").length;
    const served = a.batchRateServed;
    const batched = rates.filter((r) => r.setBy === "batch_manager").length;
    log.sort((x, y) => (y.time ?? 0) - (x.time ?? 0));
    return [
      {
        id,
        market: b.key,
        station: `${LIQUITY_STATION.borrow.id}:${b.key}`,
        name: "Interest rate",
        glyph: "percent",
        // Inside the Troves at their right end (ui-jobs 965); a batch
        // manager's footpath, where one holds the rate, gives it the party
        // badge.
        place: "end",
        party: `delegate:${b.key}`,
        txs,
        ...(changes !== txs.length ? { changes } : {}),
        ...(total != null ? { readScoped: true as const } : {}),
        state: rateRange(rates),
        ...(said
          ? {
              stateLine: said.line,
              ...(said.links.length ? { stateLinks: said.links } : {}),
              ...(said.receipts.length ? { stateReceipts: said.receipts } : {}),
              ...(said.party ? { partyLine: said.party.line, partyReceipts: said.party.receipts } : {}),
            }
          : {}),
        ...(reason ? { note: reason } : {}),
        sections: railSections({ txs, zapTxs: new Set(), legs: [], acts }, `the ${b.symbol} Troves`, () => []),
        byOwn: served && total != null ? txs.length - byDelegate : Math.max(0, changes - byDelegate),
        byDelegate,
        ...(served ? { delegateServed: true as const } : {}),
        ...(rates.length ? { setBy: batched === 0 ? "own" : batched === rates.length ? "delegate" : "both" } : {}),
        log,
        timelineHref: !one && places.length === 1 && ctx.timelineHref ? ctx.timelineHref(id, places[0]) : null,
      },
    ];
  });
}

/** What each rate act did, for the rate sheet's list of changes (and the
 *  shape facts, which read a batch joined or left from it). */
export const LIQUITY_RATE_WHAT: Record<string, string> = {
  rate: "Changed the rate",
  delegate: "Joined a batch",
  undelegate: "Left the batch",
  "batch-rate": "Changed the batch’s rate",
};

/** What a batch manager's footpath says it does. */
const BATCH_WORDS = "A batch manager sets the rate of these Troves until their owner leaves the batch.";
const BATCH_BLURB = (sym: string) =>
  `Sets the interest rate of the ${sym} Troves in its batch, for a management fee, until their owner leaves the batch.`;

/** A branch's batch manager footpath. */
const batchFootpath = (key: string, name: string, words = BATCH_WORDS): RailFootpathModel => ({
  id: `delegate:${key}`,
  market: key,
  station: `${LIQUITY_STATION.borrow.id}:${key}`,
  name,
  words,
});

/** The branches where a batch manager holds the rate of a Trove of the
 *  address now, from the answer's `footpaths` (ui-jobs 956), each named by
 *  its manager ("Batch manager 0x0000…73ba"), or by their number where
 *  several hold Troves on one branch. Rails sees no individual interest
 *  delegate, so none draws one. */
export function liquityBatchFootpaths(fps: readonly LiquityBatchFootpath[], gap: boolean): RailFootpathModel[] {
  if (gap) return [];
  return LIQUITY_V2_RAIL_CONFIG.branches.flatMap((b): RailFootpathModel[] => {
    const managers = [...new Set(fps.filter((f) => f.branch === b.key).map((f) => f.delegate))];
    if (managers.length === 0) return [];
    return managers.length === 1
      ? [batchFootpath(b.key, `Batch manager ${liquityShort(managers[0])}`)]
      : [
          batchFootpath(
            b.key,
            `${managers.length} batch managers`,
            "Batch managers set the rate of these Troves until their owner leaves the batch.",
          ),
        ];
  });
}

/** The branches where a Trove of the address is in a batch manager's hands
 *  now (decision 0075, ui-jobs 964), read from its Trove operations oldest
 *  first, for an answer without `footpaths`: joining a batch
 *  (`setInterestBatchManager`, `openTroveAndJoinBatch`) hands the rate
 *  over; leaving it (`removeFromBatch`), closing the Trove, its liquidation
 *  (the `liquidated` signal) or sending it to another address takes it
 *  back. Where one hit both joins and leaves (`switchBatchManager` carries
 *  both), the join wins: this answer lists a hit's operations in no set
 *  order, and an answer with `footpaths` settles join-then-leave on the
 *  server. The
 *  answer names no manager, so the footpath's station says what one does.
 *  An individual interest delegate emits no Trove operation, so it draws
 *  no footpath. */
export function liquityRateFootpaths(rows: readonly LiquityRailRow[], gap: boolean): RailFootpathModel[] {
  if (gap) return [];
  const held = new Map<string, boolean>();
  const order = [...rows].sort((a, b) => {
    const d = BigInt(a.block ?? "0") - BigInt(b.block ?? "0");
    return d !== ZERO ? (d < ZERO ? -1 : 1) : a.index - b.index;
  });
  for (const r of order) {
    for (const h of r.routes) {
      if (!h.branch || !h.troveId) continue;
      const key = `${h.branch}:${h.troveId}`;
      if (h.kind === "other-addresses" && h.nft?.dir === "sent") {
        held.delete(key);
        continue;
      }
      if (h.operations.includes("closeTrove")) {
        held.set(key, false);
        continue;
      }
      if (h.operations.some((o) => LIQUITY_JOIN_OPS.has(o))) held.set(key, true);
      else if (h.operations.includes("removeFromBatch")) held.set(key, false);
    }
    // A liquidation reaches the row as a signal on the Trove.
    for (const s of r.signals)
      if (s.signal === "liquidated" && s.branch && s.troveId) held.set(`${s.branch}:${s.troveId}`, false);
  }
  return LIQUITY_V2_RAIL_CONFIG.branches.flatMap((b): RailFootpathModel[] =>
    [...held].some(([k, on]) => on && k.startsWith(`${b.key}:`)) ? [batchFootpath(b.key, "Batch manager")] : [],
  );
}

/** The address's rail map, from its answer; with `tx`, that one
 *  transaction's. */
export function buildLiquityRailModel(
  a: LiquityRailAnswer,
  ctx: LiquityRailContext,
  opts: { tx?: string | null } = {},
): RailModel {
  const gap = gapOf(a);
  const all = gap ? [] : allRows(a);
  const partial =
    !gap && a.totalRows != null && all.length < a.totalRows ? { read: all.length, total: a.totalRows } : null;
  const { picked, notice } = railPickTx(all, (r) => r.hash, opts.tx, partial, gap != null);
  const one = picked != null;
  const rows = picked ? [picked] : all;
  const multiplyServed = !a.notCounted.includes("via-multiply") && gap == null;
  // A standing say is read from the address's whole history: the answer's
  // `footpaths` (ui-jobs 956), else the rows where they are all of it. None
  // on one transaction's map.
  const footpaths = one
    ? []
    : a.footpaths
      ? liquityBatchFootpaths(a.footpaths, gap != null)
      : partial || a.totalRows == null
        ? []
        : liquityRateFootpaths(all, gap != null);

  const perRoute = new Map<string, RailRouteHits & { places: RailLink[] }>();
  const signals = new Set<string>();
  for (const r of rows) {
    for (const h of r.routes) {
      const e = perRoute.get(h.id) ?? {
        txs: [],
        zapTxs: new Set<string>(),
        legs: [],
        places: [],
        ways: new Map<string, Set<RailWay>>(),
        acts: new Map<string, RailAct>(),
      };
      if (!e.txs.includes(r.hash)) e.txs.push(r.hash);
      // Its action (ui-jobs 961), whose way is the transaction's on the
      // route. A transaction that reached the route more than once (two
      // Troves, a Trove sent and received) counts once, under the action
      // its hits' precedence gives (`liquityActFirst`), whatever their order.
      const act = liquityActFirst(e.acts!.get(r.hash), liquityRailAct(h));
      e.acts!.set(r.hash, act);
      e.ways!.set(r.hash, new Set(act.way ? [act.way] : []));
      if (h.viaMultiply && multiplyServed) e.zapTxs.add(r.hash);
      for (const l of h.legs) {
        const leg: RailLeg = {
          way: l.dir === "in" ? "to" : "from",
          token: { symbol: l.symbol, decimals: l.decimals },
          raw: big(l.raw),
          field: `legs · ${l.kind}`,
        };
        e.legs.push({ leg, tx: r.hash });
        if (h.kind === "earn" && l.kind === "coll_gain" && h.branch) signals.add(`sp-gain:${h.branch}`);
      }
      const sym = symbolOf(h.branch);
      if (h.troveId && sym) {
        const href = ctx.troveHref(sym, h.troveId);
        if (!e.places.some((p) => p.href === href))
          e.places.push({ label: `${sym} Trove ${h.troveId.slice(0, 6)}…`, href });
      }
      if (h.kind === "earn" && sym) {
        const href = ctx.depositHref(sym);
        if (!e.places.some((p) => p.href === href)) e.places.push({ label: `${sym} Stability Pool deposit`, href });
      }
      perRoute.set(h.id, e);
    }
    for (const s of r.signals) if (s.branch && SIGNAL_OF[s.signal]) signals.add(`${SIGNAL_OF[s.signal]}:${s.branch}`);
  }

  // A held Trove pays interest over the whole history; one transaction's map
  // does not read it.
  if (!gap && !one) for (const b of a.interest) signals.add(`interest:${b}`);

  const facts: LiquityViewFacts = { gap: gap != null, one, multiplyServed };
  const states = liquityRailStates(
    Object.fromEntries([...perRoute].map(([id, e]) => [id, { n: e.txs.length, zap: e.zapTxs.size }])),
    signals,
    facts,
    gap,
  );
  for (const s of states.signals) signals.add(s);
  const routes: Record<string, RailRoute> = {};
  for (const id of liquityRailRouteIds()) {
    const [kindRaw, branchRaw] = id.split(":");
    const kind = kindRaw as LiquityRouteKind;
    const branch = branchRaw ?? null;
    const e = perRoute.get(id);
    routes[id] = railRouteOf({
      rules: LIQUITY_V2_RAIL,
      id,
      kind,
      market: branch,
      name: LIQUITY_ROUTE_NAME[kind],
      colour: liquityRouteColour(kind, branch),
      hits: e,
      facts,
      partial,
      gap,
      // "via Multiply" on Borrow alone, and only where the answer serves it.
      via: kind === "borrow" && multiplyServed ? "Multiply" : null,
      place: where(kind, branch),
      flows: (h) => railFlowsOf(LIQUITY_ROUTE_NAME[kind], where(kind, branch), h.legs, VIA, a.block, one, amountText),
      places: e?.places ?? [],
      // One place holds every transaction of the route: its timeline,
      // filtered to them.
      timelineHref: e?.places.length === 1 && ctx.timelineHref ? (rid) => ctx.timelineHref!(rid, e.places[0]) : null,
    });
  }
  const other = routes["other-addresses"];
  if (other && other.state === "used")
    other.notes.push("Each is a Trove’s NFT sent to or received from another address.");
  // A Trove of the address redeemed against or liquidated by another
  // address's transaction: a pop-up on the flow that reached it
  // (`laneModels`), and a line in its branch's Borrow pop-up pointing there.
  const troveHits = new Map<string, LiquityTroveHit>();
  if (!gap)
    for (const b of LIQUITY_V2_RAIL_CONFIG.branches)
      for (const signal of Object.keys(TROVE_HIT)) {
        const hit = liquityTroveHit(rows, b.key, signal, a.block, ctx, one, partial && !one ? partial.read : null);
        if (!hit) continue;
        troveHits.set(`${signal}:${b.key}`, hit);
        const r = routes[`borrow:${b.key}`];
        if (r && r.state === "used")
          r.notes.push(readScope(partial && !one ? partial.read : null)(TROVE_HIT[signal].pointer(hit.n, hit.troves)));
      }

  return {
    // A row with no route (a Trove of the address redeemed against by
    // another address's transaction) is not one of its transactions.
    total: all.filter((r) => r.routes.length > 0).length,
    partial,
    gap,
    routes,
    lanes: laneModels(routes, signals, states.whole, gap, partial, one, troveHits),
    stations: stationModels(footpaths),
    signals: [...signals].sort(),
    holder: [],
    tx: picked
      ? {
          hash: picked.hash,
          time: picked.time,
          zap: picked.routes.some((h) => h.viaMultiply && multiplyServed),
          eventHref: null,
        }
      : null,
    txNotice: notice,
    stationMarks: liquityRateMarks(rows, ctx, a, gap != null, one, partial != null),
    footpaths,
    times: Object.fromEntries(all.map((r) => [r.hash, r.time])),
    ...(one ? wholeOf(a, ctx) : {}),
  };
}

/** The signals of another address's transaction on a Trove of the address:
 *  the head of its pop-up, the line in it, the line in Borrow's pop-up that
 *  points to it, and the map's id of its timeline filter's box. */
const TROVE_HIT: Record<
  string,
  { head: string; box: string; note: (n: number) => string; pointer: (n: number, troves: number) => string }
> = {
  redeemed_against: {
    head: "Redeemed against",
    box: "redeemed",
    note: (n) =>
      n === 1
        ? `Another address’s redemption of ${LIQUITY_V2_RAIL_CONFIG.stable} took this collateral from the Trove and cleared this debt.`
        : `Other addresses’ redemptions of ${LIQUITY_V2_RAIL_CONFIG.stable} took this collateral from the Troves and cleared this debt.`,
    pointer: (n, troves) =>
      `${n === 1 ? "A redemption by another address" : "Redemptions by other addresses"} reached ${troves === 1 ? "this Trove" : "these Troves"}.`,
  },
  liquidated: {
    head: "Liquidated",
    box: "liquidated",
    note: (n) =>
      n === 1
        ? "Another address’s liquidation took this collateral from the Trove and cleared this debt."
        : "Other addresses’ liquidations took this collateral from the Troves and cleared this debt.",
    pointer: (n, troves) =>
      `${n === 1 ? "A liquidation by another address" : "Liquidations by other addresses"} closed ${troves === 1 ? "this Trove" : "these Troves"}.`,
  },
};

/** Another address's transactions of one kind on a branch's Troves of the
 *  address: how many, how many Troves, and the pop-up of the flow that
 *  reached them. */
export interface LiquityTroveHit {
  n: number;
  /** Its transactions, lower-cased. */
  txs: string[];
  troves: number;
  popup: RailHitPopup;
}

/** A redemption the address sent, which the server also signals where it
 *  reached a Trove of the address: no other address's act. */
const ownRedemption = (r: LiquityRailRow, signal: string): boolean =>
  signal === "redeemed_against" && r.routes.some((h) => h.kind === "redeem");

/** Words scoped to the rows read where they are the newest of more ("In
 *  the newest 50 transactions read, …"); as they are otherwise. */
const readScope = (read: number | null) => (line: string) =>
  read == null ? line : `In the newest ${railTxWords(read)} read, ${line.charAt(0).toLowerCase()}${line.slice(1)}`;

/** The Troves of the address on `branch` that other addresses'
 *  transactions redeemed against or liquidated (`signal`, the rows'
 *  `redeemed_against` or `liquidated`; a redemption the address sent is
 *  left out): their transactions, the collateral taken and the debt
 *  cleared summed from the signals' changes, the Troves, and their timeline
 *  filtered to those transactions where one Trove holds them all. `read`:
 *  the rows read where they are the newest of more, which its words then
 *  name. Null where there are none. */
export function liquityTroveHit(
  rows: readonly LiquityRailRow[],
  branch: string,
  signal: string,
  block: string | null,
  ctx: LiquityRailContext,
  one: boolean,
  read: number | null = null,
): LiquityTroveHit | null {
  const words = TROVE_HIT[signal];
  const sym = symbolOf(branch);
  if (!words || !sym) return null;
  const txs = new Set<string>();
  const troves = new Set<string>();
  let coll = ZERO;
  let debt = ZERO;
  for (const r of rows)
    for (const s of r.signals) {
      if (s.signal !== signal || s.branch !== branch || ownRedemption(r, signal)) continue;
      txs.add(r.hash);
      if (s.troveId) troves.add(s.troveId);
      coll -= big(s.collChangeRaw);
      debt -= big(s.debtChangeRaw);
    }
  const n = txs.size;
  if (n === 0) return null;
  const amount = (raw: bigint, asset: string, field: "coll_change_raw" | "debt_change_raw", what: string) => {
    const kind = field === "coll_change_raw" ? "collateral" : "debt";
    return {
      asset,
      raw: raw.toString(),
      decimals: 18,
      text: amountText(raw, { symbol: asset, decimals: 18 }, [kind]),
      receipt: {
        summary: `${words.head}, ${what} — the ${asset} ${kind === "collateral" ? "taken from" : "of debt cleared on"} the address’s ${sym} Trove by ${n === 1 ? "another address’s transaction" : `other addresses’ transactions, summed over ${printCount(n)}`}${read != null ? `, in the newest ${railTxWords(read)} read` : ""}.`,
        kind: "chain-derived",
        pclass: "indexed",
        via: `${VIA} · signals · ${field}`,
        formula: `−Σ signals.${field} over these transactions`,
        rows: n,
        ...(block ? { source: { block } } : {}),
      } satisfies MapReceipt,
    };
  };
  const flows: RailFlow[] = [];
  if (coll > ZERO)
    flows.push({
      words: "collateral taken",
      label: "collateral taken",
      amounts: [amount(coll, sym, "coll_change_raw", "collateral taken")],
    });
  if (debt > ZERO)
    flows.push({
      words: "debt cleared",
      label: "debt cleared",
      amounts: [amount(debt, LIQUITY_V2_RAIL_CONFIG.stable, "debt_change_raw", "debt cleared")],
    });
  const places = [...troves].map((id) => ({ label: `${sym} Trove ${id.slice(0, 6)}…`, href: ctx.troveHref(sym, id) }));
  return {
    n,
    txs: [...txs],
    troves: troves.size,
    popup: {
      head: words.head,
      // Its head is the pop-up's title; the section states the figures.
      section: { kind: "dot", n, head: "", flows, note: readScope(read)(words.note(n)), tone: HIT_LANES[signal].tone },
      places,
      timelineHref:
        places.length === 1 && ctx.timelineHref && !one ? ctx.timelineHref(`${words.box}:${branch}`, places[0]) : null,
    },
  };
}

/** The address's whole map under one transaction's sheet. On the address's
 *  answer (`total_rows` set): from its rows, unless they are the newest of
 *  more and the answer has 954's shape (`complete`), when its summary counts
 *  every transaction, as the event page's does. On one transaction's
 *  answer: from its summary; left out without one. */
function wholeOf(a: LiquityRailAnswer, ctx: LiquityRailContext): { whole?: RailWholeModel } {
  if (a.totalRows != null) {
    const partial = a.rows != null && a.totalRows > a.rows.length;
    if (!(partial && a.summary?.complete)) return { whole: railWholeOf(buildLiquityRailModel(a, ctx)) };
  }
  if (!a.summary) return {};
  const facts: LiquityViewFacts = { gap: false, one: false, multiplyServed: !a.notCounted.includes("via-multiply") };
  // zap 0 follows from not_counted "via-multiply": while the answer lists
  // it, no transaction counts as through Multiply, so every count is direct.
  const counts = Object.fromEntries(Object.entries(a.summary.routes).map(([id, n]) => [id, { n, zap: 0 }]));
  return { whole: liquityRailStates(counts, new Set(a.summary.signals), facts, null).whole };
}

/** Every flow the map draws: its key, its rule's id and its branch. */
function liquityLaneSpecs(): { key: string; id: string; group: string | null }[] {
  const keys = LIQUITY_V2_RAIL_CONFIG.branches.map((b) => b.key);
  const perBranch = [
    "gas-deposit",
    "gas-comp",
    "from-redemptions",
    "interest",
    "interest-gov",
    "interest-pool",
    "liquidations",
    "surplus",
  ];
  return [
    { key: "lowest-rate", id: "lowest-rate", group: null },
    ...keys.map((k) => ({ key: `lowest-rate:${k}`, id: `lowest-rate:${k}`, group: null })),
    { key: "gov-interest", id: "gov-interest", group: null },
    { key: "votes", id: "votes", group: null },
    ...keys.flatMap((k) => perBranch.map((id) => ({ key: `${id}:${k}`, id, group: k }))),
  ];
}

/** The one rule from counts to states (ui-jobs 954): each route's state
 *  from its transactions, and each flow's touch from the signals plus the
 *  routes used. The overview and the whole map under a sheet both come
 *  through here. */
export function liquityRailStates(
  counts: Record<string, { n: number; zap: number }>,
  signals: ReadonlySet<string>,
  facts: LiquityViewFacts,
  gap: RailGap | null,
): { whole: RailWholeModel; signals: Set<string> } {
  const all = new Set(signals);
  const routes: RailWholeModel["routes"] = {};
  for (const id of liquityRailRouteIds()) {
    const c = counts[id] ?? { n: 0, zap: 0 };
    const state = railDecide(LIQUITY_V2_RAIL, id.split(":")[0], c.n, facts).state;
    routes[id] = { state, zap: c.zap, direct: c.n - c.zap };
    if (state === "used") all.add(id);
  }
  const lanes: RailWholeModel["lanes"] = {};
  for (const l of liquityLaneSpecs())
    lanes[l.key] = { touched: gap ? null : railLaneTouchedBy(LIQUITY_V2_RAIL, l.id, all, l.group) };
  return { whole: { routes, lanes, gap, tx: null }, signals: all };
}

/** The query parameters of a timeline filtered to a map route's
 *  transactions (ui-jobs 947), as Polaris's account timeline takes
 *  `?box=route:<id>` (lib/polaris/peth-hub.ts): the route, and the address
 *  whose map it is, which a Trove's holder may no longer be. */
export const RAIL_BOX_PARAM = "box";
export const RAIL_BY_PARAM = "by";

/** The route id a `?box=` value names ("route:borrow:weth"), or null. */
export function liquityBoxFromParam(raw: string | null | undefined): string | null {
  if (!raw?.startsWith("route:")) return null;
  const id = raw.slice(6);
  // A route, a branch's rate mark (ui-jobs 964), or another address's
  // redemptions or liquidations of a branch's Troves (ui-jobs 986).
  const marks = ["rate", ...Object.values(TROVE_HIT).map((h) => h.box)];
  const mark = LIQUITY_V2_RAIL_CONFIG.branches.some((b) => marks.some((k) => id === `${k}:${b.key}`));
  return liquityRailRouteIds().includes(id) || mark ? id : null;
}

/** The timeline filter's words for a box that is not a route's: another
 *  address's redemptions or liquidations of the Trove ("redeemed:wsteth"). */
export function liquityBoxOnWords(routeId: string | null | undefined): string | undefined {
  const box = routeId?.split(":")[0];
  if (box === TROVE_HIT.redeemed_against.box) return "where another address redeemed against this Trove";
  if (box === TROVE_HIT.liquidated.box) return "where another address liquidated this Trove";
  return undefined;
}

/** A route id's display name ("borrow:weth" → "Borrow"), or null. */
export function liquityRouteName(routeId: string | null | undefined): string | null {
  const kind = routeId?.split(":")[0];
  return kind && kind in LIQUITY_ROUTE_NAME ? LIQUITY_ROUTE_NAME[kind as keyof typeof LIQUITY_ROUTE_NAME] : null;
}

/** A place's timeline filtered to a route's transactions. */
export const liquityRouteTimelineHref = (placeHref: string, routeId: string, address: string): string =>
  `${placeHref}?${RAIL_BOX_PARAM}=${encodeURIComponent(`route:${routeId}`)}&${RAIL_BY_PARAM}=${address.toLowerCase()}`;

const sameTrove = (a: string, b: string): boolean => {
  try {
    return BigInt(a) === BigInt(b);
  } catch {
    return a.toLowerCase() === b.toLowerCase();
  }
};

/** The transactions on one route, lower-cased, once each, in the answer's
 *  order, as the map counts them; with `troveId`, those whose hit names
 *  that Trove. None while the answer is not served. */
export function liquityRouteTxs(a: LiquityRailAnswer | null, routeId: string, troveId?: string | null): string[] {
  if (!a || gapOf(a)) return [];
  // A branch's rate mark: the transactions that set its rate (ui-jobs 964).
  const rate = /^rate:(.+)$/.exec(routeId)?.[1];
  if (rate)
    return allRows(a)
      .filter(
        (r) =>
          rateOpsOn(r, rate).length > 0 &&
          (!troveId || r.routes.some((h) => h.branch === rate && h.troveId != null && sameTrove(h.troveId, troveId))),
      )
      .map((r) => r.hash);
  const ofTrove = (id: string | null) => !troveId || (id != null && sameTrove(id, troveId));
  // A redemption or a liquidation of a Trove of the address by another
  // address's transaction ("redeemed:wsteth"), as its flow's pop-up counts them.
  const [box, branch] = routeId.split(":");
  const signal = Object.keys(TROVE_HIT).find((k) => TROVE_HIT[k].box === box);
  if (signal && branch)
    return allRows(a)
      .filter(
        (r) =>
          !ownRedemption(r, signal) &&
          r.signals.some((s) => s.signal === signal && s.branch === branch && ofTrove(s.troveId)),
      )
      .map((r) => r.hash);
  return allRows(a)
    .filter((r) => r.routes.some((h) => h.id === routeId && ofTrove(h.troveId)))
    .map((r) => r.hash);
}

/** The flows a Trove hit reaches its Troves along, and its count's words
 *  (the listing card's): a redemption the branch's "lowest rate first", on
 *  the overview and the branch map; a liquidation the branch's
 *  liquidations. */
const HIT_LANES: Record<string, { tone: RailLaneHit["tone"]; lanes: string[]; words: (n: number) => string }> = {
  redeemed_against: {
    tone: "caution",
    lanes: ["lowest-rate", "from-redemptions"],
    words: (n) => `Redeemed against ${timesInWords(n)}`,
  },
  liquidated: {
    tone: "critical",
    lanes: ["liquidations"],
    words: (n) => `Liquidated ${timesInWords(n)}`,
  },
};

function laneModels(
  routes: Record<string, RailRoute>,
  signals: Set<string>,
  states: RailWholeModel,
  gap: RailGap | null,
  partial: { read: number } | null,
  one: boolean,
  hits: ReadonlyMap<string, LiquityTroveHit>,
): Record<string, RailLaneModel> {
  const cfg = LIQUITY_V2_RAIL_CONFIG;
  const out: Record<string, Omit<RailLaneModel, "faded">> = {};
  const n = (id: string) => routes[id]?.txs.length ?? 0;
  const who = one ? "This transaction" : "This address";
  const none = (full: string) =>
    partial && !one ? full.replace(/\.$/, ` in the newest ${railTxWords(partial.read)} read.`) : full;
  const tx = railTxWords;
  const redeemed = (b: string) => signals.has(`redeemed:${b}`);
  const redeemWords = (bs: string[]) => {
    const own = bs.filter(redeemed).map(symbolOf);
    const r = n("redeem");
    const parts = [
      r ? (one ? `${who} redeemed ${cfg.stable}.` : `${who} redeemed ${cfg.stable} on ${tx(r)}.`) : null,
      own.length
        ? `${one ? "In it, a" : "A"} Trove of this address was redeemed against on the ${railListWords(own)} branch${own.length > 1 ? "es" : ""}.`
        : null,
    ].filter((x): x is string => x != null);
    return parts.length ? parts.join(" ") : none(`${who} made no redemption and had no Trove redeemed against.`);
  };
  const add = (key: string, id: string, note: string, part: string, amounts: RailFlow[] = []) => {
    out[key] = { id, touched: states.lanes[key]?.touched ?? null, note, part, amounts };
  };
  const keys = cfg.branches.map((b) => b.key);
  add(
    "lowest-rate",
    "lowest-rate",
    `Redemptions exchange ${cfg.stable} for collateral at $1, taking it from each branch’s Troves with the lowest interest rate first.`,
    redeemWords(keys),
  );
  for (const k of keys)
    add(
      `lowest-rate:${k}`,
      `lowest-rate:${k}`,
      `Redemptions take ${symbolOf(k)} from the ${symbolOf(k)} Troves with the lowest interest rate first.`,
      redeemWords([k]),
    );
  const borrowWords = (bs: string[]) => {
    const parts = bs
      .filter((b) => n(`borrow:${b}`) > 0)
      .map((b) => (one ? `${symbolOf(b)} Trove` : `${symbolOf(b)} Troves on ${tx(n(`borrow:${b}`))}`));
    return parts.length
      ? `${one ? "This transaction’s" : "This address’s"} ${railListWords(parts)} touched it.`
      : none(`${who} made no Trove change here.`);
  };
  // The interest flows: a Trove change, or else a Trove held (`interest:<b>`),
  // which pays interest with no change.
  const interestWords = (bs: string[]) => {
    if (bs.some((b) => n(`borrow:${b}`) > 0)) return borrowWords(bs);
    const held = bs.filter((b) => signals.has(`interest:${b}`)).map(symbolOf);
    return held.length ? `${who} held a ${railListWords(held)} Trove, which pays interest here.` : borrowWords(bs);
  };
  add(
    "gov-interest",
    "gov-interest",
    `Every branch sends ${cfg.interest.gov}% of its Troves’ interest to the ${cfg.initiatives}.`,
    interestWords(keys),
  );
  add(
    "votes",
    "votes",
    `${cfg.staking} votes direct where the ${cfg.initiatives}’ ${cfg.interest.gov}% of interest goes.`,
    "",
  );
  for (const b of cfg.branches) {
    const k = b.key;
    const sym = b.symbol;
    const g = (id: string, note: string, part: string, amounts: RailFlow[] = []) =>
      add(`${id}:${k}`, id, note, part, amounts);
    const liq = signals.has(`liquidated:${k}`);
    const gain = signals.has(`sp-gain:${k}`);
    g(
      "gas-deposit",
      "Opening a Trove leaves a liquidation reserve in the Gas pool; closing it pays the reserve back.",
      borrowWords([k]),
    );
    g(
      "gas-comp",
      "When a Trove is liquidated, its liquidation reserve and a share of its collateral go to the liquidator.",
      liq ? `${who} had a ${sym} Trove liquidated.` : none(`${who} had no ${sym} Trove liquidated.`),
    );
    g(
      "from-redemptions",
      `Redemptions take ${sym} from the Troves with the lowest interest rate first.`,
      redeemWords([k]),
    );
    g("interest", `Every ${sym} Trove pays its interest to the interest router.`, interestWords([k]));
    g(
      "interest-gov",
      `The interest router sends ${cfg.interest.gov}% of the interest to the ${cfg.initiatives}.`,
      interestWords([k]),
    );
    g(
      "interest-pool",
      `The interest router sends ${cfg.interest.pool}% of the interest to the Stability Pool’s depositors.`,
      n(`earn:${k}`) > 0
        ? one
          ? `${who} touched a ${sym} Stability Pool deposit.`
          : `${who} touched a ${sym} Stability Pool deposit on ${tx(n(`earn:${k}`))}.`
        : interestWords([k]),
    );
    g(
      "liquidations",
      `A liquidated ${sym} Trove’s debt is paid from the Stability Pool, which takes its collateral.`,
      liq || gain
        ? `${who} had a ${sym} Trove liquidated or a Stability Pool gain.`
        : none(`${who} had no ${sym} Trove liquidated and no Stability Pool gain.`),
    );
    g(
      "surplus",
      "A liquidation leaves the collateral over the debt and its penalty in the collateral surplus, for the Trove’s owner to claim.",
      liq ? `${who} had a ${sym} Trove liquidated.` : "",
    );
  }
  // A flow Rails can't see says so in place of "nothing touched it"; an
  // answer not served says so on every flow. On one transaction's map, every
  // flow it did not touch is faded.
  for (const l of Object.values(out)) {
    const blind = l.touched === null ? railLaneBlindBy(LIQUITY_V2_RAIL, l.id) : null;
    const line = blind ? (LIQUITY_V2_RAIL.notCounted[blind]?.lane ?? RAIL_NOT_COUNTED_LINE) : null;
    if (line) l.part = one ? line.replace("this address", "this transaction") : line;
  }
  if (gap) for (const l of Object.values(out)) Object.assign(l, { part: railGapLine(gap), amounts: [] });
  // Each flow that reached a hit Trove: its count, its pop-up, and on the
  // Redemptions trunk the branches it reached and whether the address's
  // redemptions light it too.
  const trunk = { txs: new Set<string>(), groups: [] as string[] };
  const scope = partial && !one ? ` in the newest ${tx(partial.read)} read` : "";
  for (const [k, hit] of hits) {
    const [signal, branch] = k.split(":");
    const h = HIT_LANES[signal];
    if (!h) continue;
    for (const id of h.lanes) {
      const l = out[`${id}:${branch}`];
      if (l) l.hit = { tone: h.tone, n: hit.n, words: h.words(hit.n) + scope, popup: hit.popup };
    }
    if (signal === "redeemed_against") {
      // One redemption can reach Troves on several branches: it counts once.
      for (const t of hit.txs) trunk.txs.add(t);
      trunk.groups.push(branch);
    }
  }
  if (trunk.txs.size > 0 && out["lowest-rate"])
    out["lowest-rate"].hit = {
      tone: "caution",
      n: trunk.txs.size,
      words: HIT_LANES.redeemed_against.words(trunk.txs.size) + scope,
      groups: trunk.groups,
      own: n("redeem") > 0,
    };
  return Object.fromEntries(
    Object.entries(out).map(([k, l]) => [k, { ...l, faded: one ? l.touched === false : false }]),
  );
}

const GAS_POOL_BLURB = "Holds each open Trove’s liquidation reserve, paid back on close or to a liquidator.";

function stationModels(footpaths: readonly RailFootpathModel[]): Record<string, RailStationModel> {
  const cfg = LIQUITY_V2_RAIL_CONFIG;
  const s: Record<string, RailStationModel> = {};
  const add = (key: string, id: string, name: string, blurb: string) => {
    s[key] = { id, name, blurb };
  };
  add(
    "redemptions",
    "redemptions",
    "Redemptions",
    `Anyone can exchange ${cfg.stable} for collateral at $1, taken from the Troves with the lowest interest rate first.`,
  );
  add(
    "staking",
    "staking",
    cfg.staking,
    `LQTY staked here votes on where the ${cfg.initiatives}’ ${cfg.interest.gov}% of interest goes.`,
  );
  add(
    "initiatives",
    "initiatives",
    cfg.initiatives,
    `The initiatives LQTY stakers vote for. They take ${cfg.interest.gov}% of every branch’s interest.`,
  );
  add(
    "other-addresses",
    "other-addresses",
    "Other addresses",
    "Trove NFTs sent to and received from addresses outside Liquity V2.",
  );
  add("pools", "pools", "Liquidity pools", `Pools that hold ${cfg.stable}.`);
  add("dex-swaps", "dex-swaps", "DEX swaps", "Swaps on those pools.");
  // The one map's Gas pool, drawn once for every branch.
  add("gas-pool", "gas-pool", "Gas pool", GAS_POOL_BLURB);
  for (const b of cfg.branches) {
    const k = b.key;
    add(`gas-pool:${k}`, "gas-pool", "Gas pool", GAS_POOL_BLURB);
    add(
      `delegate:${k}`,
      "delegate",
      footpaths.find((f) => f.market === k)?.name ?? "Batch manager",
      BATCH_BLURB(b.symbol),
    );
    add(
      `troves:${k}`,
      "troves",
      `${b.symbol} Troves`,
      `Every ${b.symbol} Trove: ${b.symbol} collateral against ${cfg.stable} debt, at a rate its owner or delegate sets.`,
    );
    add(
      `interest-router:${k}`,
      "interest-router",
      "Interest router",
      `Splits the Troves’ interest: ${cfg.interest.pool}% to the Stability Pool, ${cfg.interest.gov}% to the ${cfg.initiatives}.`,
    );
    add(
      `stability-pool:${k}`,
      "stability-pool",
      `${b.symbol} Stability Pool`,
      `Takes ${cfg.stable} deposits. It earns ${cfg.interest.pool}% of the interest and the collateral of liquidated Troves.`,
    );
    add(
      `coll-surplus:${k}`,
      "coll-surplus",
      `${b.symbol} Collateral surplus`,
      "Holds what a liquidation leaves over, for the Trove’s owner to claim.",
    );
  }
  return s;
}
