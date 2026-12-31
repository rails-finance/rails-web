// How one address used Morpho on Ethereum, as a rail map (ui-jobs 963): which
// of its markets' and vaults' routes (lib/morpho/rail-map-layout.ts) its
// transactions travelled, which flows its activity touched, and what each
// route's pop-up says. Built on the Next server from the rail answer
// (GET /api/morpho/rail/<address>), read through lib/morpho/rail-map-answer.ts.
// The route-state rule, its words and the route records are the shared rail
// map's (lib/shared/rail-map); the family is lib/morpho/rail-map-family.ts.
//
// COUNTING. A transaction counts once on each route its row lists. An
// authorized account's borrow or withdrawal on the address's position is on
// no route of the address: it touches the position's flows and counts in the
// total. The address's liquidations of others (`liquidator:<market>`) count
// on one route, As liquidator. While the answer is not served (too heavy, or
// the route not deployed), every route and flow is not counted and the map
// says why. `?tx=<hash>` draws one row, the whole map under its sheet.
//
// Each route's pop-up has a section per action (ui-jobs 961's rule):
// Supply's Supplied and Withdrawn; Borrow's Borrowed, Repaid, Repaid in a
// liquidation and Bad debt written off; Collateral's Supplied, Withdrawn and
// Seized in a liquidation; a vault's Deposited and Withdrawn.
//
// AUTHORIZATIONS (decision 0075). Each market where another account acted
// on the address's position draws an authorization mark, a key carrying the
// delegate's badge, inside the end of the station it acted on, and on the
// market's map a footpath down to the delegate. Rails stores no
// SetAuthorization, so the mark says the grant itself is not counted.
//
// LIDO LEND'S SLOTS. The answer's `settings` (collateral activation, freeze
// and pause, guardian ban) and a market's `settle` draw marks and a Settle
// route; Morpho's answer carries neither, so its map draws none.
//
// Pure, and imports nothing through `@/`, so scripts/test loads it directly.

import { numberText } from "../utils/format.ts";
import type {
  RailFlow,
  RailFootpathModel,
  RailGap,
  RailLaneModel,
  RailModel,
  RailRoute,
  RailSection,
  RailStationMarkModel,
  RailStationModel,
  RailWay,
  RailWholeModel,
} from "../shared/rail-map/types";
import type { MapReceipt } from "../shared/protocol-map/types";
import { censusAsOf } from "../vaults/census-age";
import { LIDO_MATURED_LINE, LIDO_MATURING_RULE, lidoLendUnlockWords } from "../lido-lend/words";

import {
  railDecide,
  railGapLine,
  railLaneTouchedBy,
  railListWords,
  railTxWords,
  RAIL_NOT_COUNTED_LINE,
} from "../shared/rail-map/decision";
import {
  railFlowsOf,
  railRouteOf,
  railWholeOf,
  type RailAct,
  type RailAmountText,
  type RailLeg,
  type RailRouteHits,
} from "../shared/rail-map/build";
import { railPickTx } from "../shared/rail-map/tx";
import { formatCompact } from "../shared/format-compact";
import {
  morphoRouteRef,
  morphoSignalRef,
  type MorphoRailAnswer,
  type MorphoRailSettings,
  type MorphoRailHit,
  type MorphoRailRouteRef,
  type MorphoRailRow,
  type MorphoRailVaultRead,
} from "./rail-map-answer";
import {
  MORPHO_RAIL_COPY,
  MORPHO_ROUTE_NAME,
  morphoRailFamily,
  morphoRouteColour,
  type MorphoRailCopy,
  type MorphoRailFacts,
  type MorphoRouteKind,
} from "./rail-map-family";
import {
  MORPHO_VAULT_ZONES,
  morphoGroupDrawn,
  morphoGroupRoutes,
  morphoLiquidationBonus,
  morphoOutside,
  morphoPercent,
  type MorphoRailGroup,
  type MorphoRailHolding,
  type MorphoRailMarketGroup,
} from "./rail-map-layout";
import { printCount } from "../shared/plural.ts";

const VIA = (ctx: MorphoRailContext) => (ctx.copy ?? MORPHO_RAIL_COPY).via;
const ZERO = BigInt(0);
const big = (raw: string): bigint => (/^-?\d+$/.test(raw.split(".")[0]) ? BigInt(raw.split(".")[0]) : ZERO);

/** An address short: "0x51d6…b4c5". */
export const morphoShort = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;

const HOLDING: Record<"supply" | "borrow" | "collateral", MorphoRailHolding> = {
  supply: "supply",
  borrow: "debt",
  collateral: "collateral",
};

// ── The groups ───────────────────────────────────────────────────────────────

/** The market's pair as `marketLabel` (lib/morpho/asset-catalog.ts) names it;
 *  that module imports through the `@/` alias, which the node tests cannot load. */
const marketLabel = (loan: string, collateral: string, isIdle: boolean): string =>
  isIdle ? `${loan} (idle)` : `${loan} / ${collateral}`;

/** A group key, kept to what a CSS custom property's name takes. */
const keyOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "");

/** The markets the address used: a route of its own there, a signal or a
 *  footpath. A market it only liquidated others in is not one of them. */
function usedMarkets(a: MorphoRailAnswer): Set<string> {
  const used = new Set<string>();
  const own = (ref: MorphoRailRouteRef | null) => {
    if (ref?.on && ref.kind !== "liquidator" && ref.kind !== "deposit" && ref.kind !== "withdraw") used.add(ref.on);
  };
  for (const k of Object.keys(a.routeTotals ?? {})) own(morphoRouteRef(k));
  for (const k of Object.keys(a.signalTotals ?? {})) {
    const s = morphoSignalRef(k);
    if (s) used.add(s.market);
  }
  for (const r of a.rows ?? []) {
    for (const h of r.routes) own(h);
    for (const s of r.signals) used.add(s.market);
  }
  for (const f of a.footpaths) used.add(f.market);
  return used;
}

