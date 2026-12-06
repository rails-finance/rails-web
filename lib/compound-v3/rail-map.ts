// How one address used Compound V3 on Ethereum, as a rail map (ui-jobs 963):
// which routes of its markets (lib/compound-v3/rail-map-layout.ts) its
// transactions travelled, which of a market's flows its activity touched, and
// what each route's pop-up says. Built on the Next server from the rail
// answer (GET /api/compound/rail/<address>, rails-server
// routes/compoundV3Rail.ts and services/compound-v3-rail.ts: the Aave rails'
// wire shape, rows of routes with legs, signals, route and signal totals,
// footpaths, positions, not_counted with its reasons and served_thru_block), read
// through ONE adapter, `compoundRailAnswer`, so the answer's field names live
// in one place. The one route-state rule, its words and the route records are
// the shared rail map's (lib/shared/rail-map); the family is
// lib/compound-v3/rail-map-family.ts. Decision 0075 is the grammar.
//
// ROUTES. The answer's route ids are `supply:<market>:base` (base supplied
// and withdrawn), `borrow:<market>:base` (base borrowed and repaid; one
// supply or withdrawal that crosses zero is split by the server into its
// repay and its deposit, or its withdrawal and its borrow, a leg on each),
// `collateral:<market>:<asset>` and `transferred:<market>` (a base or
// collateral balance moved to or from another account in the market, each
// leg naming its reserve and the other account, `counterparty`). An absorb's
// legs sit with no way on the debt it cleared, on any credit past the debt
// (the supply) and on each collateral seized. A withdrawal or borrow whose
// legs carry `value_to` (an address; `value_to_name` "bulker" for Compound's
// Bulker) counts on the owner's route and on Withdrawn to another address,
// whose arrow names where it went. A transaction counts
// once on each route its row lists. `?tx=<hash>` draws one row of the rows
// read, the address's whole map under its sheet.
//
// SIGNALS. `liquidated:<market>:base` is the address's debt absorbed;
// `liquidated:<market>:<asset>` a collateral seized in that absorb.
//
// THIRD PARTIES (decision 0075). An account acting for the position (a
// supply another account funded, `footpaths` with action "supply" or
// "supply_collateral"; a withdrawal another account signed, where the server
// rules it acting) is drawn on a line from the station it acted on to a
// station for the account, "Supplied by <account>". A supply through
// Compound's Bulker names the signer, "through the Bulker" (footpath
// `manager` "bulker"). No marks.
//
// Pure, and imports nothing through `@/`, so scripts/test loads it directly.

import type { MapReceipt } from "../shared/protocol-map/types";
import type {
  RailFlow,
  RailFootpathModel,
  RailGap,
  RailLaneModel,
  RailLink,
  RailModel,
  RailRoute,
  RailSection,
  RailStationModel,
  RailViewFacts,
  RailWay,
  RailWholeModel,
} from "../shared/rail-map/types";
import { railDecide, railGapLine, railLaneTouchedBy, railListWords, railTxWords } from "../shared/rail-map/decision";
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
import { compoundLaneRules, compoundRailFamily, compoundRouteColour } from "./rail-map-family";
import {
  COMPOUND_OUTSIDE,
  compoundGroupRoutes,
  compoundMarketName,
  compoundRouteName,
  type CompoundRailCollateral,
  type CompoundRailMarketGroup,
} from "./rail-map-layout";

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
const isAddr = (x: string): boolean => /^0x[0-9a-f]{40}$/.test(x);

/** Compound V3's three Ethereum markets, in the catalog's order
 *  (lib/compound/asset-catalog.ts `COMPOUND_MARKETS`): key, base symbol,
 *  base token, base decimals, the Comet's label. */
export const COMPOUND_V3_RAIL_MARKETS: readonly {
  key: string;
  baseSymbol: string;
  baseToken: string;
  baseDecimals: number;
  label: string;
}[] = [
  {
    key: "usdc",
    baseSymbol: "USDC",
    baseToken: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    baseDecimals: 6,
    label: "cUSDCv3",
  },
  {
    key: "weth",
    baseSymbol: "WETH",
    baseToken: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    baseDecimals: 18,
    label: "cWETHv3",
  },
  {
    key: "usdt",
    baseSymbol: "USDT",
    baseToken: "0xdac17f958d2ee523a2206206994597c13d831ec7",
    baseDecimals: 6,
    label: "cUSDTv3",
  },
];

/** Compound's Bulkers on Ethereum: the current one (lib/compound/bulkers.ts)
 *  and v1, which the rail answer names too. */
export const COMPOUND_V3_BULKERS = [
  "0xa397a8c2086c554b531c02e29f3291c9704b00c7",
  "0x74a81f84268744a40febc48f8b812a1f188d80c3",
];

const marketOf = (key: string) => COMPOUND_V3_RAIL_MARKETS.find((m) => m.key === key);

/** An asset of a market as the answer names it: "base", or a collateral's
 *  token address, lower-cased; null where it is neither. */
const assetOf = (raw: string | null): string | null => {
  const a = lc(raw);
  return a === "base" ? "base" : isAddr(a) ? a : null;
};

// ── The adapter: every read of the rail answer ──────────────────────────────

export type CompoundRailKind = "supply" | "borrow" | "collateral" | "transfer";

/** One leg of a route: an amount moved into the market from the address
 *  (`in`), out of it to the address (`out`), or by an absorb (`none`). */
