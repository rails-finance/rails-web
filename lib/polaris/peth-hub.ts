// How one address used Polaris, as a map with two hubs (ui-jobs 931): the
// address and the bonding curve. Built from the pETH account's answer (the
// same GET /api/polaris/peth/<address> the account page reads) and its map
// fill (lib/polaris/peth-map-fill.ts), on the Next server. Pure, and imports
// nothing through `@/`, so scripts/test loads it directly.
//
// THE BOXES. Every place the address dealt with (lib/shared/protocol-map/star.ts
// `mapPlaces`: the liquidity pools, the svpETH vault, other addresses, a CDP,
// an Earn Pool deposit or a Floor Loan) goes in the left column with the
// fill's amounts each way and its "now" line. The zap router sits between the
// address and the curve. The bonding curve is the right hub. Under it hang
// the curve's routes: the USDp and GOLDp PSMs, POLAR and the fee router.
//
// THE ZAPS THE LEDGER LEAVES OUT. A zap that moved no pETH-family token of the
// address (WETH into USDp, GOLDp or POLAR) is in the answer's `protocol_rows`,
// in no ledger figure. The zap router's box adds what the address paid and
// received on them; the curve's box adds their curve trades. Each figure's
// receipt says which rows it sums.
//
// THE CURVE'S FIGURES are the zap router's curve trades matched to this
// address's zaps by log order (rails-server `zapRouteEvents`), each way, and
// their fee: from the answer's move groups where it sends them (every ledger
// row), else from the rows read, plus the protocol rows'. The PSM and POLAR
// boxes read the rows' `zap_psm` and `zap_conversions`, over the rows read and
// the protocol rows; past the first read the box says it counts the newest.
//
// THE LINKS. Each box's "tx →" opens the pETH account's timeline filtered to
// its transactions: a place's by its edges (`?map=`), a hub box's by its
// edges and its transactions' hashes (`?txs=`), which the account page lists
// with the protocol rows (lib/polaris/peth-ledger.ts `pethListedRows`).

import type { PethLedgerRow, PethLedgerLine, PolarisPethResponse } from "../sources/api/polaris-peth";
import type { MapAmount, MapFill, MapLine, MapReceipt } from "../shared/protocol-map/types";
import { MAP_HOLDER } from "../shared/protocol-map/types";
import { mapPlaces, type MapPlace } from "../shared/protocol-map/star";
import type { HubBox, HubFlow, HubLink, HubModel } from "../shared/protocol-map/two-hub";
import { PM, pmEdge, POLARIS_MAP_LAYOUT } from "./peth-map-layout";
import type { PethMapContext, PethMapToken } from "./peth-map-fill";

const ZERO = BigInt(0);
const big = (raw: string | null | undefined): bigint =>
  raw == null || raw === "" ? ZERO : BigInt(raw.split(".")[0] || "0");
const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;
const VIA = "GET /api/polaris/peth/<address>";

/** The hub map's box ids beyond the layout's. */
export const HUB = {
  holder: MAP_HOLDER,
  zap: PM.zap,
  curve: PM.curve,
  fee: PM.fee,
  psmUsdp: "polaris:psm-usdp",
  psmGoldp: "polaris:psm-goldp",
  polar: "polaris:polar",
} as const;

/** The query param that filters the account's timeline to transactions by
 *  hash: `?txs=<hash>,<hash>`. */
export const TXS_PARAM = "txs";

/** The hashes a `?txs=` value names, lower-cased, once each. */
export function txsFromParam(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const h of raw.split(",")) {
    const x = h.trim().toLowerCase();
    if (/^0x[0-9a-f]{64}$/.test(x) && !out.includes(x)) out.push(x);
  }
  return out;
}

export interface PethHubContext {
  map: PethMapContext;
  /** The account timeline filtered to edges and to transactions. */
  filterHref: (edges: string[], txs: string[]) => string;
  /** The account timeline, unfiltered. */
  allHref: string;
  /** The head reads' receipts: the curve's spot and floor, a token held. */
  spot: (block: string | null) => MapReceipt;
  floor: (block: string | null) => MapReceipt;
  held: (symbol: string, token: string, block: string | null) => MapReceipt;
}

