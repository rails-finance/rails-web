// How one address used Polaris, as a route diagram (ui-jobs 931; drawn by
// lib/shared/protocol-map/two-hub.ts). Built from the pETH account's answer
// (the same GET /api/polaris/peth/<address> the account page reads) and its
// map fill (lib/polaris/peth-map-fill.ts), on the Next server. Pure, and
// imports nothing through `@/`, so scripts/test loads it directly.
//
// THE BOXES, by side. Other addresses above. Other protocols to the left: the
// liquidity pools, one box per pool where every row is read and each pool
// line names its pool, else one box. Polaris to the right: the zap router,
// the bonding curve with the fee router beside it, the USDp and GOLDp PSMs
// and POLAR, then the Polaris places the address used directly (the svpETH
// vault, a CDP, an Earn Pool deposit, a Floor Loan, the splitter, Morpho
// Blue). Each box is a name and one figure; opened, the fill's lines.
//
// THE ZAPS THE LEDGER LEAVES OUT. A zap that moved no pETH-family token of the
// address (WETH into USDp, GOLDp or POLAR) is in the answer's `protocol_rows`,
// in no ledger figure. The leg between the address and the zap router adds
// what the address paid and received on them; the curve's leg adds their
// curve trades.
//
// THE CURVE'S FIGURES are the zap router's curve trades matched to this
// address's zaps by log order (rails-server `zapRouteEvents`), each way, and
// their fee: from the answer's move groups where it sends them (every ledger
// row), else from the rows read, plus the protocol rows'. The PSM and POLAR
// legs read the rows' `zap_psm` and `zap_conversions`, over the rows read and
// the protocol rows; past the first read their links say "newest".
//
// THE LINKS. Each leg's and box's "tx" link opens the pETH account's
// timeline filtered to its transactions: by its edges (`?map=`) and, for the
// transactions the edges do not hold (the protocol rows, a PSM's, POLAR's, a
// pool's), by a box key (`?box=`) that the account page resolves from its
// answer with `pethBoxTxs`, so no hash rides the URL.

import type { PethLedgerRow, PethLedgerLine, PolarisPethResponse } from "../sources/api/polaris-peth";
import type { MapAmount, MapFill, MapLine, MapReceipt } from "../shared/protocol-map/types";
import { MAP_HOLDER } from "../shared/protocol-map/types";
import { mapEdgeBox, mapPlaces, mapRowsOn, type MapPlace } from "../shared/protocol-map/star";
import type { HubLeg, HubLegSide, HubLink, HubModel, HubNode } from "../shared/protocol-map/two-hub";
import { PM, pmEdge, POLARIS_MAP_LAYOUT } from "./peth-map-layout";
import { pethMapPlaces, type PethMapContext, type PethMapToken } from "./peth-map-fill";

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

/** The query param that filters the account's timeline to a map box's
 *  transactions: `?box=<key>` (`pethBoxTxs`). */
export const BOX_PARAM = "box";

/** A box key: "zap", "curve", "psm-usdp", "psm-goldp", "polar", or
 *  "pool:<venue column>". */
const BOX_KEY = /^(zap|curve|psm-usdp|psm-goldp|polar|pool:venue_[a-z0-9_]+)$/;

/** The box key a `?box=` value names, or null. */
export const boxFromParam = (raw: string | null | undefined): string | null =>
  raw != null && BOX_KEY.test(raw) ? raw : null;

const isTx = (h: string) => /^0x[0-9a-f]{64}$/.test(h);

/** The transactions a box key names, from an answer's rows read and its
 *  protocol rows, lower-cased, once each, in the answer's order. The map page
 *  and the account page both read them here, so a link and its filter agree.
 *  "zap": the protocol rows (every one a zap; the zap's ledger rows ride its
 *  edges). "curve": the protocol rows with a zap router curve trade. "psm-<m>":
 *  the rows with a zap router PSM leg in market m. "polar": the rows with a
 *  zap router conversion. "pool:<venue>": the ledger rows at that pool. */