export interface CompoundRailLeg {
  action: string;
  asset: string;
  raw: string;
  dir: "in" | "out" | "none";
}

export interface CompoundRailHit {
  kind: CompoundRailKind;
  market: string;
  /** "base" or a collateral's token address. */
  asset: string;
  way: "to" | "from" | "none";
  legs: CompoundRailLeg[];
  /** Where the value went, where the answer says it went elsewhere: an
   *  address, or "bulker". */
  valueTo: string | null;
  /** The other account of a transfer, where the answer names it. */
  counterparty: string | null;
}

export interface CompoundRailRow {
  hash: string;
  block: string | null;
  time: number | null;
  routes: CompoundRailHit[];
  /** An absorb on a market's asset: "base" its debt, else a collateral. */
  signals: { market: string; asset: string }[];
  /** Another account's supply for this address. */
  footpath: { delegate: string } | null;
}

/** Another account's supply to the address's position. */
export interface CompoundRailFootpath {
  market: string;
  asset: string;
  delegate: string;
  action: string;
  /** "bulker": the supply went through Compound's Bulker, `delegate` its
   *  signer; else null. */
  manager: string | null;
  /** Where a withdrawal another account signed sent the value. */
  valueTo: string | null;
  events: number;
  raw: string;
  txs: string[];
}

/** A holding after the address's last event in its market: the base
 *  balance (signed: below zero a debt) or a collateral's amount, with that
 *  event's block (`as_of_block`), null where the answer leaves it out. */
export interface CompoundRailPosition {
  market: string;
  asset: string;
  raw: string;
  asOfBlock: string | null;
}

/** The rail answer as the map reads it; `unserved`: the route answered 404
 *  (not deployed); `reading`: a status the map does not know. */
export interface CompoundRailAnswer {
  status: "ok" | "too_heavy" | "reading" | "unserved";
  notCounted: string[];
  notCountedReason: Record<string, string>;
  totalRows: number | null;
  rows: CompoundRailRow[] | null;
  /** The newest block the answer's events are served through. */
  block: string | null;
  eventsNote?: string;
  /** The markets the answer names, by key. */
  markets: string[];
  footpaths: CompoundRailFootpath[];
  positions: CompoundRailPosition[];
  /** Tokens the answer names with their symbols and decimals, by address. */
  tokens: Record<string, { symbol: string; decimals?: number }>;
}

/** A route id of the answer ("supply:usdc:base"), or null where the map
 *  does not draw it. */
export function compoundRouteRef(raw: string): { kind: CompoundRailKind; market: string; asset: string } | null {
  const [kind, market, asset] = raw.split(":");
  // A transfer's route names its market; each leg names its reserve.
  if (kind === "transferred") return marketOf(market) && asset == null ? { kind: "transfer", market, asset: "" } : null;
  if (kind !== "supply" && kind !== "borrow" && kind !== "collateral") return null;
  const a = assetOf(asset ?? null);
  if (!marketOf(market) || !a) return null;
  if ((kind === "supply" || kind === "borrow") && a !== "base") return null;
  if (kind === "collateral" && a === "base") return null;
  return { kind, market, asset: a };
}

/** A signal id of the answer ("liquidated:usdc:base"), or null. */
function signalRef(raw: string): { market: string; asset: string } | null {
  const [name, market, asset] = raw.split(":");
  const a = assetOf(asset ?? null);
  return name === "liquidated" && marketOf(market) && a ? { market, asset: a } : null;
}