const amount = (t: PethMapToken, raw: bigint, receipt?: MapReceipt): MapAmount => ({
  asset: t.symbol,
  ...(t.address ? { address: t.address } : {}),
  raw: raw.toString(),
  decimals: 18,
  ...(receipt ? { receipt } : {}),
});

const link = (
  title: string,
  count: number,
  edges: string[],
  txs: string[],
  ctx: PethHubContext,
  newest: boolean,
): HubLink | null => {
  if (count === 0) return null;
  const n = count.toLocaleString("en-US");
  const words = newest ? `${n} newest tx` : `${n} tx`;
  return {
    text: `${words} →`,
    label: `${words}: show ${count === 1 ? "the transaction" : `the ${plural(count, "transaction")}`} with the ${title} in the timeline`,
    href: ctx.filterHref(edges, txs),
    edges,
    txs,
  };
};

/** A token by its address or its line name, from the context. */
function tokenOf(t: string, ctx: PethMapContext): PethMapToken {
  const x = t.toLowerCase();
  if (x === "peth" || x === ctx.peth.address) return ctx.peth;
  if (x === "fpeth" || x === ctx.fpeth.address) return ctx.fpeth;
  if (x === "vpeth" || x === ctx.vpeth.address) return ctx.vpeth;
  if (x === "svpeth" || x === ctx.svpeth.address) return ctx.svpeth;
  if (x === ctx.weth.address) return ctx.weth;
  if (/^0x0{40}$|^0xe{40}$/.test(x)) return { symbol: "ETH" };
  return ctx.others[x] ?? { symbol: `${x.slice(0, 6)}…${x.slice(-4)}`, address: x };
}

/** Amounts summed by asset with the rows behind each. */
class Sums {
  private m = new Map<string, { t: PethMapToken; raw: bigint; rows: Set<string> }>();
  add(t: PethMapToken, raw: bigint, row: string) {
    if (raw <= ZERO) return;
    const k = t.address ?? t.symbol;
    const hit = this.m.get(k) ?? { t, raw: ZERO, rows: new Set<string>() };
    hit.raw += raw;
    hit.rows.add(row);
    this.m.set(k, hit);
  }
  get size() {
    return this.m.size;
  }
  list() {
    return [...this.m.values()];
  }
}

/** Every line of the protocol rows at the zap router, each way. */
function protocolZapLegs(rows: PethLedgerRow[], ctx: PethMapContext) {
  const to = new Sums();
  const from = new Sums();
  for (const r of rows)
    for (const l of r.lines as PethLedgerLine[]) {
      if (l.counterparty_role !== "zap_router" || l.effect === "change") continue;
      (l.direction === "in" ? to : from).add(tokenOf(l.token, ctx), big(l.amount_raw), r.tx_hash);
    }
  return { to, from };
}

/** A place's amounts one way with the protocol rows' added: an asset on
 *  both takes one receipt naming both, its rows the sum. */
function mergeFlow(base: MapAmount[], extra: Sums, words: string, block: string | null, baseRows: number): MapAmount[] {
  const out = base.map((a) => ({ ...a }));
  for (const e of extra.list()) {
    const key = e.t.address ?? e.t.symbol;
    const i = out.findIndex((a) => (a.address ?? a.asset) === key);
    const rows = e.rows.size;
    const leftOut = `this address’s zaps into or out of USDp, GOLDp or POLAR, which the pETH ledger leaves out`;
    if (i < 0) {
      out.push(
        amount(e.t, e.raw, {
          summary: `Zap router, ${words} — the ${e.t.symbol} on ${leftOut}, from their MultiSwap events, summed over ${plural(rows, "transaction")}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${VIA} · protocol_rows · MultiSwap · amountIn or amountOut`,
          formula: "Σ MultiSwap amount over these transactions",
          rows,
          ...(block ? { source: { block } } : {}),
        }),
      );
      continue;
    }
    const a = out[i];
    const total = big(a.raw) + e.raw;
    const all = baseRows + rows;
    out[i] = amount(e.t, total, {
      summary: `Zap router, ${words} — the ${e.t.symbol} on this address’s pETH ledger zaps and on ${leftOut}, summed over ${plural(all, "transaction")}.`,
      kind: "chain-derived",
      pclass: "indexed",
      via: `${VIA} · rows, moves and protocol_rows · Transfer.value or MultiSwap amounts`,
      formula: "Σ amount over these transactions",
      rows: all,
      ...(block ? { source: { block } } : {}),
    });
  }
  return out;
}