/** The map's groups from the answer: each market the address used, in the
 *  answer's order ("usdc-wsteth-86"), with its delegates, then each vault
 *  it holds ("vault-steakusdc"). A market it never used is not drawn. `nowMs`
 *  dates a vault holding whose census is old. */
export function morphoRailGroups(a: MorphoRailAnswer, nowMs = Date.now()): MorphoRailGroup[] {
  const out: MorphoRailGroup[] = [];
  const free = (k: string, id: string) => (out.some((g) => g.key === k) ? `${k}-${id.slice(2, 8)}` : k);
  const used = usedMarkets(a);
  const markets = a.markets.filter((x) => used.has(x.id));
  // Markets with one pair and LLTV differ by oracle or IRM: each takes its
  // id's first 4 bytes in its title. The key keeps the bare form for the
  // first twin in the answer's market order (it holds no creation block), so a later
  // twin does not rename it; only the later twins take the suffix. An idle
  // market (zero collateral token) reads "USDC (idle)", as `marketLabel` does.
  const idle = (m: (typeof markets)[number]) => /^0x0*$/i.test(m.collateralToken);
  const base = (m: (typeof markets)[number]) =>
    idle(m)
      ? marketLabel(m.loanSymbol, m.collateralSymbol, true)
      : `${marketLabel(m.loanSymbol, m.collateralSymbol, false)} · ${morphoPercent(m.lltv)}`;
  const twinsOf = (m: (typeof markets)[number]) => markets.filter((x) => base(x) === base(m));
  for (const m of markets) {
    const pct = morphoPercent(m.lltv);
    const twins = twinsOf(m);
    const tag = twins.length > 1 ? m.id.slice(0, 10) : null;
    const later = twins.indexOf(m) > 0;
    const keyBase = idle(m)
      ? `${m.loanSymbol}-idle`
      : `${m.loanSymbol}-${m.collateralSymbol}-${pct.replace("%", "").replace(".", "-")}`;
    const fs = a.footpaths.filter((f) => f.market === m.id);
    const order: ("borrow" | "supply" | "collateral")[] = ["borrow", "collateral", "supply"];
    const first = order.find((r) => fs.some((f) => f.route === r));
    out.push({
      kind: "market",
      key: free(keyOf(`${keyBase}${tag && later ? `-${tag.slice(2)}` : ""}`), m.id),
      id: m.id,
      loanSymbol: m.loanSymbol,
      collateralSymbol: m.collateralSymbol,
      lltv: m.lltv,
      pair: marketLabel(m.loanSymbol, m.collateralSymbol, idle(m)),
      tag,
      title: tag ? `${base(m)} · ${tag}` : base(m),
      ...(m.settle ? { settle: true } : {}),
      ...(first
        ? { delegates: { names: [...new Set(fs.map((f) => morphoShort(f.delegate)))], from: HOLDING[first] } }
        : {}),
    });
  }
  for (const v of a.vaults.slice(0, MORPHO_VAULT_ZONES))
    out.push({
      kind: "vault",
      key: free(keyOf(`vault-${v.symbol || v.name}`), v.address),
      address: v.address,
      name: v.name,
      symbol: v.symbol,
      assetSymbol: v.assetSymbol,
      curator: v.curator,
      family: v.family,
      title: v.family ? `${v.name} · ${MORPHO_VAULT_FAMILY[v.family]}` : v.name,
      holding: morphoVaultHolding(v),
      asOf: morphoVaultHolding(v) == null ? null : censusAsOf(v.censusAt, nowMs),
      closed: !v.live,
      counted: v.counted,
    });
  return out;
}

/** A vault family's name in a zone's title. */
export const MORPHO_VAULT_FAMILY: Record<"metamorpho" | "vault-v2", string> = {
  metamorpho: "MetaMorpho V1",
  "vault-v2": "Vault V2",
};

/** The holder's share of a vault in words, from whole parts per million
 *  (floored, so 0 is a balance under one), floored again to two decimals
 *  under 1% and one from 1% up, so a share short of the whole never reads
 *  100%: "0.42%", "12.5%", "99.9%", "under 0.01%"; null where not known or
 *  the balance is zero. */
export function morphoVaultShare(ppm: number | null): string | null {
  if (ppm == null) return null;
  if (ppm < 100) return "under 0.01%";
  const pct = ppm < 10000 ? Math.floor(ppm / 100) / 100 : Math.floor(ppm / 1000) / 10;
  return `${numberText(pct, { maximumFractionDigits: 2 })}%`;
}

/** The line under a vault zone's title: "Closed", or the shares held in
 *  the share token's decimals and the holder's share of the vault
 *  ("1.2K steakUSDC · 0.42% of the vault"), each where known; no shares
 *  where the asset's decimals or the share symbol are not stored. */
export function morphoVaultHolding(v: MorphoRailVaultRead): string | null {
  if (!v.live) return "Closed";
  const shares =
    v.shares != null && v.shareDecimals != null && v.assetDecimals != null && v.symbol
      ? `${amountText(v.shares, { symbol: v.symbol, address: v.address, decimals: v.shareDecimals }, [])} ${v.symbol}`
      : null;
  const share = morphoVaultShare(v.sharePpm);
  const words = [shares, share ? `${share} of the vault` : null].filter((x): x is string => x != null);
  return words.length ? words.join(" · ") : null;
}

/** The notice on a transaction whose routes all go into vaults past the
 *  bound. */
export const MORPHO_TX_PAST_BOUND = "This transaction moved value in a vault listed under the map.";