/** The adapter: the rail answer's JSON as the map reads it. */
export function compoundRailAnswer(json: unknown): CompoundRailAnswer {
  const d = obj(json);
  const status: CompoundRailAnswer["status"] = d.status === "ok" || d.status === "too_heavy" ? d.status : "reading";
  const rows =
    d.rows == null || status !== "ok"
      ? null
      : arr(d.rows).flatMap((raw): CompoundRailRow[] => {
          const r = obj(raw);
          const hash = lc(str(r.tx_hash));
          if (!/^0x[0-9a-f]{64}$/.test(hash)) return [];
          const fp = r.footpath ? obj(r.footpath) : null;
          return [
            {
              hash,
              block: str(r.block_number),
              time: railTimeOf(Date.parse(str(r.block_timestamp) ?? "") / 1000),
              routes: arr(r.routes).flatMap((x): CompoundRailHit[] => {
                const h = obj(x);
                const ref = compoundRouteRef(str(h.id) ?? "");
                if (!ref) return [];
                const legs = arr(h.legs).map((l): CompoundRailLeg => {
                  const g = obj(l);
                  return {
                    action: str(g.action) ?? "",
                    asset: assetOf(str(g.reserve) ?? str(g.asset)) ?? ref.asset,
                    raw: str(g.amount_raw) ?? "0",
                    dir: g.dir === "in" || g.dir === "out" ? g.dir : "none",
                  };
                });
                // Where the value went and the other account: on the legs.
                const legOf = (f: string) =>
                  arr(h.legs)
                    .map(obj)
                    .find((g) => str(g[f]) != null);
                const sent = legOf("value_to");
                const to = sent?.value_to_name === "bulker" ? "bulker" : lc(str(sent?.value_to));
                const cp = lc(str(legOf("counterparty")?.counterparty));
                return [
                  {
                    ...ref,
                    // A transfer's asset: its first leg's reserve.
                    asset: ref.asset || legs[0]?.asset || "base",
                    way: h.way === "to" || h.way === "from" ? h.way : "none",
                    legs,
                    valueTo: to === "bulker" || isAddr(to) ? to : null,
                    counterparty: isAddr(cp) ? cp : null,
                  },
                ];
              }),
              signals: arr(r.signals).flatMap((x) => {
                const s = signalRef(str(obj(x).id) ?? "");
                return s && num(obj(x).n) > 0 ? [s] : [];
              }),
              footpath: fp ? { delegate: lc(str(fp.delegate)) } : null,
            },
          ];
        });
  const tokens: CompoundRailAnswer["tokens"] = {};
  // The answer's names: `reserves` by market, each `{asset, symbol,
  // decimals}`, where it serves them.
  for (const list of Object.values(obj(d.reserves)))
    for (const x of arr(list)) {
      const t = obj(x);
      const a = lc(str(t.asset) ?? str(t.reserve) ?? str(t.underlying));
      const symbol = str(t.symbol);
      if (isAddr(a) && symbol)
        tokens[a] = { symbol, ...(typeof t.decimals === "number" ? { decimals: t.decimals } : {}) };
    }
  const eventsNote = str(d.events_note) ?? str(obj(d.served_thru_block).events_note);
  const markets = [...new Set(arr(d.markets).flatMap((m) => (typeof m === "string" && marketOf(m) ? [m] : [])))];
  return {
    status,
    notCounted: arr(d.not_counted).flatMap((x) => (str(x) ? [str(x)!] : [])),
    notCountedReason: Object.fromEntries(
      Object.entries(obj(d.not_counted_reason)).flatMap(([k, v]) => (str(v) ? [[k, str(v)!]] : [])),
    ),
    totalRows: typeof d.total_rows === "number" ? d.total_rows : null,
    rows,
    block: str(obj(d.served_thru_block).events),
    ...(eventsNote ? { eventsNote } : {}),
    markets,
    footpaths: arr(d.footpaths).flatMap((x): CompoundRailFootpath[] => {
      const f = obj(x);
      const market = str(f.market) ?? "";
      const asset = assetOf(str(f.reserve) ?? str(f.asset));
      const delegate = lc(str(f.delegate));
      if (!marketOf(market) || !asset || !isAddr(delegate)) return [];
      return [
        {
          market,
          asset,
          delegate,
          action: str(f.action) ?? "supply",
          manager: str(f.manager) === "bulker" || COMPOUND_V3_BULKERS.includes(lc(str(f.manager))) ? "bulker" : null,
          valueTo: str(f.value_to) ? lc(str(f.value_to)) : null,
          events: num(f.events) || arr(f.tx_hashes).length,
          raw: str(f.amount_raw) ?? "0",
          txs: arr(f.tx_hashes).map((t) => lc(str(t))),
        },
      ];
    }),
    positions: arr(d.positions).flatMap((x): CompoundRailPosition[] => {
      const p = obj(x);
      const market = str(p.market) ?? "";
      const asset = assetOf(str(p.reserve) ?? str(p.asset));
      const raw = str(p.balance_raw) ?? str(p.amount_raw);
      const asOf = str(p.as_of_block) ?? (typeof p.as_of_block === "number" ? String(p.as_of_block) : null);
      return marketOf(market) && asset && raw && /^-?\d+$/.test(raw)
        ? [{ market, asset, raw, asOfBlock: asOf && /^\d+$/.test(asOf) ? asOf : null }]
        : [];
    }),
    tokens,
  };
}

/** The answer while the route is not deployed: nothing served. */
export const COMPOUND_RAIL_UNSERVED: CompoundRailAnswer = {
  status: "unserved",
  notCounted: [],
  notCountedReason: {},
  totalRows: null,
  rows: null,
  block: null,
  markets: [],
  footpaths: [],
  positions: [],
  tokens: {},
};

/** Every collateral asset the answer names, by market, in the order it
 *  first names them. */
export function compoundAnswerCollateral(a: CompoundRailAnswer): { market: string; asset: string }[] {
  const out: { market: string; asset: string }[] = [];
  const add = (market: string, asset: string) => {
    if (asset === "base" || out.some((x) => x.market === market && x.asset === asset)) return;
    out.push({ market, asset });
  };
  for (const r of a.rows ?? []) {
    for (const h of r.routes) {
      add(h.market, h.asset);
      for (const l of h.legs) add(h.market, l.asset);
    }
    for (const s of r.signals) add(s.market, s.asset);
  }
  for (const f of a.footpaths) add(f.market, f.asset);
  for (const p of a.positions) add(p.market, p.asset);
  return out;
}

// ── The map's markets ────────────────────────────────────────────────────────

/** A token as the map reads it. */
export type CompoundRailToken = { symbol: string; decimals?: number };

/** A symbol as a route kind's tail: "weth", "wsteth". */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** An address short: "0x51d6…b4c5". */
export const compoundShort = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** What an account acting for the position did, by the footpath's action:
 *  its section's head verb, its way and the flow's words on the supply or
 *  the collateral. */
const ACTING: Record<string, { verb: string; kind: "to" | "from"; flow: (what: string) => string }> = {
  supply: { verb: "Supplied", kind: "to", flow: (w) => `added to the ${w}` },
  supply_collateral: { verb: "Supplied", kind: "to", flow: (w) => `added to the ${w}` },
  withdraw: { verb: "Withdrawn", kind: "from", flow: (w) => `taken from the ${w}` },
  withdraw_collateral: { verb: "Withdrawn", kind: "from", flow: (w) => `taken from the ${w}` },
};