/** The zap router's curve trade figures, their event fields and words. */
const CURVE_FIGURES = {
  reserveIn: { peth: false, field: "BcTokensBought · reserveIn", words: "the WETH paid into the curve’s reserve" },
  bcTokenOut: { peth: true, field: "BcTokensBought · bcTokenOut", words: "the pETH the curve minted" },
  bcTokenIn: { peth: true, field: "BcTokensSold · bcTokenIn", words: "the pETH paid in, the fee included" },
  reserveOut: { peth: false, field: "BcTokensSold · reserveOut", words: "the WETH paid out of the curve’s reserve" },
  fee: {
    peth: true,
    field: "BcTokensBought · feeAmount or BcTokensSold · feeAmount",
    words: "the fees, paid to the fee router",
  },
} as const;
type CurveFigure = keyof typeof CURVE_FIGURES;
const ROW_FIELD: Record<CurveFigure, keyof PethLedgerRow> = {
  reserveIn: "zap_curve_reserve_in_raw",
  bcTokenOut: "zap_curve_bc_token_out_raw",
  bcTokenIn: "zap_curve_bc_token_in_raw",
  reserveOut: "zap_curve_reserve_out_raw",
  fee: "zap_curve_fee_raw",
};
const MATCHED = "the zap router’s curve trades in this address’s zaps (each trade matched to its zap by log order)";

/** The curve's figures: the moves' legs (every ledger row) or the rows
 *  read, plus the protocol rows', each with the rows that carry it. */
function curveSums(d: PolarisPethResponse, protocol: PethLedgerRow[]) {
  const s = new Map<CurveFigure, { raw: bigint; rows: number }>();
  const add = (k: CurveFigure, raw: bigint, rows: number) => {
    if (raw <= ZERO) return;
    const hit = s.get(k) ?? { raw: ZERO, rows: 0 };
    s.set(k, { raw: hit.raw + raw, rows: hit.rows + rows });
  };
  const groups = d.moves?.groups ?? null;
  const fromMoves =
    groups != null &&
    groups.some((g) => g.legs.some((l) => l.measure === "zap_curve" || l.measure === "zap_curve_fee"));
  if (fromMoves) {
    for (const g of groups!)
      for (const l of g.legs) {
        if (l.measure === "zap_curve_fee") add("fee", big(l.raw), g.rows);
        if (l.measure !== "zap_curve") continue;
        const peth = l.token === "peth";
        add(
          l.dir === "out" ? (peth ? "bcTokenIn" : "reserveIn") : peth ? "bcTokenOut" : "reserveOut",
          big(l.raw),
          g.rows,
        );
      }
  } else
    for (const r of d.rows ?? [])
      for (const k of Object.keys(ROW_FIELD) as CurveFigure[]) add(k, big(r[ROW_FIELD[k]] as string | undefined), 1);
  for (const r of protocol)
    for (const k of Object.keys(ROW_FIELD) as CurveFigure[]) add(k, big(r[ROW_FIELD[k]] as string | undefined), 1);
  const served = fromMoves || [...(d.rows ?? []), ...protocol].some((r) => r.zap_curve_reserve_in_raw !== undefined);
  return { get: (k: CurveFigure) => s.get(k) ?? { raw: ZERO, rows: 0 }, served };
}

const isTx = (h: string) => /^0x[0-9a-f]{64}$/.test(h);