/** The vaults past the bound, as the "N more vaults" list names them. */
export function morphoMoreVaults(a: MorphoRailAnswer, nowMs = Date.now()): MorphoMoreVault[] {
  return a.vaults.slice(MORPHO_VAULT_ZONES).map((v) => ({
    address: v.address,
    name: v.name,
    family: v.family,
    share: morphoVaultShare(v.sharePpm),
    live: v.live,
    asOf: censusAsOf(v.censusAt, nowMs),
  }));
}

export interface MorphoMoreVault {
  address: string;
  name: string;
  family: MorphoRailVaultRead["family"];
  share: string | null;
  live: boolean;
  asOf: string | null;
}

// ── The model ────────────────────────────────────────────────────────────────

/** What the model reads beside the answer: the map's groups and the pages
 *  of the address's position in a market and in a vault. */
export interface MorphoRailContext {
  groups: readonly MorphoRailGroup[];
  positionHref: (marketId: string) => string;
  vaultHref: (vault: string) => string;
  /** The pop-ups' protocol words; Morpho's where absent. */
  copy?: MorphoRailCopy;
  /** Unix seconds now, for Lido Lend's activation mark: an unlock time
   *  already past reads as passed. Absent, the mark writes no clock. */
  now?: number;
}

/** The token a leg names: its symbol and decimals, from the answer's
 *  markets and vaults. */
function tokensOf(a: MorphoRailAnswer): Map<string, { symbol: string; decimals: number | null }> {
  const t = new Map<string, { symbol: string; decimals: number | null }>();
  for (const m of a.markets) {
    t.set(m.loanToken, { symbol: m.loanSymbol, decimals: m.loanDecimals });
    t.set(m.collateralToken, { symbol: m.collateralSymbol, decimals: m.collateralDecimals });
  }
  // A vault with no asset decimals sets no scale for its asset.
  for (const v of a.vaults)
    if (v.asset && v.assetDecimals != null && !t.has(v.asset))
      t.set(v.asset, { symbol: v.assetSymbol, decimals: v.assetDecimals });
  return t;
}

const amountText: RailAmountText = (raw, token) => {
  const d = token.decimals ?? 18;
  const base = BigInt(10) ** BigInt(d);
  return formatCompact(Number(raw / base) + Number(raw % base) / 10 ** d);
};

/** The group a route of the answer reaches, by its market id or vault. */
const groupOf = (groups: readonly MorphoRailGroup[], on: string | null) =>
  groups.find((g) => (g.kind === "vault" ? g.address : g.id) === on);

/** The map's route id for a route of the answer, or null where its group
 *  is not on the map. */
function mapId(groups: readonly MorphoRailGroup[], ref: MorphoRailRouteRef): string | null {
  if (ref.kind === "transfers") return "transfers";
  if (ref.kind === "liquidator") return "as-liquidator";
  const g = groupOf(groups, ref.on);
  return g ? `${ref.kind}:${g.key}` : null;
}

/** Every route id the map draws over these groups. */
export function morphoRailRouteIds(groups: readonly MorphoRailGroup[]): string[] {
  return [
    ...morphoOutside(groups).map((o) => o.route),
    ...groups.flatMap((g) => morphoGroupRoutes(g).map((k) => `${k}:${g.key}`)),
  ];
}

/** A liquidation's borrow legs: `liquidation` the debt repaid, `bad_debt`
 *  the debt written off. Both arrive under one no-way borrow entry. */
const BAD_DEBT = /^bad_debt$/;
const BAD_DEBT_HEAD = "Bad debt written off";
const LIQUIDATION = { one: "liquidation", many: "liquidations" };
const LIQUIDATION_HEAD = "Repaid in a liquidation";

/** A hit's action on its route (ui-jobs 961), from its way and, with no
 *  way, its legs' action. */
export function morphoRailAct(h: Pick<MorphoRailHit, "kind" | "way" | "legs">): RailAct {
  switch (h.kind) {
    case "supply":
      if (h.way === "to") return { key: "supplied", head: "Supplied", way: "to", rank: 0 };
      if (h.way === "from") return { key: "withdrawn", head: "Withdrawn", way: "from", rank: 1 };
      break;
    case "borrow":
      if (h.way === "from") return { key: "borrowed", head: "Borrowed", way: "from", rank: 0 };
      if (h.way === "to") return { key: "repaid", head: "Repaid", way: "to", rank: 1 };
      // A liquidation; its bad debt legs take a section of their own
      // (`splitBadDebt`).
      return { key: "liquidation", head: LIQUIDATION_HEAD, way: null, rank: 2, words: LIQUIDATION };
    case "collateral":
      if (h.way === "to") return { key: "supplied", head: "Supplied as collateral", way: "to", rank: 0 };
      if (h.way === "from") return { key: "withdrawn", head: "Withdrawn", way: "from", rank: 1 };
      return { key: "seized", head: "Seized in a liquidation", way: null, rank: 2, words: LIQUIDATION };
    case "settle":
      return {
        key: "settled",
        head: "Settled to collateral",
        way: null,
        rank: 0,
        words: { one: "settlement", many: "settlements" },
      };
    case "deposit":
      return { key: "deposited", head: "Deposited", way: "to", rank: 0 };
    case "withdraw":
      return { key: "withdrawn", head: "Withdrawn", way: "from", rank: 0 };
    case "liquidator":
      return {
        key: "liquidated",
        head: "Liquidated another account",
        way: null,
        rank: 0,
        words: { one: "liquidation of another account", many: "liquidations of other accounts" },
      };
    case "transfers":
      if (h.way === "to") return { key: "sent", head: "Sent to another address", way: "to", rank: 0 };
      if (h.way === "from") return { key: "received", head: "Received from another address", way: "from", rank: 1 };
  }
  return { key: "none", head: "Direction not recorded", way: null, rank: 9 };
}