/** A party station's name from its footpaths: "Supplied by 0x51d6…b4c5"
 *  where one account supplied, "Withdrawn by …" where one withdrew, else
 *  "0x51d6…b4c5, acting for the position" or "2 accounts acting for the
 *  position". */
export function compoundPartyName(fs: readonly Pick<CompoundRailFootpath, "delegate" | "action">[]): string {
  const who = [...new Set(fs.map((f) => compoundShort(f.delegate)))];
  const verbs = [...new Set(fs.map((f) => ACTING[f.action]?.verb))];
  if (who.length === 1) return verbs.length === 1 ? `${verbs[0]} by ${who[0]}` : `${who[0]}, acting for the position`;
  return `${who.length} accounts acting for the position`;
}

/** The map's markets: those the answer names, in the catalog's order, each
 *  with the collateral assets it names (named by `tokens`; an asset nothing
 *  names is its address short), whether it transferred there, and the
 *  accounts that supplied for the position by station. While the answer is
 *  not served, every market of the catalog, with no collateral. */
export function compoundRailGroups(
  a: CompoundRailAnswer,
  tokens: Readonly<Record<string, CompoundRailToken>>,
): CompoundRailMarketGroup[] {
  const served = a.status === "ok";
  const named = new Set<string>(a.markets);
  const collateral = compoundAnswerCollateral(a);
  for (const c of collateral) named.add(c.market);
  for (const r of a.rows ?? []) for (const h of r.routes) named.add(h.market);
  for (const f of a.footpaths) named.add(f.market);
  return COMPOUND_V3_RAIL_MARKETS.filter((m) => !served || named.has(m.key)).map((m) => {
    const cs: CompoundRailCollateral[] = [];
    for (const c of collateral.filter((x) => x.market === m.key)) {
      const symbol = tokens[c.asset]?.symbol ?? compoundShort(c.asset);
      let kind = `collateral-${slug(symbol) || c.asset.slice(2, 8)}`;
      if (cs.some((x) => x.kind === kind)) kind = `${kind}${c.asset.slice(2, 8)}`;
      cs.push({ kind, address: c.asset, symbol });
    }
    const transfers = (a.rows ?? []).some((r) => r.routes.some((h) => h.market === m.key && h.kind === "transfer"));
    const parties: Record<string, string> = {};
    for (const station of ["supply", ...cs.map((c) => c.kind)]) {
      const asset = station === "supply" ? "base" : cs.find((c) => c.kind === station)!.address;
      const fs = a.footpaths.filter((f) => f.market === m.key && f.asset === asset && ACTING[f.action]);
      if (fs.length) parties[station] = compoundPartyName(fs);
    }
    return {
      key: m.key,
      baseSymbol: m.baseSymbol,
      baseToken: m.baseToken,
      label: m.label,
      collateral: cs,
      transfers,
      ...(Object.keys(parties).length ? { parties } : {}),
    };
  });
}

// ── The model ────────────────────────────────────────────────────────────────

/** What the model reads beside the answer: the map's markets, each
 *  collateral token's symbol and decimals (an amount whose decimals are not
 *  known is left out), and the page of the address's position in a market. */
export interface CompoundRailContext {
  groups: readonly CompoundRailMarketGroup[];
  tokens: Readonly<Record<string, CompoundRailToken>>;
  positionHref: (market: string) => string;
}

const VIA = "GET /api/compound/rail/<address>";

/** A market asset's token: the base's from the catalog, a collateral's
 *  from the context; null where its decimals are not known. */
function tokenOf(
  ctx: CompoundRailContext,
  market: string,
  asset: string,
): { symbol: string; address: string; decimals: number } | null {
  if (asset === "base") {
    const m = marketOf(market)!;
    return { symbol: m.baseSymbol, address: m.baseToken, decimals: m.baseDecimals };
  }
  const t = ctx.tokens[asset];
  return t && typeof t.decimals === "number" ? { symbol: t.symbol, address: asset, decimals: t.decimals } : null;
}

const amountText: RailAmountText = (raw, token) => {
  const d = token.decimals ?? 18;
  const base = BigInt(10) ** BigInt(d);
  const neg = raw < ZERO;
  const abs = neg ? -raw : raw;
  return formatCompact(Number(abs / base) + Number(abs % base) / 10 ** d);
};

/** A route's kind on the map for a hit: for a collateral, its station's kind. */
const kindOf = (g: CompoundRailMarketGroup, h: CompoundRailHit): string | null =>
  h.kind === "collateral" ? (g.collateral.find((c) => c.address === h.asset)?.kind ?? null) : h.kind;

/** Where value went, in words: "the Bulker", or the address short. */
const placeWords = (to: string): string =>
  to === "bulker" || COMPOUND_V3_BULKERS.includes(to) ? "the Bulker" : compoundShort(to);

/** A hit's action on its route (ui-jobs 961), from its way and, with no
 *  way, its legs. */