export function buildPethHub(d: PolarisPethResponse, fill: MapFill, ctx: PethHubContext): HubModel {
  const m = ctx.map;
  const protocol = (d.protocol_rows ?? []).filter((r) => isTx(r.tx_hash));
  const rows = d.rows ?? [];
  const ledgerBlock = d.moves?.block ?? d.ledger?.scanned_to_block ?? null;
  const headBlock = d.head?.block ?? null;
  const partial = (d.total_rows ?? rows.length) > rows.length;
  const places = mapPlaces(POLARIS_MAP_LAYOUT, fill, false);
  const node = (id: string) => POLARIS_MAP_LAYOUT.nodes.find((n) => n.id === id);
  const newest = fill.counted.rows < fill.counted.total && fill.totals !== "ledger";

  const placeBox = (p: MapPlace): HubBox => {
    const n = node(p.id)!;
    return {
      id: p.id,
      title: n.title,
      blurb: n.blurb,
      flows: [
        { words: "to this address", amounts: p.toHolder },
        { words: "from this address", amounts: p.fromHolder },
      ],
      lines: fill.nodes[p.id]?.lines ?? [],
      nowLabel: n.nowLabel,
      tx: link(n.title, p.rows, p.edges, [], ctx, newest),
      toHub: p.inward,
      fromHub: p.outward,
    };
  };
  const hubIds = new Set<string>([PM.zap, PM.curve, PM.fee, PM.eth]);
  const own = places.filter((p) => !hubIds.has(p.id));

  // The zap router: the fill's box, with the protocol rows' amounts added.
  const zapPlace = places.find((p) => p.id === PM.zap);
  const legs = protocolZapLegs(protocol, m);
  const protocolHashes = protocol.map((r) => r.tx_hash);
  let zap: HubBox | null = null;
  if (zapPlace || protocol.length > 0) {
    const baseRows = zapPlace?.rows ?? 0;
    const edges = zapPlace?.edges ?? [];
    zap = {
      id: PM.zap,
      title: node(PM.zap)!.title,
      blurb: node(PM.zap)!.blurb,
      flows: [
        {
          words: "from this address",
          amounts: mergeFlow(zapPlace?.fromHolder ?? [], legs.from, "from this address", ledgerBlock, baseRows),
        },
        {
          words: "to this address",
          amounts: mergeFlow(zapPlace?.toHolder ?? [], legs.to, "to this address", ledgerBlock, baseRows),
        },
      ],
      lines: [],
      tx: link("Zap router", baseRows + protocol.length, edges, protocolHashes, ctx, newest),
      toHub: true,
      fromHub: true,
    };
  }

  // The bonding curve: the zap router's trades each way, the fee, spot and floor.
  const cs = curveSums(d, protocol);
  const curveReceipt = (k: CurveFigure, words: string): MapAmount => {
    const f = CURVE_FIGURES[k];
    const { raw, rows: n } = cs.get(k);
    return amount(f.peth ? m.peth : m.weth, raw, {
      summary: `Bonding curve, ${words} — ${f.words}, on ${MATCHED}, summed over ${plural(n, "transaction")}.`,
      kind: "chain-derived",
      pclass: "indexed",
      via: `${VIA} · ${f.field}`,
      formula: `Σ ${f.field.split(" or ")[0].replace(" · ", ".")} over these transactions`,
      rows: n,
      ...(ledgerBlock ? { source: { block: ledgerBlock } } : {}),
    });
  };
  const curvePlace = places.find((p) => p.id === PM.curve);
  const curveHashes = protocol
    .filter((r) => big(r.zap_curve_reserve_in_raw) + big(r.zap_curve_bc_token_in_raw) > ZERO)
    .map((r) => r.tx_hash);
  const flow = (words: string, ks: CurveFigure[]): HubFlow => ({
    words,
    amounts: ks.filter((k) => cs.get(k).raw > ZERO).map((k) => curveReceipt(k, words)),
  });
  let curve: HubModel["curve"] = null;
  if ((cs.served && (cs.get("reserveIn").raw > ZERO || cs.get("bcTokenIn").raw > ZERO)) || curvePlace) {
    const spotRaw = d.prices?.spot_raw ?? null;
    const floorRaw = d.prices?.floor_raw ?? null;
    const eth: PethMapToken = { symbol: "ETH" };
    curve = {
      id: PM.curve,
      title: node(PM.curve)!.title,
      blurb: node(PM.curve)!.blurb,
      flows: [
        flow("from the zap router, into its reserve", ["reserveIn"]),
        flow("to the zap router, minted", ["bcTokenOut"]),
        flow("from the zap router, sold back", ["bcTokenIn"]),
        flow("to the zap router, out of its reserve", ["reserveOut"]),
        flow("fees to the fee router", ["fee"]),
        { words: "to this address, traded direct", amounts: curvePlace?.toHolder ?? [] },
        { words: "from this address, traded direct", amounts: curvePlace?.fromHolder ?? [] },
      ],
      lines: [],
      tx: link(
        "Bonding curve",
        (curvePlace?.rows ?? 0) + curveHashes.length,
        curvePlace?.edges ?? [],
        curveHashes,
        ctx,
        newest,
      ),
      toHub: true,
      fromHub: true,
      spot: spotRaw != null ? amount(eth, big(spotRaw), ctx.spot(headBlock)) : null,
      floor: floorRaw != null ? amount(eth, big(floorRaw), ctx.floor(headBlock)) : null,
    };
  }

  // The curve's routes, from the rows read and the protocol rows.
  const all = [...rows, ...protocol];
  const routes: HubBox[] = [];
  const newestNote: MapLine[] = partial
    ? [{ label: "note", amounts: [], text: `Over the newest ${plural(rows.length, "ledger transaction")} read.` }]
    : [];
  for (const [market, id] of [
    ["usdp", HUB.psmUsdp],
    ["goldp", HUB.psmGoldp],
  ] as const) {
    const stable = tokenOf(
      Object.keys(m.others).find((a) => m.others[a].symbol === m.marketSymbol[market]) ?? market,
      m,
    );
    const s = {
      mintedColl: new Sums(),
      mintedStable: new Sums(),
      redeemedStable: new Sums(),
      redeemedColl: new Sums(),
    };
    for (const r of all)
      for (const p of r.zap_psm ?? []) {
        if (p.market !== market) continue;
        if (p.kind === "minted") {
          s.mintedColl.add(m.peth, big(p.coll_raw), r.tx_hash);
          s.mintedStable.add(stable, big(p.stables_raw), r.tx_hash);
        } else {
          s.redeemedStable.add(stable, big(p.stables_raw), r.tx_hash);
          s.redeemedColl.add(m.peth, big(p.coll_raw), r.tx_hash);
        }
      }
    const hashes = [...new Set([s.mintedColl, s.redeemedColl].flatMap((x) => x.list().flatMap((e) => [...e.rows])))];
    if (hashes.length === 0) continue;
    const sym = stable.symbol;
    const psmFlow = (words: string, x: Sums, field: string, what: string): HubFlow => ({
      words,
      amounts: x.list().map((e) =>
        amount(e.t, e.raw, {
          summary: `${sym} PSM, ${words} — ${what}, on the zap router’s PSM legs in this address’s zaps (matched by log order), summed over ${plural(e.rows.size, "transaction")}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${VIA} · zap_psm · ${field}`,
          formula: `Σ ${field.replace(" · ", ".")} over these transactions`,
          rows: e.rows.size,
          ...(ledgerBlock ? { source: { block: ledgerBlock } } : {}),
        }),
      ),
    });
    routes.push({
      id,
      title: `${sym} PSM`,
      blurb: `mints ${sym} against pETH paid in, and redeems ${sym} for pETH`,
      flows: [
        psmFlow("pETH in", s.mintedColl, "Minted · coll", "the pETH paid into the PSM"),
        psmFlow(`${sym} minted`, s.mintedStable, "Minted · stables", `the ${sym} minted`),
        psmFlow(`${sym} redeemed`, s.redeemedStable, "Redeemed · stables", `the ${sym} paid in`),
        psmFlow("pETH out", s.redeemedColl, "Redeemed · coll", "the pETH paid out"),
      ],
      lines: newestNote,
      tx: link(`${sym} PSM`, hashes.length, [], hashes, ctx, false),
      toHub: false,
      fromHub: true,
    });
  }

  // POLAR: zaps into or out of it, and the zap router's conversions.
  const polarAddr = Object.keys(m.others).find((a) => m.others[a].symbol === "POLAR");
  const burnt = new Sums();
  const polarTo = new Sums();
  const polarFrom = new Sums();
  for (const r of all) {
    for (const c of r.zap_conversions ?? []) burnt.add(m.peth, big(c.burnt_raw), r.tx_hash);
    if (!polarAddr) continue;
    for (const l of r.lines) {
      if (l.token.toLowerCase() !== polarAddr || l.counterparty_role !== "zap_router" || l.effect === "change")
        continue;
      (l.direction === "in" ? polarTo : polarFrom).add(m.others[polarAddr], big(l.amount_raw), r.tx_hash);
    }
  }
  const polarHashes = [...new Set([burnt, polarTo, polarFrom].flatMap((x) => x.list().flatMap((e) => [...e.rows])))];
  if (polarHashes.length > 0) {
    const polarFlow = (words: string, x: Sums, via: string, what: string, formula: string): HubFlow => ({
      words,
      amounts: x.list().map((e) =>
        amount(e.t, e.raw, {
          summary: `POLAR, ${words} — ${what}, summed over ${plural(e.rows.size, "transaction")}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${VIA} · ${via}`,
          formula,
          rows: e.rows.size,
          ...(ledgerBlock ? { source: { block: ledgerBlock } } : {}),
        }),
      ),
    });
    routes.push({
      id: HUB.polar,
      title: "POLAR",
      blurb: "the share system’s token; the zap router converts pETH into it through the fee router",
      flows: [
        polarFlow(
          "pETH converted",
          burnt,
          "zap_conversions · FeeBurnAndRebuy · burntBcTokenAmount",
          "the pETH burnt on the zap router’s conversions into POLAR in this address’s zaps, the fee router’s fee pETH burnt beside it included",
          "Σ FeeBurnAndRebuy.burntBcTokenAmount over these transactions",
        ),
        polarFlow(
          "to this address",
          polarTo,
          "MultiSwap · amountOut",
          "the POLAR the zap router delivered to this address",
          "Σ MultiSwap.amountOut over these transactions",
        ),
        polarFlow(
          "from this address",
          polarFrom,
          "MultiSwap · amountIn",
          "the POLAR this address paid into its zaps",
          "Σ MultiSwap.amountIn over these transactions",
        ),
      ],
      lines: newestNote,
      tx: link("POLAR", polarHashes.length, [], polarHashes, ctx, false),
      toHub: false,
      fromHub: true,
    });
  }

  // The fee router: the curve's fees on those trades.
  const fee = cs.get("fee");
  const feeEdge = pmEdge(PM.curve, PM.fee);
  const feeEdgeFill = fill.edges[feeEdge];
  const feeHashes = protocol.filter((r) => big(r.zap_curve_fee_raw) > ZERO).map((r) => r.tx_hash);
  if (fee.raw > ZERO || feeEdgeFill) {
    const feeNode = node(PM.fee)!;
    routes.push({
      id: PM.fee,
      title: feeNode.title,
      blurb: feeNode.blurb,
      flows: [
        {
          words: "fees from the curve",
          amounts: fee.raw > ZERO ? [curveReceipt("fee", "fees to the fee router")] : (feeEdgeFill?.amounts ?? []),
        },
      ],
      lines: fill.nodes[PM.fee]?.lines ?? [],
      // The fees are on the curve's trades: its transactions.
      tx: curve?.tx
        ? { ...curve.tx, label: curve.tx.label.replace("with the Bonding curve", "with the Fee router") }
        : link(
            feeNode.title,
            (feeEdgeFill?.rowCount ?? 0) + feeHashes.length,
            feeEdgeFill ? [feeEdge] : [],
            feeHashes,
            ctx,
            newest,
          ),
      toHub: false,
      fromHub: true,
    });
  }

  // The address: what it holds now, and its USDp, GOLDp and POLAR.
  const tokens: MapAmount[] = [];
  for (const k of ["usdp", "goldp", "polar"] as const) {
    const w = d.rollup?.wallet_tokens?.[k];
    if (!w?.raw || !w.token || big(w.raw) <= ZERO) continue;
    const t = tokenOf(w.token, m);
    tokens.push(amount(t, big(w.raw), ctx.held(t.symbol, w.token, w.block ?? headBlock)));
  }
  const holderNode = node(MAP_HOLDER)!;
  return {
    holder: {
      now: fill.nodes[MAP_HOLDER]?.lines ?? [],
      nowLabel: holderNode.nowLabel ?? "now",
      tokens,
      total: fill.counted.total + protocol.length,
      allHref: ctx.allHref,
    },
    places: own.map(placeBox),
    zap,
    curve,
    routes,
    partial,
  };
}