const gapOf = (a: MorphoRailAnswer): RailGap | null =>
  a.status === "too_heavy" || a.status === "unserved" ? a.status : a.status !== "ok" || !a.rows ? "reading" : null;

const factsOf = (a: MorphoRailAnswer, gap: RailGap | null, one: boolean): MorphoRailFacts => ({
  gap: gap != null,
  one,
  vaultsServed: !a.notCounted.includes("vaults"),
});

function allRows(a: MorphoRailAnswer): MorphoRailRow[] {
  const seen = new Set<string>();
  return (a.rows ?? []).filter((r) => (seen.has(r.hash) ? false : (seen.add(r.hash), true)));
}

/** A signal of the answer as the map keys it ("liquidated:<key>",
 *  "bad-debt:<key>"), or null where its market is not on the map. */
const signalKey = (groups: readonly MorphoRailGroup[], s: { name: string; market: string }): string | null => {
  const g = groupOf(groups, s.market);
  return g ? `${s.name === "bad_debt" ? "bad-debt" : "liquidated"}:${g.key}` : null;
};

/** The address's rail map, from its answer; with `tx`, that one
 *  transaction's. */
export function buildMorphoRailModel(
  a: MorphoRailAnswer,
  ctx: MorphoRailContext,
  opts: { tx?: string | null } = {},
): RailModel {
  const { groups } = ctx;
  const family = morphoRailFamily(groups);
  const tokens = tokensOf(a);
  const gap = gapOf(a);
  const all = gap ? [] : allRows(a);
  const partial =
    !gap && a.totalRows != null && all.length < a.totalRows ? { read: all.length, total: a.totalRows } : null;
  const { picked, notice: pickNotice } = railPickTx(all, (r) => r.hash, opts.tx, partial, gap != null);
  // A transaction whose routes all go into vaults past the bound draws on
  // no route: the notice points at the list under the map.
  const notice =
    pickNotice ??
    (picked &&
    picked.routes.length > 0 &&
    picked.routes.every(
      (h) =>
        (h.kind === "deposit" || h.kind === "withdraw") &&
        !mapId(groups, h) &&
        a.vaults.some((v) => v.address === h.on),
    )
      ? MORPHO_TX_PAST_BOUND
      : null);
  const one = picked != null;
  const rows = picked ? [picked] : all;

  const perRoute = new Map<string, RailRouteHits & { places: { label: string; href: string }[] }>();
  const signals = new Set<string>();
  const badDebt = new Set<string>();
  for (const r of rows) {
    for (const h of r.routes) {
      const id = mapId(groups, h);
      if (!id) continue;
      const e = perRoute.get(id) ?? {
        txs: [],
        zapTxs: new Set<string>(),
        legs: [],
        places: [],
        ways: new Map<string, Set<RailWay>>(),
        acts: new Map<string, RailAct>(),
      };
      if (!e.txs.includes(r.hash)) e.txs.push(r.hash);
      const act = morphoRailAct(h);
      // A transaction on the route twice counts once, under its first action.
      const had = e.acts!.get(r.hash);
      const use = had && had.rank <= act.rank ? had : act;
      e.acts!.set(r.hash, use);
      e.ways!.set(r.hash, new Set(use.way ? [use.way] : []));
      for (const l of h.legs) {
        const token = tokens.get(l.token);
        if (!token || token.decimals == null) continue;
        if (BAD_DEBT.test(l.action)) badDebt.add(`${r.hash}:${l.action}`);
        const leg: RailLeg = {
          way: l.dir === "out" ? "from" : l.dir === "in" ? "to" : (act.way ?? "none"),
          token: { symbol: token.symbol, address: l.token, decimals: token.decimals },
          raw: big(l.raw),
          field: `legs · ${l.action || "amount_raw"}`,
        };
        e.legs.push({ leg, tx: r.hash });
      }
      const g = groupOf(groups, h.on);
      if (g) {
        // Vault V2 has no page; a vault with no family (Lido Lend's) takes
        // the context's.
        const place =
          g.kind === "vault"
            ? g.family !== "vault-v2"
              ? { label: `${g.name} position`, href: ctx.vaultHref(g.address) }
              : null
            : { label: `${g.title} position`, href: ctx.positionHref(g.id) };
        if (place && !e.places.some((p) => p.href === place.href)) e.places.push(place);
      }
      perRoute.set(id, e);
    }
    for (const s of r.signals) {
      const k = signalKey(groups, s);
      if (k) signals.add(k);
    }
  }
  // An authorized account's borrow touches the debt's flows: over the whole
  // history, or on one transaction's map where it is one of them.
  if (!gap)
    for (const f of a.footpaths) {
      const g = groupOf(groups, f.market);
      if (g && f.route === "borrow" && (!one || f.txs.includes(picked!.hash))) signals.add(`debt:${g.key}`);
    }

  const facts = factsOf(a, gap, one);
  const states = morphoRailStates(
    groups,
    Object.fromEntries([...perRoute].map(([id, e]) => [id, e.txs.length])),
    signals,
    facts,
    gap,
  );
  for (const s of states.signals) signals.add(s);
  const routes: Record<string, RailRoute> = {};
  for (const id of morphoRailRouteIds(groups)) {
    const [kindRaw, keyRaw] = id.split(":");
    const kind = kindRaw as MorphoRouteKind;
    const key = keyRaw ?? null;
    const e = perRoute.get(id);
    const place = where(groups, kind, key);
    routes[id] = railRouteOf({
      rules: family,
      id,
      kind,
      market: key,
      name: MORPHO_ROUTE_NAME[kind],
      colour: morphoRouteColour(groups, kind, key),
      hits: e,
      facts,
      partial,
      gap,
      via: null,
      place,
      flows: (h) => railFlowsOf(MORPHO_ROUTE_NAME[kind], place, h.legs, VIA(ctx), a.block, one, amountText),
      places: e?.places ?? [],
      timelineHref: null,
    });
    if (kind === "borrow" && e && badDebt.size > 0)
      routes[id].sections = splitBadDebt(routes[id].sections, e, (legs) =>
        railFlowsOf(MORPHO_ROUTE_NAME[kind], place, legs, VIA(ctx), a.block, one, amountText),
      );
    // A vault route the answer does not count says why, in its words.
    const reason = a.notCountedReason.vaults;
    if ((kind === "deposit" || kind === "withdraw") && routes[id].state === "not-counted" && reason && !gap)
      routes[id].notes = [`Not counted: ${reason.replace(/\.$/, "")}.`];
  }
  const fp = new Set(a.footpaths.flatMap((f) => f.txs));
  return {
    total: all.filter((r) => r.routes.length > 0 || r.footpath != null || fp.has(r.hash)).length,
    partial,
    gap,
    routes,
    lanes: laneModels(groups, routes, signals, states.whole, gap, partial, one, facts, ctx.copy ?? MORPHO_RAIL_COPY),
    stations: stationModels(groups, ctx.copy ?? MORPHO_RAIL_COPY),
    signals: [...signals].sort(),
    holder: [],
    tx: picked ? { hash: picked.hash, time: picked.time, zap: false, eventHref: null } : null,
    txNotice: notice,
    times: Object.fromEntries(all.map((r) => [r.hash, r.time])),
    // Settings count the whole history, not by transaction.
    stationMarks: gap || one ? [] : [...morphoAuthorizationMarks(a, ctx), ...morphoSlotMarks(a, ctx)],
    footpaths: gap ? [] : morphoFootpaths(a, ctx, picked?.hash ?? null),
    ...(one ? wholeOf(a, ctx) : {}),
  };
}