export function compoundRailAct(h: Pick<CompoundRailHit, "kind" | "way">): RailAct {
  const absorb = { one: "absorb", many: "absorbs" };
  switch (h.kind) {
    case "supply":
      if (h.way === "to") return { key: "supplied", head: "Supplied", way: "to", rank: 0 };
      if (h.way === "from") return { key: "withdrawn", head: "Withdrawn", way: "from", rank: 1 };
      // An absorb's credit past the debt it cleared.
      return { key: "credited", head: "Credited in an absorb", way: null, rank: 2, words: absorb };
    case "borrow":
      if (h.way === "from") return { key: "borrowed", head: "Borrowed", way: "from", rank: 0 };
      if (h.way === "to") return { key: "repaid", head: "Repaid", way: "to", rank: 1 };
      return { key: "absorbed", head: "Absorbed by the market", way: null, rank: 2, words: absorb };
    case "collateral":
      if (h.way === "to") return { key: "supplied", head: "Supplied", way: "to", rank: 0 };
      if (h.way === "from") return { key: "withdrawn", head: "Withdrawn", way: "from", rank: 1 };
      return { key: "seized", head: "Seized in an absorb", way: null, rank: 2, words: absorb };
    default:
      if (h.way === "to") return { key: "sent", head: "Sent to another account", way: "to", rank: 0 };
      if (h.way === "from") return { key: "received", head: "Received from another account", way: "from", rank: 1 };
      return { key: "none", head: "Direction not recorded", way: null, rank: 9 };
  }
}

const gapOf = (a: CompoundRailAnswer): RailGap | null =>
  a.status === "too_heavy" || a.status === "unserved" ? a.status : a.status !== "ok" || !a.rows ? "reading" : null;

function allRows(a: CompoundRailAnswer): CompoundRailRow[] {
  const seen = new Set<string>();
  return (a.rows ?? []).filter((r) => (seen.has(r.hash) ? false : (seen.add(r.hash), true)));
}

/** Whether a hit's value went to another address than the owner's. */
const wentElsewhere = (h: CompoundRailHit, owner: string | null): boolean =>
  h.valueTo != null && h.way === "from" && h.valueTo !== owner;

/** Every route id the map draws over these markets. */
export function compoundRailRouteIds(groups: readonly CompoundRailMarketGroup[]): string[] {
  return [
    ...COMPOUND_OUTSIDE.map((o) => o.route),
    ...groups.flatMap((g) => compoundGroupRoutes(g).map((k) => `${k}:${g.key}`)),
  ];
}

type Hits = RailRouteHits & { places: RailLink[]; elsewhere: Set<string>; others: Set<string> };

/** The address's rail map, from its answer; with `tx`, that one
 *  transaction's. `owner`: the address, so a withdrawal sent back to it
 *  stays on the owner's route. */