export function pethBoxTxs(d: Pick<PolarisPethResponse, "rows" | "protocol_rows">, key: string): string[] {
  const rows = d.rows ?? [];
  const protocol = (d.protocol_rows ?? []).filter((r) => isTx(r.tx_hash.toLowerCase()));
  const hit = (rs: PethLedgerRow[], f: (r: PethLedgerRow) => boolean) =>
    rs.filter(f).map((r) => r.tx_hash.toLowerCase());
  const curve = (r: PethLedgerRow) => big(r.zap_curve_reserve_in_raw) + big(r.zap_curve_bc_token_in_raw) > ZERO;
  let out: string[] = [];
  if (key === "zap") out = hit(protocol, () => true);
  else if (key === "curve") out = hit(protocol, curve);
  else if (key === "psm-usdp" || key === "psm-goldp") {
    const m = key.slice(4);
    out = hit([...rows, ...protocol], (r) => (r.zap_psm ?? []).some((p) => p.market === m));
  } else if (key === "polar") out = hit([...rows, ...protocol], (r) => (r.zap_conversions ?? []).length > 0);
  else if (key.startsWith("pool:")) {
    const v = key.slice(5);
    out = hit(rows, (r) => pethMapPlaces(r).some((p) => p.kind === "venue" && p.place?.market === v));
  }
  return [...new Set(out)];
}

export interface PethHubContext {
  map: PethMapContext;
  /** The account timeline filtered to edges and to a box key's transactions. */
  filterHref: (edges: string[], box: string | null) => string;
  /** The account timeline, unfiltered. */
  allHref: string;
  /** The head reads' receipts: the curve's spot and floor, a token held. */
  spot: (block: string | null) => MapReceipt;
  floor: (block: string | null) => MapReceipt;
  held: (symbol: string, token: string, block: string | null) => MapReceipt;
  /** A CDP's, an Earn Pool deposit's and a Floor Loan's page. */
  placeHref: {
    cdp: (market: "usdp" | "goldp", id: string) => string;
    sp: (market: "usdp" | "goldp", id: string) => string;
    loan: (id: string) => string;
  };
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
  box: string | null,
  ctx: PethHubContext,
  newest: boolean,
): HubLink | null => {
  if (count === 0) return null;
  const n = count.toLocaleString("en-US");
  const words = newest ? `${n} newest tx` : `${n} tx`;
  return {
    text: words,
    label: `${words}: show ${count === 1 ? "the transaction" : `the ${plural(count, "transaction")}`} with ${title === "POLAR" ? "POLAR" : `the ${midSentence(title)}`} in the timeline`,
    href: ctx.filterHref(edges, box),
    edges,
    box,
  };
};

/** A box's title mid-sentence: a common noun lower-cased ("the bonding
 *  curve"), a name kept ("the USDp PSM", "POLAR", "the Curve pool"). */