/** A borrow route's liquidation section split by its legs' actions: the
 *  debt repaid stays under "Repaid in a liquidation", the debt written off
 *  goes under "Bad debt written off", each transaction counted in both. */
function splitBadDebt(
  sections: RailSection[],
  e: RailRouteHits,
  flows: (legs: RailRouteHits["legs"]) => RailFlow[],
): RailSection[] {
  const bad = (l: RailRouteHits["legs"][number]) => BAD_DEBT.test(l.leg.field?.replace(/^legs · /, "") ?? "");
  const liq = new Set([...(e.acts ?? [])].filter(([, a]) => a.key === "liquidation").map(([tx]) => tx));
  const own = e.legs.filter((l) => liq.has(l.tx));
  const written = own.filter(bad);
  if (written.length === 0) return sections;
  const out = sections.map((s) =>
    s.head === LIQUIDATION_HEAD ? { ...s, flows: flows(own.filter((l) => !bad(l))) } : s,
  );
  out.push({ kind: "dot", n: new Set(written.map((l) => l.tx)).size, head: BAD_DEBT_HEAD, flows: flows(written) });
  return out;
}

/** The line a footpath's pop-up and its mark end with: Rails stores no
 *  SetAuthorization. */
export const MORPHO_AUTHORIZATION_NOT_COUNTED = MORPHO_RAIL_COPY.authorizationsNotCounted;

/** A footpath's and its mark's closing note: Rails' line, then the answer's
 *  `footpath_note` on how a footpath is read, where it sends one. */
const footpathNoteOf = (a: MorphoRailAnswer, ctx: MorphoRailContext): string => {
  const line = (ctx.copy ?? MORPHO_RAIL_COPY).authorizationsNotCounted;
  return a.footpathNote ? `${line} ${a.footpathNote}` : line;
};

const ACTED: Record<"supply" | "borrow" | "collateral", { head: string; words: string }> = {
  borrow: { head: "Borrowed by the delegate", words: "debt added" },
  supply: { head: "Supply withdrawn by the delegate", words: "supply withdrawn" },
  collateral: { head: "Collateral withdrawn by the delegate", words: "collateral withdrawn" },
};

/** The accounts that acted on this address's position (decision 0075;
 *  ui-jobs 963), one footpath per market, from the station it acted on
 *  first; on one transaction's map, only where that transaction is one of
 *  the delegate's. */
function morphoFootpaths(a: MorphoRailAnswer, ctx: MorphoRailContext, tx: string | null): RailFootpathModel[] {
  const tokens = tokensOf(a);
  const out: RailFootpathModel[] = [];
  for (const g of ctx.groups) {
    if (g.kind !== "market" || !g.delegates) continue;
    const fs = a.footpaths.filter((f) => f.market === g.id && (!tx || f.txs.includes(tx)));
    if (fs.length === 0) continue;
    const delegates = [...new Set(fs.map((f) => f.delegate))];
    const who = delegates.length === 1 ? morphoShort(delegates[0]) : `${delegates.length} delegates`;
    const m = a.markets.find((x) => x.id === g.id)!;
    const sections: RailSection[] = (["borrow", "collateral", "supply"] as const).flatMap((route) => {
      const mine = fs.filter((f) => f.route === route);
      if (mine.length === 0) return [];
      const token = route === "collateral" ? m.collateralToken : m.loanToken;
      const t = tokens.get(token);
      // One transaction's map draws the count alone: the answer gives no
      // amount for one delegated action.
      const raw = tx ? ZERO : mine.reduce((s, f) => s + big(f.raw), ZERO);
      const n = mine.reduce((s, f) => s + (tx ? 1 : f.actions), 0);
      // Read with no block bound, so it cites no block.
      const receipt: MapReceipt = {
        summary: `${ACTED[route].head} — the ${t?.symbol ?? "token"} the delegate moved on this address’s position, summed over ${printCount(n)} ${n === 1 ? "action" : "actions"}.`,
        kind: "chain-derived",
        pclass: "indexed",
        via: `${VIA(ctx)} · footpaths.amount_raw`,
        formula: "Σ footpaths.amount_raw over the delegate's actions",
        rows: n,
      };
      const amounts =
        t && t.decimals != null && raw > ZERO
          ? [
              {
                asset: t.symbol,
                address: token,
                raw: raw.toString(),
                decimals: t.decimals,
                text: amountText(raw, { symbol: t.symbol, address: token, decimals: t.decimals }, []),
                receipt,
              },
            ]
          : [];
      return [
        {
          kind: "from" as const,
          n,
          head: ACTED[route].head,
          flows: amounts.length
            ? [
                { words: ACTED[route].words, amounts },
                { words: `sent to ${who}`, amounts },
              ]
            : [],
        },
      ];
    });
    out.push({
      id: `delegate:${g.key}`,
      market: g.key,
      station: `${g.delegates.from}:${g.key}`,
      third: "delegate",
      name: delegates.length === 1 ? `Delegate ${who}` : who,
      words: `${delegates.length === 1 ? "The delegate" : "Each delegate"} acted on this address’s ${g.title} position; what it moved was this address’s.`,
      sections,
      notCounted: footpathNoteOf(a, ctx),
    });
  }
  return out;
}