export function buildCompoundRailModel(
  a: CompoundRailAnswer,
  ctx: CompoundRailContext,
  opts: { tx?: string | null; owner?: string | null } = {},
): RailModel {
  const { groups } = ctx;
  const owner = opts.owner ? lc(opts.owner) : null;
  const family = compoundRailFamily(groups);
  const gap = gapOf(a);
  const all = gap ? [] : allRows(a);
  const partial =
    !gap && a.totalRows != null && all.length < a.totalRows ? { read: all.length, total: a.totalRows } : null;
  const { picked, notice } = railPickTx(all, (r) => r.hash, opts.tx, partial, gap != null);
  const one = picked != null;
  const rows = picked ? [picked] : all;

  const perRoute = new Map<string, Hits>();
  const hitsOf = (id: string): Hits => {
    const e = perRoute.get(id) ?? {
      txs: [],
      zapTxs: new Set<string>(),
      legs: [],
      places: [],
      ways: new Map<string, Set<RailWay>>(),
      acts: new Map<string, RailAct>(),
      elsewhere: new Set<string>(),
      others: new Set<string>(),
    };
    perRoute.set(id, e);
    return e;
  };
  const signals = new Set<string>();
  for (const r of rows) {
    for (const h of r.routes) {
      const g = groups.find((x) => x.key === h.market);
      const kind = g ? kindOf(g, h) : null;
      if (!g || !kind) continue;
      const id = `${kind}:${g.key}`;
      const e = hitsOf(id);
      if (!e.txs.includes(r.hash)) e.txs.push(r.hash);
      const act = compoundRailAct(h);
      // A transaction on the route twice counts once, under its first action.
      const had = e.acts!.get(r.hash);
      const use = had && had.rank <= act.rank ? had : act;
      e.acts!.set(r.hash, use);
      e.ways!.set(r.hash, new Set(use.way ? [use.way] : []));
      if (h.counterparty) e.others.add(h.counterparty);
      const legs: RailLeg[] = h.legs.flatMap((l): RailLeg[] => {
        const token = tokenOf(ctx, h.market, l.asset);
        if (!token) return [];
        return [
          {
            way: l.dir === "out" ? "from" : l.dir === "in" ? "to" : (act.way ?? "none"),
            token,
            raw: big(l.raw) < ZERO ? -big(l.raw) : big(l.raw),
            field: `legs · ${l.action || "amount_raw"}`,
          },
        ];
      });
      for (const leg of legs) e.legs.push({ leg, tx: r.hash });
      const href = ctx.positionHref(g.key);
      if (!e.places.some((p) => p.href === href)) e.places.push({ label: `${compoundMarketName(g)} position`, href });
      // The value went elsewhere: its arrow out of Compound too.
      if (wentElsewhere(h, owner)) {
        const out = hitsOf("withdrawn-to");
        if (!out.txs.includes(r.hash)) out.txs.push(r.hash);
        out.acts!.set(r.hash, { key: "sent", head: "Withdrawn to another address", way: "to", rank: 0 });
        out.ways!.set(r.hash, new Set(["to"]));
        out.elsewhere.add(placeWords(h.valueTo!));
        for (const leg of legs) out.legs.push({ leg: { ...leg, way: "to" }, tx: r.hash });
      }
    }
    for (const s of r.signals) {
      const g = groups.find((x) => x.key === s.market);
      if (!g) continue;
      if (s.asset === "base") signals.add(`absorbed:${g.key}`);
      else {
        const c = g.collateral.find((x) => x.address === s.asset);
        if (c) signals.add(`seized-${c.kind.slice("collateral-".length)}:${g.key}`);
      }
    }
  }
  // Another account's supply to the address's base touches the market's
  // supply flows: over the whole history, or on one transaction's map where
  // it is one of them.
  for (const f of a.footpaths) {
    if (gap || f.asset !== "base" || ACTING[f.action]?.kind !== "to") continue;
    if (!one || f.txs.includes(picked!.hash)) signals.add(`funded:${f.market}`);
  }

  const facts: RailViewFacts = { gap: gap != null, one };
  const states = compoundRailStates(
    groups,
    Object.fromEntries([...perRoute].map(([id, e]) => [id, e.txs.length])),
    signals,
    facts,
    gap,
  );
  for (const s of states.signals) signals.add(s);

  const routes: Record<string, RailRoute> = {};
  for (const id of compoundRailRouteIds(groups)) {
    const [kind, key = null] = id.split(":");
    const e = perRoute.get(id);
    const place = where(groups, kind, key);
    const name =
      COMPOUND_OUTSIDE.find((o) => o.route === kind)?.name ??
      (kind.startsWith("collateral-")
        ? `${groups.find((g) => g.key === key)?.collateral.find((c) => c.kind === kind)?.symbol ?? "Asset"} collateral`
        : compoundRouteName(kind));
    routes[id] = railRouteOf({
      rules: family,
      id,
      kind,
      market: key,
      name,
      colour: compoundRouteColour(groups, kind, key),
      hits: e,
      facts,
      partial,
      gap,
      via: null,
      place,
      flows: (h) => railFlowsOf(name, place, h.legs, VIA, a.block, one, amountText),
      places: e?.places ?? [],
      timelineHref: null,
    });
    const r = routes[id];
    if (r.state !== "used" || !e) continue;
    if (kind === "withdrawn-to") r.notes.push(`The funds went to ${railListWords([...e.elsewhere])}.`);
    if (kind === "transfer" && e.others.size)
      r.notes.push(
        `The other ${e.others.size === 1 ? "account was" : "accounts were"} ${railListWords([...e.others].map(compoundShort))}.`,
      );
  }

  const footpathTxs = new Set(a.footpaths.flatMap((f) => f.txs));
  return {
    total: all.filter((r) => r.routes.length > 0 || r.footpath != null || footpathTxs.has(r.hash)).length,
    partial,
    gap,
    routes,
    lanes: laneModels(groups, routes, signals, states.whole, gap, partial, one),
    stations: stationModels(groups),
    signals: [...signals].sort(),
    holder: gap ? [] : holderLines(a, ctx),
    tx: picked ? { hash: picked.hash, time: picked.time, zap: false, eventHref: null } : null,
    txNotice: notice,
    times: Object.fromEntries(all.map((r) => [r.hash, r.time])),
    stationMarks: [],
    footpaths: gap ? [] : compoundFootpaths(a, ctx, picked?.hash ?? null),
    ...(one ? { whole: railWholeOf(buildCompoundRailModel(a, ctx, { owner })) } : {}),
  };
}

/** The one rule from counts to states: each route's state from its
 *  transactions, each flow's touch from the signals plus the routes used. */
export function compoundRailStates(
  groups: readonly CompoundRailMarketGroup[],
  counts: Record<string, number>,
  signals: ReadonlySet<string>,
  facts: RailViewFacts,
  gap: RailGap | null,
): { whole: RailWholeModel; signals: Set<string> } {
  const family = compoundRailFamily(groups);
  const all = new Set(signals);
  const routes: RailWholeModel["routes"] = {};
  for (const id of compoundRailRouteIds(groups)) {
    const n = counts[id] ?? 0;
    const state = railDecide(family, id.split(":")[0], n, facts).state;
    routes[id] = { state, zap: 0, direct: n };
    if (state === "used") all.add(id);
  }
  const lanes: RailWholeModel["lanes"] = {};
  const rules = { laneRules: compoundLaneRules(groups), notCounted: family.notCounted };
  for (const g of groups)
    for (const lane of laneIds(g))
      lanes[`${lane}:${g.key}`] = { touched: gap ? null : railLaneTouchedBy(rules, lane, all, g.key) };
  return { whole: { routes, lanes, gap, tx: null }, signals: all };
}

/** A market map's flows. */
const laneIds = (g: CompoundRailMarketGroup): string[] => [
  "lent-out",
  "borrowed",
  "interest",
  "to-reserves",
  "absorbed",
  ...g.collateral.map((c) => `seized-${c.kind.slice("collateral-".length)}`),
];

const where = (groups: readonly CompoundRailMarketGroup[], kind: string, key: string | null): string => {
  const g = groups.find((x) => x.key === key);
  const m = g ? `the ${compoundMarketName(g)}` : "";
  switch (kind) {
    case "supply":
      return `${m}’s ${g?.baseSymbol} supply`;
    case "borrow":
      return `${m}’s ${g?.baseSymbol} debt`;
    case "transfer":
      return `other accounts in ${m}`;
    case "withdrawn-to":
      return "another address";
    case "rewards":
      return "the rewards";
    case "as-absorber":
      return "other accounts’ absorbs";
    default:
      return `${m}’s ${g?.collateral.find((c) => c.kind === kind)?.symbol ?? ""} collateral`;
  }
};