const COMMON = new Set(["Bonding curve", "Fee router", "Zap router", "Liquidity pools", "Other addresses", "Splitter"]);
const midSentence = (title: string) => (COMMON.has(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title);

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
 *  both takes one receipt naming both, its rows the rows carrying the asset
 *  on each side. */
function mergeFlow(
  base: MapAmount[],
  extra: Sums,
  words: string,
  block: string | null,
  baseRows: (a: MapAmount) => number,
): MapAmount[] {
  const out = base.map((a) => ({ ...a }));
  for (const e of extra.list()) {
    const key = e.t.address ?? e.t.symbol;
    const i = out.findIndex((a) => (a.address ?? a.asset) === key);
    const rows = e.rows.size;
    const leftOut = `this address’s zaps into or out of USDp, GOLDp or POLAR, which the pETH ledger leaves out`;
    if (i < 0) {
      out.push(
        amount(e.t, e.raw, {
          summary: `Zap router, ${words} — the ${e.t.symbol} on ${leftOut}, summed over ${plural(rows, "transaction")}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${VIA} · MultiSwap · ${words === "from this address" ? "amountIn" : "amountOut"}`,
          formula: "Σ MultiSwap amount over these transactions",
          rows,
          ...(block ? { source: { block } } : {}),
        }),
      );
      continue;
    }
    const a = out[i];
    const total = big(a.raw) + e.raw;
    // The ledger rows carrying this asset, as its receipt counts them.
    const all = baseRows(a) + rows;
    out[i] = amount(e.t, total, {
      summary: `Zap router, ${words} — the ${e.t.symbol} on this address’s pETH ledger zaps and on ${leftOut}, summed over ${plural(all, "transaction")}.`,
      kind: "chain-derived",
      pclass: "indexed",
      via: `${VIA} · Transfer · value or MultiSwap · ${words === "from this address" ? "amountIn" : "amountOut"}`,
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

/** A side of a leg from Sums, each amount with its receipt. */
function sideOf(
  words: string,
  parts: { x: Sums; what: (sym: string) => string; via: string; formula: string }[],
  box: string,
  block: string | null,
): HubLegSide {
  const amounts: MapAmount[] = [];
  for (const p of parts)
    for (const e of p.x.list())
      amounts.push(
        amount(e.t, e.raw, {
          summary: `${box}, ${words} — ${p.what(e.t.symbol)}, summed over ${plural(e.rows.size, "transaction")}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${VIA} · ${p.via}`,
          formula: p.formula,
          rows: e.rows.size,
          ...(block ? { source: { block } } : {}),
        }),
      );
  return { words, amounts };
}

/** Words joined for a leg side that carries several kinds of amount. */
const joinWords = (xs: [boolean, string][], none: string) =>
  xs
    .filter(([on]) => on)
    .map(([, w]) => w)
    .join(", ") || none;

/** The first amount of a box's "now" line, for its closed figure. */
const nowFigure = (lines: MapLine[]): MapAmount | undefined => {
  const l = lines.find((x) => x.label === "now");
  const a = l?.amounts[0];
  return a && { ...a, ...((a.receipt ?? l?.receipt) ? { receipt: a.receipt ?? l!.receipt } : {}) };
};

export function buildPethHub(d: PolarisPethResponse, fill: MapFill, ctx: PethHubContext): HubModel {
  const m = ctx.map;
  const protocol = (d.protocol_rows ?? []).filter((r) => isTx(r.tx_hash));
  const rows = d.rows ?? [];
  const ledgerBlock = d.moves?.block ?? d.ledger?.scanned_to_block ?? null;
  const headBlock = d.head?.block ?? null;
  const partial = (d.total_rows ?? rows.length) > rows.length;
  const places = mapPlaces(POLARIS_MAP_LAYOUT, fill, false);
  const node = (id: string) => POLARIS_MAP_LAYOUT.nodes.find((n) => n.id === id)!;
  const newest = fill.counted.rows < fill.counted.total && fill.totals !== "ledger";
  const nodes: HubNode[] = [];
  const legs: HubLeg[] = [];
  const txText = (l: HubLink | null) => l?.text ?? "no tx";
  // Each ledger row's places, as the fill reads them (`pethMapPlaces`).
  const rowPlaces = rows.map((r) => ({ r, ps: pethMapPlaces(r) }));
  const hashesAt = (kind: string, market?: string) =>
    rowPlaces
      .filter(({ ps }) => ps.some((p) => p.kind === kind && (market == null || p.place?.market === market)))
      .map(({ r }) => r.tx_hash.toLowerCase());

  // ── This address ────────────────────────────────────────────────────────
  const holderNode = node(MAP_HOLDER);
  const total = fill.counted.total + protocol.length;
  const tokens: MapAmount[] = [];
  for (const k of ["usdp", "goldp", "polar"] as const) {
    const w = d.rollup?.wallet_tokens?.[k];
    if (!w?.raw || !w.token || big(w.raw) <= ZERO) continue;
    const t = tokenOf(w.token, m);
    tokens.push(amount(t, big(w.raw), ctx.held(t.symbol, w.token, w.block ?? headBlock)));
  }
  // The other tokens held join the first "now" line, each with its receipt.
  const holderNow = fill.nodes[MAP_HOLDER]?.lines ?? [];
  const firstNow = holderNow.findIndex((l) => l.label === "now");
  const holderLines: MapLine[] =
    tokens.length === 0
      ? holderNow
      : firstNow < 0
        ? [{ label: "now", amounts: tokens }, ...holderNow]
        : holderNow.map((l, i) => (i === firstNow ? { ...l, amounts: [...l.amounts, ...tokens] } : l));
  const allText = `All ${plural(total, "transaction")}`;
  nodes.push({
    id: MAP_HOLDER,
    title: "This address",
    tip: "",
    slot: "holder",
    figure: { text: `${total.toLocaleString("en-US")} tx` },
    detail: holderLines,
    nowLabel: holderNode.nowLabel,
    link: null,
    all: { text: allText, href: ctx.allHref },
  });

  // ── Places: other addresses above, other protocols left, the Polaris places
  //    at the bottom of the right column ─────────────────────────────────
  const placeLeg = (p: MapPlace, kind: HubLeg["kind"], outer: string, txs: string[]): HubLeg => ({
    id: outer,
    kind,
    inner: MAP_HOLDER,
    outer,
    in: { words: "to this address", amounts: p.toHolder },
    out: { words: "from this address", amounts: p.fromHolder },
    txs,
    link: link(node(p.id).title, p.rows, p.edges, null, ctx, newest),
  });
  const placeNode = (p: MapPlace, slot: HubNode["slot"], figure: HubNode["figure"]): HubNode => {
    const n = node(p.id);
    return {
      id: p.id,
      title: n.title,
      tip: n.blurb.charAt(0).toUpperCase() + n.blurb.slice(1) + ".",
      slot,
      figure,
      detail: fill.nodes[p.id]?.lines ?? [],
      nowLabel: n.nowLabel,
      link: link(n.title, p.rows, p.edges, null, ctx, newest),
    };
  };
  const others = places.find((p) => p.id === PM.outside);
  if (others) {
    const nd = placeNode(others, "top", {});
    nd.figure = { text: txText(nd.link) };
    nd.tip = "Wallets and contracts outside Polaris that sent this address pETH, fpETH or vpETH, or took them.";
    nodes.push(nd);
    legs.push(
      placeLeg(
        others,
        "top",
        others.id,
        rowPlaces.filter(({ ps }) => ps.some((p) => p.kind === "transfer")).map(({ r }) => r.tx_hash.toLowerCase()),
      ),
    );
  }
  const pools = places.find((p) => p.id === PM.pools);
  const otherProtocolLegs: string[] = [];
  if (pools) {
    // Split by pool where every row is read and each pool line names its
    // pool; the moves group pools by kind alone.
    const venueRows = rowPlaces.filter(({ ps }) => ps.some((p) => p.kind === "venue"));
    const venues = [
      ...new Set(venueRows.flatMap(({ ps }) => ps.filter((p) => p.kind === "venue").map((p) => p.place?.market ?? ""))),
    ];
    const splittable =
      !partial && venues.length > 1 && venues.every((v) => v !== "") && venueRows.every(({ r }) => r.places != null);
    if (splittable) {
      for (const v of venues) {
        const id = `polaris:pool:${v}`;
        const to = new Sums();
        const from = new Sums();
        const hashes: string[] = [];
        for (const { r, ps } of venueRows)
          for (const p of ps) {
            if (p.kind !== "venue" || p.place?.market !== v) continue;
            hashes.push(r.tx_hash.toLowerCase());
            for (const l of p.lines) {
              if (
                l.token.startsWith("lp_") ||
                l.effect === "change" ||
                l.effect === "eth_leg" ||
                l.effect === "swap_leg"
              )
                continue;
              (l.direction === "in" ? to : from).add(tokenOf(l.token, m), big(l.amount_raw), r.tx_hash);
            }
          }
        const label = m.venueLabel[v] ?? v;
        const lp = d.rollup?.lp?.find((x) => x.venue === v);
        const share =
          lp?.peth_share_raw != null
            ? amount(m.peth, big(lp.peth_share_raw), m.receipts.lp(v, lp.block ?? headBlock))
            : undefined;
        const uniq = pethBoxTxs(d, `pool:${v}`);
        const lk = link(label, uniq.length, [], `pool:${v}`, ctx, false);
        nodes.push({
          id,
          title: label,
          tip: POOL_TIP[v] ?? "A liquidity pool this address added to.",
          slot: "left",
          column: 0,
          figure: share ? { amount: share, words: "share" } : { text: txText(lk) },
          detail: share ? [{ label: "now", amounts: [share] }] : [],
          nowLabel: "its share of the pool’s pETH",
          link: lk,
        });
        const xfer = { via: "Transfer · value", formula: "Σ Transfer.value over these transactions" };
        legs.push({
          id,
          kind: "left",
          inner: MAP_HOLDER,
          outer: id,
          in: sideOf(
            "to this address",
            [{ x: to, what: (s) => `the ${s} the pool sent this address`, ...xfer }],
            label,
            ledgerBlock,
          ),
          out: sideOf(
            "from this address",
            [{ x: from, what: (s) => `the ${s} this address paid into the pool`, ...xfer }],
            label,
            ledgerBlock,
          ),
          // A Uniswap V2 pair takes both its tokens; the lane stores the
          // pETH-family side alone.
          ...(v.startsWith("venue_univ2_")
            ? {
                note: `The other token paid into the pair is not shown: the ledger holds only pETH, fpETH, vpETH, svpETH and pool-share transfers.`,
              }
            : {}),
          txs: uniq,
          link: lk,
        });
        otherProtocolLegs.push(id);
      }
    } else {
      const share = nowFigure(fill.nodes[PM.pools]?.lines ?? []);
      const nd = placeNode(pools, "left", share ? { amount: share, words: "share" } : {});
      nd.column = 0;
      if (!share) nd.figure = { text: txText(nd.link) };
      nodes.push(nd);
      legs.push(placeLeg(pools, "left", pools.id, hashesAt("venue")));
      otherProtocolLegs.push(pools.id);
    }
  }

  // ── Polaris: the zap router, the curve, the fee router, the routes ──────
  const zapPlace = places.find((p) => p.id === PM.zap);
  const zapLegs = protocolZapLegs(protocol, m);
  const protocolHashes = protocol.map((r) => r.tx_hash.toLowerCase());
  const polarisLegs: string[] = [];
  if (zapPlace || protocol.length > 0) {
    const baseRows = zapPlace?.rows ?? 0;
    // The ledger rows carrying an asset one way at the zap router: its
    // receipt's count, else the rows on the zap's edges that way whose
    // amounts hold it (an amount whose receipt is its edge's carries none).
    const rowsCarrying = (toHolder: boolean) => (a: MapAmount) =>
      a.receipt?.rows ??
      mapRowsOn(
        fill,
        (zapPlace?.edges ?? []).filter((id) => {
          const e = POLARIS_MAP_LAYOUT.edges.find((x) => x.id === id);
          const box = e ? mapEdgeBox(e) : null;
          return (
            box?.toHolder === toHolder &&
            (fill.edges[id]?.amounts ?? []).some((x) => (x.address ?? x.asset) === (a.address ?? a.asset))
          );
        }),
      );
    const lk = link(
      "Zap router",
      baseRows + protocol.length,
      zapPlace?.edges ?? [],
      protocol.length > 0 ? "zap" : null,
      ctx,
      newest,
    );
    nodes.push({
      id: PM.zap,
      title: "Zap router",
      tip: "One-click trades between ETH and Polaris tokens.",
      slot: "router",
      figure: { text: txText(lk) },
      detail: [],
      link: lk,
    });
    legs.push({
      id: PM.zap,
      kind: "mid",
      inner: MAP_HOLDER,
      outer: PM.zap,
      out: {
        words: "from this address",
        amounts: mergeFlow(
          zapPlace?.fromHolder ?? [],
          zapLegs.from,
          "from this address",
          ledgerBlock,
          rowsCarrying(false),
        ),
      },
      in: {
        words: "to this address",
        amounts: mergeFlow(zapPlace?.toHolder ?? [], zapLegs.to, "to this address", ledgerBlock, rowsCarrying(true)),
      },
      txs: [...hashesAt("zap"), ...protocolHashes],
      link: lk,
    });
    polarisLegs.push(PM.zap);
  }

  // The bonding curve: the zap router's trades each way, matched by log order.
  const cs = curveSums(d, protocol);
  const curveAmount = (k: CurveFigure, words: string): MapAmount => {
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
  const has = (k: CurveFigure) => cs.get(k).raw > ZERO;
  const curvePlace = places.find((p) => p.id === PM.curve);
  const curveHashes = pethBoxTxs(d, "curve");
  const curveRowHashes = rows
    .filter((r) => big(r.zap_curve_reserve_in_raw) + big(r.zap_curve_bc_token_in_raw) > ZERO)
    .map((r) => r.tx_hash.toLowerCase());
  const curveLink = link(
    "Bonding curve",
    (curvePlace?.rows ?? 0) + curveHashes.length,
    curvePlace?.edges ?? [],
    curveHashes.length > 0 ? "curve" : null,
    ctx,
    newest,
  );
  const curveUsed = (cs.served && (has("reserveIn") || has("bcTokenIn"))) || curvePlace != null;
  if (curveUsed) {
    const eth: PethMapToken = { symbol: "ETH" };
    const spot = d.prices?.spot_raw != null ? amount(eth, big(d.prices.spot_raw), ctx.spot(headBlock)) : undefined;
    const floor = d.prices?.floor_raw != null ? amount(eth, big(d.prices.floor_raw), ctx.floor(headBlock)) : undefined;
    const direct: MapLine[] = [
      ...(curvePlace && curvePlace.toHolder.length > 0
        ? [
            {
              label: "note" as const,
              flow: true as const,
              text: "to this address, traded direct",
              amounts: curvePlace.toHolder,
            },
          ]
        : []),
      ...(curvePlace && curvePlace.fromHolder.length > 0
        ? [
            {
              label: "note" as const,
              flow: true as const,
              text: "from this address, traded direct",
              amounts: curvePlace.fromHolder,
            },
          ]
        : []),
    ];
    nodes.push({
      id: PM.curve,
      title: "Bonding curve",
      tip: "Mints and burns pETH against ETH.",
      slot: "hub",
      figure: spot ? { amount: spot, words: "price now" } : { text: txText(curveLink) },
      detail: [
        ...(spot ? [{ label: "note" as const, flow: true as const, text: "price now", amounts: [spot] }] : []),
        ...(floor ? [{ label: "note" as const, flow: true as const, text: "floor", amounts: [floor] }] : []),
        ...direct,
      ],
      link: curveLink,
      sketch: { axis: "pETH supply" },
    });
    if (zapPlace || protocol.length > 0) {
      legs.push({
        id: PM.curve,
        kind: "spoke",
        inner: PM.zap,
        outer: PM.curve,
        out: {
          words: joinWords(
            [
              [has("reserveIn"), "WETH into its reserve"],
              [has("bcTokenIn"), "pETH sold to the curve"],
            ],
            "into the curve",
          ),
          amounts: [
            ...(has("reserveIn") ? [curveAmount("reserveIn", "from the zap router, into its reserve")] : []),
            ...(has("bcTokenIn") ? [curveAmount("bcTokenIn", "from the zap router, sold")] : []),
          ],
        },
        in: {
          words: joinWords(
            [
              [has("bcTokenOut"), "pETH minted"],
              [has("reserveOut"), "WETH out of its reserve"],
            ],
            "out of the curve",
          ),
          amounts: [
            ...(has("bcTokenOut") ? [curveAmount("bcTokenOut", "to the zap router, minted")] : []),
            ...(has("reserveOut") ? [curveAmount("reserveOut", "to the zap router, out of its reserve")] : []),
          ],
        },
        txs: [...curveRowHashes, ...curveHashes],
        link: curveLink,
      });
      polarisLegs.push(PM.curve);
    }
  }

  // The fee router, beside the curve: the fees on those trades.
  const feeEdge = fill.edges[pmEdge(PM.curve, PM.fee)];
  if (curveUsed && (has("fee") || feeEdge)) {
    const feeLink = curveLink
      ? { ...curveLink, label: curveLink.label.replace("with the bonding curve", "with the fee router") }
      : null;
    nodes.push({
      id: PM.fee,
      title: "Fee router",
      tip: "Burns bonding-curve fees and rebuys reward pETH for CDP minters and svpETH holders.",
      slot: "beside",
      figure: { text: txText(feeLink) },
      detail: fill.nodes[PM.fee]?.lines ?? [],
      link: feeLink,
    });
    legs.push({
      id: PM.fee,
      kind: "side",
      inner: PM.curve,
      outer: PM.fee,
      out: {
        words: "fees",
        amounts: has("fee") ? [curveAmount("fee", "fees to the fee router")] : (feeEdge?.amounts ?? []),
      },
      in: { words: "", amounts: [] },
      txs: [...curveRowHashes, ...curveHashes],
      link: feeLink,
    });
    polarisLegs.push(PM.fee);
  }

  // The PSMs: each the zap router's Minted and Redeemed legs (rows' zap_psm).
  const all = [...rows, ...protocol];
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
    const hashes = pethBoxTxs(d, id === HUB.psmUsdp ? "psm-usdp" : "psm-goldp");
    if (hashes.length === 0) continue;
    const sym = stable.symbol;
    const box = `${sym} PSM`;
    const lk = link(box, hashes.length, [], id === HUB.psmUsdp ? "psm-usdp" : "psm-goldp", ctx, partial);
    const legsWhat = "on the zap router’s PSM legs in this address’s zaps (matched by log order)";
    nodes.push({
      id,
      title: box,
      tip: `Mints ${sym} against pETH paid in, and redeems ${sym} for pETH. This address reached it through the zap router.`,
      slot: "route",
      figure: { text: txText(lk) },
      detail: newestNote,
      link: lk,
    });
    const minted = s.mintedColl.size > 0;
    const redeemed = s.redeemedColl.size > 0;
    legs.push({
      id,
      kind: "spoke",
      inner: PM.zap,
      outer: id,
      out: sideOf(
        joinWords(
          [
            [minted, "pETH in"],
            [redeemed, `${sym} redeemed`],
          ],
          "into the PSM",
        ),
        [
          {
            x: s.mintedColl,
            what: () => `the pETH paid into the PSM, ${legsWhat}`,
            via: "Minted · coll",
            formula: "Σ Minted.coll over these transactions",
          },
          {
            x: s.redeemedStable,
            what: () => `the ${sym} paid in to redeem, ${legsWhat}`,
            via: "Redeemed · stables",
            formula: "Σ Redeemed.stables over these transactions",
          },
        ],
        box,
        ledgerBlock,
      ),
      in: sideOf(
        joinWords(
          [
            [minted, `${sym} minted`],
            [redeemed, "pETH out"],
          ],
          "out of the PSM",
        ),
        [
          {
            x: s.mintedStable,
            what: () => `the ${sym} minted, ${legsWhat}`,
            via: "Minted · stables",
            formula: "Σ Minted.stables over these transactions",
          },
          {
            x: s.redeemedColl,
            what: () => `the pETH paid out, ${legsWhat}`,
            via: "Redeemed · coll",
            formula: "Σ Redeemed.coll over these transactions",
          },
        ],
        box,
        ledgerBlock,
      ),
      txs: hashes,
      link: lk,
    });
    polarisLegs.push(id);
  }

  // POLAR: the zap router's conversions of pETH into POLAR.
  const burnt = new Sums();
  for (const r of all) for (const c of r.zap_conversions ?? []) burnt.add(m.peth, big(c.burnt_raw), r.tx_hash);
  const polarHashes = pethBoxTxs(d, "polar");
  if (polarHashes.length > 0) {
    const lk = link("POLAR", polarHashes.length, [], "polar", ctx, partial);
    nodes.push({
      id: HUB.polar,
      title: "POLAR",
      tip: "Polaris’s share token. A conversion sends pETH to the fee router, which burns it; POLAR is minted to the caller.",
      slot: "route",
      figure: { text: txText(lk) },
      detail: newestNote,
      link: lk,
    });
    legs.push({
      id: HUB.polar,
      kind: "spoke",
      inner: PM.zap,
      outer: HUB.polar,
      out: sideOf(
        "pETH converted",
        [
          {
            x: burnt,
            what: () =>
              "the pETH burned on the zap router’s conversions into POLAR in this address’s zaps, the fee router’s fee pETH burned beside it included",
            via: "FeeBurnAndRebuy · burntBcTokenAmount",
            formula: "Σ FeeBurnAndRebuy.burntBcTokenAmount over these transactions",
          },
        ],
        "POLAR",
        ledgerBlock,
      ),
      in: { words: "POLAR minted", amounts: [] },
      note: "The POLAR minted to the zap router is not shown: the ledger holds only this address's pETH-family and pool-share transfers and the protocol's events. The POLAR this address received is on its leg with the zap router.",
      txs: polarHashes,
      link: lk,
    });
    polarisLegs.push(HUB.polar);
  }

  // Polaris's places the address used directly: the svpETH vault, a CDP,
  // an Earn Pool deposit, a Floor Loan, the splitter, Morpho Blue.
  const ownKind: Record<string, string> = {
    [PM.svpeth]: "svpeth",
    [PM.cdp]: "cdp",
    [PM.sp]: "sp_deposit",
    [PM.loan]: "loan",
    [PM.splitter]: "splitter",
    [PM.morpho]: "morpho",
  };
  for (const p of places) {
    if (!(p.id in ownKind)) continue;
    const lines = fill.nodes[p.id]?.lines ?? [];
    const now = nowFigure(lines);
    const nd = placeNode(p, "direct", now ? { amount: now } : {});
    if (!now) nd.figure = { text: txText(nd.link) };
    // Each CDP, deposit and loan the address holds, linked to its page.
    const sym = (mk: string) => m.marketSymbol[mk] ?? mk;
    const links =
      p.id === PM.cdp
        ? (d.rollup?.cdp_collateral?.items ?? []).map((x) => ({
            text: `${sym(x.market)} CDP #${x.cdp_id}`,
            href: ctx.placeHref.cdp(x.market, x.cdp_id),
          }))
        : p.id === PM.sp
          ? (d.rollup?.sp_peth?.items ?? []).map((x) => ({
              text: `${sym(x.market)} deposit #${x.token_id}`,
              href: ctx.placeHref.sp(x.market, x.token_id),
            }))
          : p.id === PM.loan
            ? (d.rollup?.loans_fpeth?.items ?? []).map((x) => ({
                text: `Floor Loan #${x.loan_id}`,
                href: ctx.placeHref.loan(x.loan_id),
              }))
            : [];
    if (links.length > 0) nd.places = links;
    nodes.push(nd);
    legs.push(placeLeg(p, "under", p.id, hashesAt(ownKind[p.id])));
    polarisLegs.push(p.id);
  }

  return {
    nodes,
    legs,
    groups: [
      { title: "Other addresses", legs: legs.filter((l) => l.kind === "top").map((l) => l.id) },
      { title: "Other protocols", legs: otherProtocolLegs },
      { title: "Polaris", legs: polarisLegs },
    ].filter((g) => g.legs.length > 0),
    partial,
  };
}

/** What each pool does, for its tooltip. */
const POOL_TIP: Record<string, string> = {
  venue_curve_tripool: "A Curve pool of pETH, fpETH and vpETH. This address added liquidity to it.",
  venue_univ2_polar_peth: "A Uniswap V2 pair of pETH and POLAR. This address added liquidity to it.",
  venue_univ2_peth_weth: "A Uniswap V2 pair of pETH and WETH. This address added liquidity to it.",
};