/** The authorization marks (decision 0075; ui-jobs 963): a key inside the
 *  end of the station a delegate acted on, carrying its footpath as its
 *  party, so on the overview it stands for the footpath's mark. */
function morphoAuthorizationMarks(a: MorphoRailAnswer, ctx: MorphoRailContext): RailStationMarkModel[] {
  return morphoFootpaths(a, ctx, null).map((f) => {
    const n = (f.sections ?? []).reduce((s, x) => s + x.n, 0);
    return {
      id: `authorization:${f.market}`,
      market: f.market,
      station: f.station,
      name: "Delegate",
      glyph: "key",
      place: "end",
      party: f.id,
      txs: [],
      changes: n,
      unit: { one: "action by the delegate", many: "actions by the delegate" },
      overviewCount: false,
      state: null,
      sections: (f.sections ?? []).map((x) => ({ ...x, flows: [] })),
      note: footpathNoteOf(a, ctx),
      timelineHref: null,
    };
  });
}

/** The activation mark's line, from the server's state: active, a matured
 *  lot (counted as active), dust alone, or activating with its unlock clause. */
const lidoActivationLine = (x: MorphoRailSettings["activation"][number], now: number | undefined) => {
  if (x.active || x.matured) return "Active now";
  if (x.dustOnly) return "Held as dust, under the amount that starts activation";
  const sec = (v: string | null | undefined) => (v ? Math.floor(Date.parse(v) / 1000) : null);
  const w = lidoLendUnlockWords({
    heldBy: x.heldBy,
    notBefore: sec(x.unlockAt),
    certainBy: sec(x.unlockCertainBy),
    now,
  });
  return w ? `Activating, ${w}` : "Activating";
};

/** Lido Lend's marks (TO-DO-lido-lend-scoping.md §5), from the answer's
 *  `settings`: collateral activation on the collateral station, freeze and
 *  pause on the market, the guardian ban on the account. Each draws where
 *  it changed; Morpho's answer carries none. */
export function morphoSlotMarks(a: MorphoRailAnswer, ctx: MorphoRailContext): RailStationMarkModel[] {
  const s = a.settings;
  if (!s) return [];
  const out: RailStationMarkModel[] = [];
  const market = (id: string) => ctx.groups.find((g): g is MorphoRailMarketGroup => g.kind === "market" && g.id === id);
  const switched = (n: number): RailSection[] => (n > 0 ? [{ kind: "dot", n, head: "Changed", flows: [] }] : []);
  for (const x of s.activation) {
    const g = market(x.market);
    if (!g || x.changes <= 0) continue;
    out.push({
      id: `activation:${g.key}`,
      market: g.key,
      station: `collateral:${g.key}`,
      name: "Collateral activation",
      glyph: "clock",
      place: "start",
      txs: [],
      changes: x.changes,
      state: null,
      stateLine: lidoActivationLine(x, ctx.now),
      ...(x.active || x.matured ? {} : { off: true }),
      note: x.matured ? `${LIDO_MATURED_LINE} ${LIDO_MATURING_RULE}` : LIDO_MATURING_RULE,
      overviewCount: false,
      sections: switched(x.changes),
      timelineHref: null,
    });
  }
  for (const x of s.freeze) {
    const g = market(x.market);
    if (!g || x.changes <= 0) continue;
    const now = x.frozen && x.paused ? "Frozen and paused" : x.frozen ? "Frozen" : x.paused ? "Paused" : "Open";
    out.push({
      id: `freeze:${g.key}`,
      market: null,
      station: `zone:${g.key}`,
      name: "Market frozen or paused",
      glyph: "pause",
      txs: [],
      changes: x.changes,
      state: null,
      stateLine: `${now} now`,
      ...(x.frozen || x.paused ? {} : { off: true }),
      sections: switched(x.changes),
      timelineHref: null,
    });
  }
  if (s.ban && s.ban.changes > 0)
    out.push({
      id: "ban",
      market: null,
      station: "account",
      name: "Guardian ban",
      glyph: "ban",
      txs: [],
      changes: s.ban.changes,
      state: null,
      stateLine: s.ban.banned ? "Banned now" : "Not banned now",
      ...(s.ban.banned ? {} : { off: true }),
      sections: switched(s.ban.changes),
      timelineHref: null,
    });
  return out;
}

/** The address's whole map under one transaction's sheet: from its rows on
 *  the address's answer, from its totals on one transaction's. */