function laneModels(
  groups: readonly CompoundRailMarketGroup[],
  routes: Record<string, RailRoute>,
  signals: Set<string>,
  states: RailWholeModel,
  gap: RailGap | null,
  partial: { read: number } | null,
  one: boolean,
): Record<string, RailLaneModel> {
  const out: Record<string, Omit<RailLaneModel, "faded">> = {};
  const n = (id: string) => routes[id]?.txs.length ?? 0;
  const who = one ? "This transaction" : "This address";
  const none = (full: string) =>
    partial && !one ? full.replace(/\.$/, ` in the newest ${railTxWords(partial.read)} read.`) : full;
  for (const g of groups) {
    const k = g.key;
    const sym = g.baseSymbol;
    const add = (id: string, note: string, part: string) => {
      const key = `${id}:${k}`;
      out[key] = { id, touched: states.lanes[key]?.touched ?? null, note, part, amounts: [] };
    };
    const moved = (id: string, verb: string, nothing: string) =>
      n(`${id}:${k}`) > 0
        ? one
          ? `${who} ${verb}.`
          : `${who} ${verb} on ${railTxWords(n(`${id}:${k}`))}.`
        : none(`${who} ${nothing}.`);
    const funded = signals.has(`funded:${k}`) ? ` Another account supplied ${sym} to this address’s position.` : "";
    const supplied = `${moved("supply", `moved ${sym} on its supply`, `made no ${sym} supply change`)}${funded}`;
    const borrowed = moved("borrow", `moved ${sym} on its debt`, `had no ${sym} debt here`);
    const absorbed = signals.has(`absorbed:${k}`) ? `${who} had its debt absorbed.` : none(`${who} had no absorb.`);
    add("lent-out", `What suppliers deposit, the ${compoundMarketName(g)} lends to borrowers.`, supplied);
    add("borrowed", `Borrowers take their ${sym} from the market.`, borrowed);
    add(
      "interest",
      `Borrowers’ interest goes to the ${sym} suppliers, less the reserves’ share.`,
      `${supplied} ${borrowed}`,
    );
    add("to-reserves", "A share of the interest borrowers pay goes to the market’s reserves.", borrowed);
    add(
      "absorbed",
      "In an absorb, the market takes on an account’s debt once its collateral no longer covers it, and pays it from its reserves.",
      absorbed,
    );
    for (const c of g.collateral) {
      const s = c.kind.slice("collateral-".length);
      add(
        `seized-${s}`,
        `In an absorb, the account’s ${c.symbol} goes to the market’s reserves, which sell it to buyers at a discount.`,
        signals.has(`seized-${s}:${k}`)
          ? `${who} had ${c.symbol} seized in an absorb.`
          : none(`${who} had no ${c.symbol} seized.`),
      );
    }
  }
  if (gap) for (const l of Object.values(out)) Object.assign(l, { part: railGapLine(gap), amounts: [] });
  return Object.fromEntries(
    Object.entries(out).map(([k, l]) => [k, { ...l, faded: one ? l.touched === false : false }]),
  );
}

function stationModels(groups: readonly CompoundRailMarketGroup[]): Record<string, RailStationModel> {
  const s: Record<string, RailStationModel> = {};
  const add = (key: string, id: string, name: string, blurb: string) => {
    s[key] = { id, name, blurb };
  };
  add(
    "withdrawn-to",
    "withdrawn-to",
    "Withdrawn to another address",
    "Withdrawals and borrows this address sent to another address.",
  );
  add("rewards", "rewards", "Rewards", "COMP rewards on supplies and borrows, claimed from the rewards contract.");
  add(
    "as-absorber",
    "as-absorber",
    "As absorber",
    "This address absorbing other accounts whose collateral no longer covers their debt.",
  );
  for (const g of groups) {
    const k = g.key;
    const m = compoundMarketName(g);
    const sym = g.baseSymbol;
    add(
      `supply:${k}`,
      "supply",
      `${sym} supply`,
      `Every account’s ${sym} supplied to the ${m}. It earns the interest borrowers pay.`,
    );
    add(`debt:${k}`, "debt", `${sym} debt`, `Every account’s ${sym} debt in the ${m}, which pays interest.`);
    add(
      `transferred:${k}`,
      "transferred",
      "Transferred",
      `Balances this address moved to or received from other accounts in the ${m}. The value stays in Compound.`,
    );
    add(
      `comet:${k}`,
      "comet",
      g.label,
      `The ${m}’s Comet contract, shared by all its accounts: it holds what suppliers deposit and lends it to borrowers.`,
    );
    add(
      `reserves:${k}`,
      "reserves",
      "Reserves",
      `The ${m}’s reserves: a share of borrowers’ interest, and the collateral and debt an absorb moves to the market.`,
    );
    for (const c of g.collateral)
      add(
        `${c.kind}:${k}`,
        c.kind,
        `${c.symbol} collateral`,
        `${c.symbol} supplied as collateral in the ${m}. It earns no interest and backs borrowing of ${sym}.`,
      );
    for (const [station, name] of Object.entries(g.parties ?? {})) {
      const what = station === "supply" ? sym : (g.collateral.find((c) => c.kind === station)?.symbol ?? "");
      add(`party-${station}:${k}`, "party", name, `Another account acted for this address’s ${what} position.`);
    }
  }
  return s;
}

/** The "This address" pop-up: each holding the answer states, the base
 *  balance (a debt below zero) and each collateral, in tokens, as of the
 *  block of the address's last event in the market. */
function holderLines(a: CompoundRailAnswer, ctx: CompoundRailContext): RailFlow[] {
  const out: RailFlow[] = [];
  for (const g of ctx.groups)
    for (const p of a.positions.filter((x) => x.market === g.key)) {
      const token = tokenOf(ctx, g.key, p.asset);
      const raw = big(p.raw);
      if (!token || raw === ZERO) continue;
      const abs = raw < ZERO ? -raw : raw;
      const words =
        p.asset === "base"
          ? `${compoundMarketName(g)}: ${token.symbol} ${raw < ZERO ? "borrowed" : "supplied"}`
          : `${compoundMarketName(g)}: ${token.symbol} collateral`;
      const held = p.asset === "base" ? (raw < ZERO ? "owed" : "supplied") : "collateral";
      const asOf = p.asOfBlock ? ` as of block ${Number(p.asOfBlock).toLocaleString("en-US")}` : "";
      const receipt: MapReceipt = {
        summary: `${amountText(abs, token, [])} ${token.symbol} ${held}${asOf} — the balance after this address’s last event in the ${compoundMarketName(g)}, as Rails’s Compound V3 event view states it.`,
        kind: "chain-derived",
        pclass: "indexed",
        via: `${VIA} · positions.balance_raw`,
        ...(p.asOfBlock ? { source: { block: p.asOfBlock } } : {}),
      };
      out.push({
        words,
        amounts: [
          {
            asset: token.symbol,
            address: token.address,
            raw: abs.toString(),
            decimals: token.decimals,
            text: amountText(abs, token, []),
            receipt,
          },
        ],
      });
    }
  return out;
}

/** The accounts acting for the position (decision 0075), one footpath per
 *  market and station: on the market map a line from the station it acted
 *  on to the account's station; on the overview its mark on that station.
 *  On one transaction's map, only where that transaction is one of its
 *  actions. */
export function compoundFootpaths(
  a: CompoundRailAnswer,
  ctx: CompoundRailContext,
  tx: string | null,
): RailFootpathModel[] {
  const out: RailFootpathModel[] = [];
  for (const g of ctx.groups) {
    const stations = [
      { kind: "supply", asset: "base", station: `supply:${g.key}`, symbol: g.baseSymbol, what: "supply" },
      ...g.collateral.map((c) => ({
        kind: c.kind,
        asset: c.address,
        station: `${c.kind}:${g.key}`,
        symbol: c.symbol,
        what: "collateral",
      })),
    ];
    for (const s of stations) {
      const fs = a.footpaths.filter(
        (f) => f.market === g.key && f.asset === s.asset && ACTING[f.action] && (!tx || f.txs.includes(tx)),
      );
      if (fs.length === 0) continue;
      const token = tokenOf(ctx, g.key, s.asset);
      const sections: RailSection[] = fs.map((f) => {
        const act = ACTING[f.action];
        const who = compoundShort(f.delegate);
        const n = tx ? 1 : f.events;
        const raw = tx ? ZERO : big(f.raw);
        const noun = act.kind === "to" ? (n === 1 ? "supply" : "supplies") : n === 1 ? "withdrawal" : "withdrawals";
        const receipt: MapReceipt = {
          summary: `${act.verb} by ${who}${f.manager ? " through the Bulker" : ""} — the ${s.symbol} ${who} moved on this address’s ${s.what}, summed over ${n} ${noun}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${VIA} · footpaths.amount_raw`,
          formula: "Σ footpaths.amount_raw over the account's actions",
          rows: n,
        };
        const amounts =
          token && raw > ZERO
            ? [
                {
                  asset: token.symbol,
                  address: token.address,
                  raw: raw.toString(),
                  decimals: token.decimals,
                  text: amountText(raw, token, []),
                  receipt,
                },
              ]
            : [];
        const to = f.valueTo && f.valueTo !== f.delegate ? `; the funds went to ${placeWords(f.valueTo)}` : "";
        return {
          kind: act.kind,
          n,
          head: `${act.verb} by ${who}${f.manager ? " through the Bulker" : ""}${to}`,
          flows: amounts.length ? [{ words: act.flow(s.what), amounts }] : [],
        };
      });
      const names = [...new Set(fs.map((f) => compoundShort(f.delegate)))];
      const supplied = fs.every((f) => ACTING[f.action].kind === "to");
      const addresses = [
        ...new Set(fs.flatMap((f) => [f.delegate, ...(f.valueTo && isAddr(f.valueTo) ? [f.valueTo] : [])])),
      ];
      out.push({
        id: `acting-${s.kind}:${g.key}`,
        market: g.key,
        station: s.station,
        third: `party-${s.kind}`,
        name: compoundPartyName(fs),
        words: supplied
          ? `${railListWords(names)} supplied ${s.symbol}${fs.every((f) => f.manager) ? " through the Bulker" : ""} to this address’s ${s.what} in the ${compoundMarketName(g)}. The ${s.what} is this address’s.`
          : `${railListWords(names)} acted for this address’s ${s.symbol} ${s.what} in the ${compoundMarketName(g)}.`,
        sections,
        links: addresses.map((address) => ({ text: compoundShort(address), address })),
      });
    }
  }
  return out;
}