function wholeOf(a: MorphoRailAnswer, ctx: MorphoRailContext): { whole?: RailWholeModel } {
  if (a.totalRows != null) return { whole: railWholeOf(buildMorphoRailModel(a, ctx)) };
  if (!a.routeTotals) return {};
  const counts: Record<string, number> = {};
  for (const [raw, n] of Object.entries(a.routeTotals)) {
    const ref = morphoRouteRef(raw);
    const id = ref && mapId(ctx.groups, ref);
    if (id) counts[id] = (counts[id] ?? 0) + n;
  }
  const signals = new Set<string>();
  for (const raw of Object.keys(a.signalTotals ?? {})) {
    const s = morphoSignalRef(raw);
    const k = s && signalKey(ctx.groups, s);
    if (k) signals.add(k);
  }
  for (const f of a.footpaths) {
    const g = groupOf(ctx.groups, f.market);
    if (g && f.route === "borrow") signals.add(`debt:${g.key}`);
  }
  return { whole: morphoRailStates(ctx.groups, counts, signals, factsOf(a, null, false), null).whole };
}

const MARKET_LANES = ["lent-out", "borrowed", "interest", "bad-debt", "seized", "repaid"];
const VAULT_LANES = ["deposited", "withdrawn", "allocated"];

/** Every flow the map draws: its key, its rule's id and its group. */
const laneSpecs = (groups: readonly MorphoRailGroup[]) =>
  groups.filter(morphoGroupDrawn).flatMap((g) =>
    (g.kind === "vault" ? VAULT_LANES : MARKET_LANES).map((id) => ({
      key: `${id}:${g.key}`,
      id,
      group: g.key,
      vault: g.kind === "vault",
    })),
  );

/** The one rule from counts to states: each route's state from its
 *  transactions, each flow's touch from the signals plus the routes used.
 *  The overview and the whole map under a sheet both come through here. */
export function morphoRailStates(
  groups: readonly MorphoRailGroup[],
  counts: Record<string, number>,
  signals: ReadonlySet<string>,
  facts: MorphoRailFacts,
  gap: RailGap | null,
): { whole: RailWholeModel; signals: Set<string> } {
  const family = morphoRailFamily(groups);
  const all = new Set(signals);
  const routes: RailWholeModel["routes"] = {};
  for (const id of morphoRailRouteIds(groups)) {
    const n = counts[id] ?? 0;
    const state = railDecide(family, id.split(":")[0], n, facts).state;
    routes[id] = { state, zap: 0, direct: n };
    if (state === "used") all.add(id);
  }
  const lanes: RailWholeModel["lanes"] = {};
  for (const l of laneSpecs(groups))
    lanes[l.key] = {
      // A vault's flows are not counted where its routes are not.
      touched: gap || (l.vault && !facts.vaultsServed) ? null : railLaneTouchedBy(family, l.id, all, l.group),
    };
  return { whole: { routes, lanes, gap, tx: null }, signals: all };
}

const where = (groups: readonly MorphoRailGroup[], kind: MorphoRouteKind, key: string | null): string => {
  const g = groups.find((x) => x.key === key);
  const m = g?.kind === "market" ? g : null;
  const v = g?.kind === "vault" ? g : null;
  switch (kind) {
    case "supply":
      return `the ${m?.loanSymbol ?? ""} supply in ${m?.title ?? ""}`;
    case "borrow":
      return `the ${m?.loanSymbol ?? ""} debt in ${m?.title ?? ""}`;
    case "collateral":
      return `the ${m?.collateralSymbol ?? ""} collateral in ${m?.title ?? ""}`;
    case "settle":
      return `the settlement in ${m?.title ?? ""}`;
    case "deposit":
    case "withdraw":
      return `the ${v?.name ?? ""} vault`;
    case "transfers":
      return "other addresses";
    case "as-liquidator":
      return "other accounts’ liquidations";
    default:
      return "flash loans";
  }
};

function laneModels(
  groups: readonly MorphoRailGroup[],
  routes: Record<string, RailRoute>,
  signals: Set<string>,
  states: RailWholeModel,
  gap: RailGap | null,
  partial: { read: number } | null,
  one: boolean,
  facts: MorphoRailFacts,
  copy: MorphoRailCopy,
): Record<string, RailLaneModel> {
  const out: Record<string, Omit<RailLaneModel, "faded">> = {};
  const n = (id: string) => routes[id]?.txs.length ?? 0;
  const who = one ? "This transaction" : "This address";
  const none = (full: string) =>
    partial && !one ? full.replace(/\.$/, ` in the newest ${railTxWords(partial.read)} read.`) : full;
  const add = (key: string, id: string, note: string, part: string, amounts: RailFlow[] = []) => {
    out[key] = { id, touched: states.lanes[key]?.touched ?? null, note, part, amounts };
  };
  const moved = (id: string, sym: string, on: string) =>
    n(id) > 0
      ? one
        ? `${who} moved ${sym} on its ${on}.`
        : `${who} moved ${sym} on its ${on} on ${railTxWords(n(id))}.`
      : none(`${who} made no ${sym} ${on} change.`);
  for (const g of groups.filter(morphoGroupDrawn)) {
    const k = g.key;
    const lane = (id: string, note: string, part: string) => add(`${id}:${k}`, id, note, part);
    if (g.kind === "vault") {
      const blind = !facts.vaultsServed;
      const part = (id: string, verb: string) =>
        blind
          ? RAIL_NOT_COUNTED_LINE
          : n(id) > 0
            ? `${who} ${verb} ${g.assetSymbol}.`
            : none(`${who} ${verb} no ${g.assetSymbol}.`);
      lane(
        "deposited",
        `Depositors’ ${g.assetSymbol} goes into the vault, which mints its shares.`,
        part(`deposit:${k}`, "deposited"),
      );
      lane(
        "withdrawn",
        `The vault burns the shares and pays out their ${g.assetSymbol}.`,
        part(`withdraw:${k}`, "withdrew"),
      );
      lane(
        "allocated",
        copy.allocated(g.assetSymbol),
        blind
          ? RAIL_NOT_COUNTED_LINE
          : n(`deposit:${k}`) + n(`withdraw:${k}`) > 0
            ? `${who} moved ${g.assetSymbol} through the vault.`
            : none(`${who} moved no ${g.assetSymbol} through the vault.`),
      );
      continue;
    }
    const loan = g.loanSymbol;
    const own = n(`borrow:${k}`);
    const debtWords = [
      own > 0 ? (one ? `${who} borrowed ${loan}.` : `${who} borrowed ${loan} on ${railTxWords(own)}.`) : null,
      signals.has(`debt:${k}`) ? `A delegate borrowed ${loan} on this address’s position.` : null,
    ].filter((x): x is string => x != null);
    const debt = debtWords.length ? debtWords.join(" ") : none(`${who} had no ${loan} debt here.`);
    const liq = signals.has(`liquidated:${k}`);
    const bonus = morphoLiquidationBonus(g.lltv);
    lane("lent-out", `What lenders supply, the market lends to its borrowers.`, moved(`supply:${k}`, loan, "supply"));
    lane("borrowed", `Borrowers take their ${loan} from the market, against collateral.`, debt);
    const earned = [
      n(`supply:${k}`) > 0 ? `supplied ${loan}` : null,
      own > 0 || signals.has(`debt:${k}`) ? `had ${loan} debt` : null,
    ].filter((x): x is string => x != null);
    lane(
      "interest",
      `Borrowers’ interest goes to the ${loan} lenders, less the market’s fee where it has one.`,
      earned.length
        ? `${who} ${railListWords(earned)} here.`
        : none(`${who} neither supplied nor borrowed ${loan} here.`),
    );
    lane(
      "bad-debt",
      `Debt a liquidation leaves once a borrower has no collateral left is written off, and the market’s lenders bear it.`,
      signals.has(`bad-debt:${k}`)
        ? `${who} had ${loan} debt written off as bad debt.`
        : none(`${who} had no ${loan} debt written off.`),
    );
    lane(
      "seized",
      `A liquidator repays part of a borrower’s debt and takes collateral worth that much${
        bonus > 0 ? `, with a ${morphoPercent(bonus)} bonus at this market’s LLTV` : ", with a bonus"
      }.`,
      liq
        ? `${who} had a liquidation take ${g.collateralSymbol}.`
        : none(`${who} had no liquidation take ${g.collateralSymbol}.`),
    );
    lane(
      "repaid",
      `What the liquidator repays goes back to the market.`,
      liq ? `${who} had a liquidation repay ${loan} debt.` : none(`${who} had no liquidation repay ${loan} debt.`),
    );
  }
  if (gap) for (const l of Object.values(out)) Object.assign(l, { part: railGapLine(gap), amounts: [] });
  return Object.fromEntries(
    Object.entries(out).map(([k, l]) => [k, { ...l, faded: one ? l.touched === false : false }]),
  );
}

function stationModels(groups: readonly MorphoRailGroup[], copy: MorphoRailCopy): Record<string, RailStationModel> {
  const s: Record<string, RailStationModel> = {};
  const add = (key: string, id: string, name: string, blurb: string) => {
    s[key] = { id, name, blurb };
  };
  add("transfers", "transfers", "Other addresses", "Vault shares sent to and received from other addresses.");
  add("as-liquidator", "as-liquidator", "As liquidator", "This address liquidating other borrowers, in any market.");
  add("flash-loans", "flash-loans", "Flash loans", copy.flashLoans);
  for (const g of groups.filter(morphoGroupDrawn)) {
    const k = g.key;
    if (g.kind === "vault") {
      add(
        `deposits:${k}`,
        "deposits",
        `${g.assetSymbol} deposits`,
        `${g.assetSymbol} deposited into the ${g.name} vault.`,
      );
      add(
        `withdrawals:${k}`,
        "withdrawals",
        `${g.assetSymbol} withdrawals`,
        `${g.assetSymbol} withdrawn from the ${g.name} vault.`,
      );
      add(`vault:${k}`, "vault", g.name, copy.vault(g));
      continue;
    }
    add(
      `supply:${k}`,
      "supply",
      `${g.loanSymbol} supply`,
      `Every lender’s ${g.loanSymbol} in the ${g.title} market. It earns the interest borrowers pay.`,
    );
    add(
      `debt:${k}`,
      "debt",
      `${g.loanSymbol} debt`,
      `Every borrower’s ${g.loanSymbol} debt in the ${g.title} market, which pays interest.`,
    );
    add(
      `collateral:${k}`,
      "collateral",
      `${g.collateralSymbol} collateral`,
      `Every borrower’s ${g.collateralSymbol} in the ${g.title} market. It earns nothing; a borrower whose debt passes the ${morphoPercent(g.lltv)} LLTV can be liquidated.`,
    );
    if (g.settle)
      add(`settled:${k}`, "settled", "Settled to collateral", "A lender’s supply the market settled into collateral.");
    add(`market:${k}`, "market", `${g.title} market`, copy.market(morphoPercent(g.lltv)));
    add(
      `liquidators:${k}`,
      "liquidators",
      "Liquidators",
      `Anyone may liquidate a borrower whose debt passes the ${morphoPercent(g.lltv)} LLTV.`,
    );
    if (g.delegates)
      add(
        `delegate:${k}`,
        "delegate",
        g.delegates.names.length === 1 ? `Delegate ${g.delegates.names[0]}` : `${g.delegates.names.length} delegates`,
        `Acted on this address’s ${g.title} position.`,
      );
  }
  return s;
}
