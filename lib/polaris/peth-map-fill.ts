// One address's fill of the Polaris map (ui-jobs 873): the route's rows summed
// by place into the layout's edges, and each box's "in" and "now". Built on
// the Next server where the page data is built, so a heavy address sends a
// few dozen figures to the browser. Pure, and imports nothing through `@/`, so
// scripts/test/polaris-peth-map-fill.test.mjs loads it directly.
//
// A row's place is ui-jobs 872's `place` and `places` (the server's
// placesOf). The map reads them through one adapter, `pethMapPlaces`. On an
// answer that sends them, a row with no place that moved pETH to or from
// another address counts on the "Other addresses" box. An answer that sends
// none (`pethPlacesServed` false), a ledger still being read and one too
// heavy to list all set `edgesUnknown`: no arrows, and no box marked unused.
//
// Every figure carries a receipt (MapReceipt). An arrow and a box's "in" sum
// rows; a box's "now" is the same figure as the places section's and takes
// that section's receipt, from lib/polaris/peth-provenance.ts through the
// context (`receipts`). An arrow's via line names the logs its amounts come
// from (`EDGE_ORIGIN`, ui-jobs 888). Each arrow also names its earliest and
// latest row (`first`, `last`), over the rows read.
//
// THE ETH ARROWS carry the row's ETH in and ETH out, the figures the card
// states, which count only zaps and trades into or out of pETH or fpETH, and
// the ETH of zaps into or out of vpETH or svpETH (Miles, 29 Nov 2026), which
// the zap's ETH arrows draw and their receipt names as outside those figures.
// A row with several places gives its ETH to the curve, else the splitter,
// else the zap, else its first place. Morpho Blue moves show their vpETH and
// are not decoded. The fee router's rewards back to the address are not read
// yet (ui-jobs 871), and the box says so.
//
// THE CURVE'S LINE (ui-jobs 927). The bonding curve's box, under the zap
// router's where the zaps traded through it (lib/shared/protocol-map/star.ts,
// `MapNode.via`), carries one via line: what it does, and its fee to the fee
// router, the curve → fee router edge's amount with that edge's receipt. The
// fee router has no box. The zap↔curve line has a head at each end (the
// layout's `twoWay`): a zap buy pays WETH into the curve's reserve and takes
// pETH back, a sale the reverse. The via line says which happened
// (`CURVE_DOES`): "takes the zap router's WETH into its reserve and mints
// pETH back" for buys, "burns the zap router's pETH and pays WETH out of its
// reserve" for sales, both joined by "or" where there were both. Above it, "from the zap
// router" and "to the zap router" state the zap router's trades each way
// (`ZapCurveSums`, from the server's `zap_curve` legs or the rows'
// `zap_curve_*` fields), each figure's receipt naming its event field; an
// answer without them, or a read of the newest rows only, states none. Those
// figures, and the via line's fee where they are read, count the zap
// router's curve trades in this address's zaps into or out of pETH, fpETH,
// vpETH or svpETH (Miles, 30 Nov 2026); a zap into or out of POLAR, USDp or
// GOLDp alone has no row on this map, so its trades are not counted. The
// zap's arrow to the curve takes those transactions too; the curve → fee
// router arrow, the ETH figures and the curve fees paid keep to zaps with a
// pETH or fpETH side.
//
// THE SHAPE GATE (ui-jobs 881). On an answer of shape 2 (`shape: 2`), the ETH
// and the zap router's arrows read each zap's ETH leg (`effect: "eth_leg"`);
// `row.zap` is not read. A leg the server marks `counts_eth: true` is in the
// row's ETH in or ETH out. The row's ETH in less its counted buy legs, and its
// ETH out less its counted sale legs (a direct curve or splitter trade in the
// same transaction), go to the row's ETH place, so a row's arrows sum to its
// ETH in and ETH out. A leg marked `false` is drawn outside those figures
// where it is the ETH of a zap into or out of vpETH or svpETH. The server
// marks `false` any ETH leg whose other side is not pETH or fpETH, a zap into
// USDp, GOLDp or POLAR among them, and names that other side in `zap_token`
// (rails-server 6cfa42d4). An uncounted leg draws where its `zap_token` is
// "vpeth" or "svpeth" and nowhere else, by one rule on a row and in a move
// group, so one without the field draws nothing.
// A server that marks no leg: every ETH leg of a row whose primary line moves
// pETH or fpETH counts, and the others draw nothing. There a transaction
// holding an ETH → pETH zap and an ETH → vpETH zap would put both legs on the
// arrow, more than the ledger's ETH in, since a leg names no zap.
// Rows of the older shape keep the ETH figures, and a zap between ETH and
// vpETH or svpETH draws its `row.zap` amount outside them. Two limits there:
// `row.zap` is the address's last MultiSwap in the transaction, so a
// transaction with an ETH → pETH zap and an ETH → vpETH zap draws only the
// counted ETH; and it names no sender or recipient, so a zap another address
// paid for with this one as recipient draws as this address's ETH. A vpETH
// line at the zap is the zap's only where `row.zap` delivers vpETH; any other
// is the router's change, which draws but names no asset of the row.
// THE VIA'S LIMIT (ui-jobs 888): an arrow's via names the arrow's logs
// (`EDGE_ORIGIN`). Where a row's ETH place is not where its
// ETH was traded, the via names another log. A direct curve or splitter trade
// with no line at that place puts its ETH on the zap's ETH arrow
// ("MultiSwap · amountIn") or between the address and the row's first place
// ("Transfer · value"). On the older shape a row at the curve and the zap
// puts its MultiSwap ETH on the curve's arrows, and a row at the curve and the
// splitter its BuyFpToken or Redeem ETH.
// On either shape, a zap's change (`effect: "change"`) and a leg in a token the
// lane stores no transfer of (`effect: "swap_leg"`: POLAR, USDp, GOLDp) feed no
// arrow. Rows merged after the first read take their answer's shape
// (`pethMapRowEdges`'s `shape`). Shape 2 also sends svpETH share lines (token
// "svpeth", rails-server b1d37db3): shares minted or burned on a stake sit at
// the svpETH vault, a zap's at the zap, and each draws as any other line.
//
// MOVES (ui-jobs 873.2). A shape-2 "ok" first page carries `moves`: every
// ledger row grouped by move signature on the server (rails-server
// services/move-groups.ts), each group's legs summed. The fill then draws its
// arrows, their amounts, row counts, first and last, and each box's count
// from the groups, so a page that lists only the newest rows shows the whole
// ledger's amounts (`totals: "ledger"`), and its receipts name `moves.block`.
// The rows read only select and highlight (`rows`). A row's legs (`rowLegs`)
// follow the server's pethMoveRow, so one function (`legsToFlows`) draws a row
// and a group alike. Moves that fail `parseMoves` are not read, and the fill
// sums the rows read, as it does without `moves`.

import type {
  PethLedgerLine,
  PethLedgerRow,
  PethMoveEnd,
  PethMoveGroup,
  PethMoveLeg,
  PethMoves,
  PethPlace,
  PolarisPethResponse,
} from "../sources/api/polaris-peth";
import type {
  MapAmount,
  MapCountEdge,
  MapEdgeEnd,
  MapFill,
  MapFillGroup,
  MapFillRow,
  MapLine,
  MapReceipt,
} from "../shared/protocol-map/types";
import { MAP_HOLDER, spanWith } from "../shared/protocol-map/types";
import { pethIsPrimaryLine, pethIsZapLeg } from "./peth-ledger";
import { SVPETH_REWARDS_WORDS, svpethRewardsOwed } from "./svpeth-rewards";
import {
  PM,
  PM_NODE_OF_PLACE,
  POLARIS_LOAN_NAME,
  POLARIS_LOAN_ONE,
  POLARIS_MAP_LAYOUT,
  pmEdge,
} from "./peth-map-layout";
import { listSummary } from "../shared/list-summary";

const ZERO = BigInt(0);
const big = (raw: string | null | undefined): bigint => {
  if (raw == null || raw === "") return ZERO;
  const i = raw.indexOf(".");
  return BigInt(i < 0 ? raw : raw.slice(0, i) || "0");
};

export interface PethMapToken {
  symbol: string;
  /** The icon's key; absent for native ETH, which the icon finds by symbol. */
  address?: string;
}

/** The deployment's names the fill needs, from lib/polaris/asset-catalog.ts. */
export interface PethMapContext {
  chain: string;
  peth: PethMapToken & { address: string };
  fpeth: PethMapToken & { address: string };
  vpeth: PethMapToken & { address: string };
  svpeth: PethMapToken & { address: string };
  weth: PethMapToken & { address: string };
  /** USDp, GOLDp and POLAR by lower-cased address. */
  others: Record<string, PethMapToken>;
  /** Each market's stablecoin symbol, for a CDP or a deposit's name. */
  marketSymbol: Record<string, string>;
  /** Each venue's name, by its deployment column. */
  venueLabel: Record<string, string>;
  /** The address's timeline filtered to one edge. */
  timelineHref: (edgeId: string) => string;
  /** The places section's receipts, for the figures both sections show. */
  receipts: PethMapReceipts;
}

/** The places section's receipt for each figure the map's boxes repeat
 *  (lib/polaris/peth-provenance.ts). `stored`: the chain did not answer and
 *  the figure is the stored index's. */
export interface PethMapReceipts {
  held: (
    what: "peth" | "fpeth" | "vpeth" | "svpeth" | "svpethVpeth" | "svpethRewards",
    block: string | null,
  ) => MapReceipt;
  cdpTotal: (stored: boolean, block: string | null) => MapReceipt;
  cdp: (market: "usdp" | "goldp", id: string, block: string, tx: string) => MapReceipt;
  spTotal: (stored: boolean, block: string | null) => MapReceipt;
  sp: (market: "usdp" | "goldp", id: string, block: string, tx: string) => MapReceipt;
  loanTotal: (stored: boolean, block: string | null) => MapReceipt;
  loan: (id: string) => MapReceipt;
  lpTotal: (block: string | null) => MapReceipt;
  lp: (venue: string, block: string | null) => MapReceipt;
}

const NATIVE_ETH: PethMapToken = { symbol: "ETH" };
const VIA = "GET /api/polaris/peth/<address>";

/** The logs each arrow's amounts come from, by edge id (ui-jobs 888): a
 *  line's Transfer, and the ETH, reserve token and fee figures' curve,
 *  splitter and zap router events (rails-server
 *  services/polaris-peth-ledger.ts). A zap with no stored transfer of the
 *  address's takes its line from its MultiSwap, so the address's arrows with
 *  the zap name both. An arrow not named here carries Transfer lines only.
 *  One origin reads `Log · field`; several read `Log.field` joined by "and" or
 *  "or". The zap's arrow to the curve states no amount: it marks the zap
 *  router's curve trade, whose fee curve → fee router carries, and takes that
 *  arrow's origin. */
const TRANSFER = "Transfer · value";
const CURVE_FEE = "BcTokensBought.feeAmount or BcTokensSold.feeAmount";
const EDGE_ORIGIN = new Map<string, string>([
  [pmEdge(PM.eth, PM.zap), "MultiSwap · amountIn"],
  [pmEdge(PM.zap, PM.eth), "MultiSwap · amountOut"],
  [pmEdge(MAP_HOLDER, PM.zap), "Transfer.value or MultiSwap.amountIn"],
  [pmEdge(PM.zap, MAP_HOLDER), "Transfer.value or MultiSwap.amountOut"],
  [pmEdge(PM.zap, PM.curve), CURVE_FEE],
  [pmEdge(PM.curve, PM.fee), CURVE_FEE],
  [pmEdge(MAP_HOLDER, PM.curve), "Transfer.value and BcTokensBought.reserveIn"],
  [pmEdge(PM.curve, MAP_HOLDER), "Transfer.value and BcTokensSold.reserveOut"],
  [pmEdge(MAP_HOLDER, PM.splitter), "Transfer.value and BuyFpToken.reserveAmount"],
  [pmEdge(PM.splitter, MAP_HOLDER), "Transfer.value and Redeem.reserveAmount"],
]);

/** An arrow's via line: the custody segment, which the receipt drops
 *  (provenance-receipts grammar §3), then the logs its amounts come from. */
const viaOf = (edgeId: string): string => `${VIA} · ${EDGE_ORIGIN.get(edgeId) ?? TRANSFER}`;

/** Kinds with no single place (872) that moved pETH to or from another address. */
const TRANSFER_KINDS = new Set([
  "wallet_receive",
  "wallet_send",
  "contract_receive",
  "contract_send",
  "transfer_in",
  "transfer_out",
]);

const NATIVE = ["0x0000000000000000000000000000000000000000", "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"];

export interface PethMapPlaceLines {
  /** The place kind, or "transfer" for a row with none that moved pETH
   *  to or from another address. */
  kind: string;
  place: PethPlace | null;
  lines: PethLedgerLine[];
}

/** The ADAPTER: a row's places, each with the lines that touched it. Reads
 *  the row's `places` (872), else its single `place`. With several places, a
 *  line goes to the place its `place_index` names, where the server sends it
 *  (shape 2, rails-server 3acfdacb: a null index places the line nowhere);
 *  else to the place whose contract is its counterparty, a zap router's line
 *  to the zap, and any other (a pool share minted from the zero address) to
 *  the first place that is not the zap. */
export function pethMapPlaces(row: PethLedgerRow): PethMapPlaceLines[] {
  const ps = row.places && row.places.length > 0 ? row.places : row.place ? [row.place] : [];
  if (ps.length === 0) return TRANSFER_KINDS.has(row.kind) ? [{ kind: "transfer", place: null, lines: row.lines }] : [];
  if (ps.length === 1) return [{ kind: ps[0].kind, place: ps[0], lines: row.lines }];
  const groups = ps.map((p) => ({ kind: p.kind, place: p, lines: [] as PethLedgerLine[] }));
  for (const l of row.lines) {
    if (l.place_index !== undefined) {
      const at = l.place_index == null ? undefined : groups[l.place_index];
      if (at) at.lines.push(l);
      continue;
    }
    const cp = l.counterparty.toLowerCase();
    const g =
      groups.find((x) => x.place.address != null && x.place.address.toLowerCase() === cp) ??
      (l.counterparty_role === "zap_router" ? groups.find((x) => x.kind === "zap") : undefined) ??
      groups.find((x) => x.kind !== "zap") ??
      groups[0];
    g.lines.push(l);
  }
  return groups;
}

class Sums {
  private m = new Map<string, MapAmount & { sum: bigint }>();
  add(t: PethMapToken, raw: bigint) {
    if (raw <= ZERO) return;
    const k = (t.address ?? "").toLowerCase() + t.symbol;
    const hit = this.m.get(k);
    if (hit) hit.sum += raw;
    else this.m.set(k, { ...amount(t, ZERO), sum: raw });
  }
  amounts(): MapAmount[] {
    return [...this.m.values()].map(({ sum, ...a }) => ({ ...a, raw: sum.toString() }));
  }
}

const amount = (t: PethMapToken, raw: bigint): MapAmount => ({
  asset: t.symbol,
  ...(t.address ? { address: t.address } : {}),
  raw: raw.toString(),
  decimals: 18,
});

/** `outside`: a zap's ETH that the row's ETH in and ETH out do not count (a
 *  zap into or out of vpETH or svpETH). `change`: an older-shape router's
 *  change, summed on its arrow but named in no asset of the row. */
type Flow = {
  edgeId: string;
  place: string;
  token?: PethMapToken;
  raw?: bigint;
  outside?: true;
  change?: true;
};

/** The group a row's ETH in and ETH out go to: the curve, else the splitter,
 *  else the zap, else the first. */
const ETH_ORDER = ["curve", "splitter", "zap"];
function ethGroup(groups: PethMapPlaceLines[]): number {
  for (const k of ETH_ORDER) {
    const i = groups.findIndex((g) => g.kind === k);
    if (i >= 0) return i;
  }
  return groups.findIndex((g) => PM_NODE_OF_PLACE[g.kind] != null);
}

/** Whether a row trades pETH or fpETH: a primary line in either. Where the
 *  server marks no leg `counts_eth`, every ETH leg of a row whose primary line
 *  moves pETH or fpETH counts (lib/polaris/peth-ledger.ts). */
function tradesPethOrFpeth(row: PethLedgerRow, ctx: PethMapContext): boolean {
  const own = new Set(["peth", "fpeth", ctx.peth.address.toLowerCase(), ctx.fpeth.address.toLowerCase()]);
  return row.lines.some((l) => pethIsPrimaryLine(row, l) && own.has(l.token.toLowerCase()));
}

const lc = (a: string) => a.toLowerCase();

/** The token a line or leg names: a family key ("peth", "fpeth", "vpeth",
 *  "svpeth") or an address the deployment names, native ETH as ETH and the
 *  reserve token as WETH. An LP token, or an address the deployment does not
 *  name, is null and draws nothing. */
function mapTokenOf(t: string, ctx: PethMapContext): PethMapToken | null {
  if (t === "peth" || t === "fpeth" || t === "vpeth" || t === "svpeth") return ctx[t];
  if (t.startsWith("lp_")) return null;
  const a = lc(t);
  for (const k of ["peth", "fpeth", "vpeth", "svpeth"] as const) if (a === lc(ctx[k].address)) return ctx[k];
  if (NATIVE.includes(a)) return NATIVE_ETH;
  if (a === lc(ctx.weth.address)) return ctx.weth;
  return ctx.others[a] ?? null;
}

/** A leg of a row as the server's move groups carry it (PethMoveLeg), its
 *  `raw` read. */
export type PethMapLeg = Omit<PethMoveLeg, "raw"> & { raw: bigint };

/** One row's move signature and legs. */
export interface PethMapRowLegs {
  kinds: string[];
  transfer: boolean;
  legs: PethMapLeg[];
}

/** Whether a leg is a liquidated CDP's exit, which no arrow draws: the
 *  server marks it `liquidated: true` (on a row, the line's rule). */
export const pethLegLiquidated = (l: Pick<PethMapLeg, "liquidated">): boolean => l.liquidated === true;

/** A shape-2 row's legs, by the rules of rails-server's pethMoveRow
 *  (services/polaris-peth-ledger.ts, 3acfdacb), which builds `moves` from
 *  them. Each line at its place (`pethMapPlaces`) by its effect, a zap's
 *  change, ETH legs and swap legs and an ETH-like line at the zap left out;
 *  each zap ETH leg at the zap with its `counts_eth` (where the server marks
 *  none, true on a row trading pETH or fpETH) and its `zap_token`; the row's
 *  ETH in and ETH out beyond its counted legs at its ETH place (`eth_rest`);
 *  its curve fee at its first curve place, else its first zap, and there the
 *  zap router's curve trades each way (`zap_curve`) and their fee
 *  (`zap_curve_fee`), from the row's `zap_curve_*` fields, which draw only the
 *  zap's arrow to the curve (`ZapCurveSums` sums them). A
 *  leg of zero stays here and draws nothing (`legsToFlows`); the server's
 *  grouping drops it. */
export function rowLegs(row: PethLedgerRow, ctx: PethMapContext): PethMapRowLegs {
  const ethLike = (a: string) => NATIVE.includes(lc(a)) || lc(a) === lc(ctx.weth.address);
  const ethLegs = row.lines.filter((l) => l.effect === "eth_leg");
  const marked = ethLegs.some((l) => l.counts_eth !== undefined);
  const trades = !marked && tradesPethOrFpeth(row, ctx);
  const counts = (l: PethLedgerLine) => (marked ? l.counts_eth === true : trades);
  // A leg's mark: the server's, or on an unmarked answer true where the row
  // trades pETH or fpETH and none otherwise, so it draws nothing.
  const mark = (l: PethLedgerLine): boolean | undefined => (marked ? l.counts_eth === true : trades ? true : undefined);
  const groups = pethMapPlaces(row);
  const transfer = groups.length === 1 && groups[0].place == null;
  const legs: PethMapLeg[] = [];
  const ethAt = ethGroup(groups);
  let feeDone = false;
  groups.forEach((g, gi) => {
    for (const l of g.lines) {
      if (l.effect === "change" || pethIsZapLeg(l)) continue;
      if (g.kind === "zap" && ethLike(l.token)) continue;
      legs.push({
        kind: g.kind,
        dir: l.direction,
        token: l.token,
        measure: "line",
        effect: l.effect,
        ...(l.rule === "liquidated" ? { liquidated: true as const } : {}),
        raw: big(l.amount_raw),
      });
    }
    if (gi === ethAt) {
      const counted = (dir: "in" | "out") =>
        ethLegs.filter((l) => counts(l) && l.direction === dir).reduce((t, l) => t + big(l.amount_raw), ZERO);
      const token = lc(ctx.weth.address);
      legs.push({ kind: g.kind, dir: "out", token, measure: "eth_rest", raw: big(row.eth_in_raw) - counted("out") });
      legs.push({ kind: g.kind, dir: "in", token, measure: "eth_rest", raw: big(row.eth_out_raw) - counted("in") });
    }
    if (!feeDone && (g.kind === "curve" || (g.kind === "zap" && !groups.some((x) => x.kind === "curve")))) {
      legs.push({ kind: g.kind, dir: "out", token: "peth", measure: "curve_fee", raw: big(row.curve_fee_raw) });
      const reserve = lc(ctx.weth.address);
      for (const [dir, token, raw] of [
        ["out", reserve, row.zap_curve_reserve_in_raw],
        ["in", "peth", row.zap_curve_bc_token_out_raw],
        ["out", "peth", row.zap_curve_bc_token_in_raw],
        ["in", reserve, row.zap_curve_reserve_out_raw],
      ] as const)
        legs.push({ kind: g.kind, dir, token, measure: "zap_curve", raw: big(raw) });
      legs.push({ kind: g.kind, dir: "out", token: "peth", measure: "zap_curve_fee", raw: big(row.zap_curve_fee_raw) });
      feeDone = true;
    }
  });
  for (const l of ethLegs)
    legs.push({
      kind: "zap",
      dir: l.direction,
      token: l.token,
      measure: "eth_leg",
      ...(mark(l) === undefined ? {} : { counts_eth: mark(l) }),
      ...(l.zap_token === undefined ? {} : { zap_token: l.zap_token }),
      raw: big(l.amount_raw),
    });
  return { kinds: transfer ? [] : groups.map((g) => g.kind), transfer, legs };
}

/** The arrows legs draw, with what each adds: a row's (`rowLegs`) or a move
 *  group's. A line goes between the address and its place's box, into the
 *  box where the address paid; each counted ETH leg on the zap's arrows, an
 *  uncounted one whose `zap_token` is vpETH or svpETH as `outside`, any
 *  other on none; the rest of the ETH on the zap's arrows where its
 *  place is the zap, else between the address and the place; the curve fee
 *  on curve → fee router, with the zap's arrow to the curve where the fee
 *  sits at the zap. A liquidated CDP's exit, a leg in an LP token or a token
 *  the deployment does not name, and a leg of zero draw nothing. */
export function legsToFlows(legs: readonly PethMapLeg[], ctx: PethMapContext): Flow[] {
  const out: Flow[] = [];
  const ethToken = (a: string | undefined): PethMapToken => (a && NATIVE.includes(lc(a)) ? NATIVE_ETH : ctx.weth);
  const tokenOf = (t: string) => mapTokenOf(t, ctx);
  const between = (node: string, dir: "in" | "out") =>
    dir === "out" ? pmEdge(MAP_HOLDER, node) : pmEdge(node, MAP_HOLDER);
  const zapEth = (dir: "in" | "out") => (dir === "out" ? pmEdge(PM.eth, PM.zap) : pmEdge(PM.zap, PM.eth));
  for (const l of legs) {
    const node = PM_NODE_OF_PLACE[l.kind];
    if (!node || l.raw <= ZERO) continue;
    const raw = l.raw;
    if (l.measure === "line") {
      if (pethLegLiquidated(l)) continue;
      const t = tokenOf(l.token);
      if (t) out.push({ edgeId: between(node, l.dir), place: l.kind, token: t, raw });
    } else if (l.measure === "eth_rest") {
      if (l.kind === "zap") out.push({ edgeId: zapEth(l.dir), place: "zap", token: ctx.weth, raw });
      else out.push({ edgeId: between(node, l.dir), place: l.kind, token: ctx.weth, raw });
    } else if (l.measure === "zap_curve" || l.measure === "zap_curve_fee") {
      // The zap router's curve trades: the zap's arrow to the curve, no amount.
      if (l.kind === "zap") out.push({ edgeId: pmEdge(PM.zap, PM.curve), place: "zap" });
    } else if (l.measure === "curve_fee") {
      if (l.kind === "zap") out.push({ edgeId: pmEdge(PM.zap, PM.curve), place: "zap" });
      out.push({ edgeId: pmEdge(PM.curve, PM.fee), place: l.kind, token: ctx.peth, raw });
    } else if (l.measure === "eth_leg" && l.counts_eth !== undefined) {
      // Miles, 29 Nov 2026: the map draws each counted zap ETH leg, and an
      // uncounted one whose `zap_token` is vpETH or svpETH; an unmarked leg,
      // and an uncounted one without the field, draw nothing.
      if (l.counts_eth === false && l.zap_token !== "vpeth" && l.zap_token !== "svpeth") continue;
      out.push({
        edgeId: zapEth(l.dir),
        place: "zap",
        token: ethToken(l.token),
        raw,
        ...(l.counts_eth === true ? {} : { outside: true as const }),
      });
    }
  }
  // Only arrows of the layout.
  return out.filter((f) => EDGES.get(f.edgeId)?.places.includes(f.place));
}

/** The edges one row adds to, with what it adds. `shape`: the row's answer's.
 *  Shape 2 reads the row's legs (`rowLegs`, `legsToFlows`). */
function rowFlows(row: PethLedgerRow, ctx: PethMapContext, shape?: 2): Flow[] {
  if (shape === 2) return legsToFlows(rowLegs(row, ctx).legs, ctx);
  const out: Flow[] = [];
  const ethLike = (a: string) => NATIVE.includes(lc(a)) || lc(a) === lc(ctx.weth.address);
  const ethToken = (a: string | undefined): PethMapToken => (a && NATIVE.includes(lc(a)) ? NATIVE_ETH : ctx.weth);
  const tokenOf = (t: string) => mapTokenOf(t, ctx);
  const ethIn = big(row.eth_in_raw);
  const ethOut = big(row.eth_out_raw);
  const fee = big(row.curve_fee_raw);
  const groups = pethMapPlaces(row);
  const ethAt = ethGroup(groups);
  let feeDone = false;
  groups.forEach((g, gi) => {
    const node = PM_NODE_OF_PLACE[g.kind];
    if (!node) return;
    const zap = g.kind === "zap";
    for (const l of g.lines) {
      const raw = big(l.amount_raw);
      if (raw <= ZERO || l.rule === "liquidated") continue;
      // A zap's legs and its change feed no token arrow.
      if (pethIsZapLeg(l) || l.effect === "change") continue;
      // On the older shape, a zap's ETH side is the row's ETH in and ETH out, below.
      if (zap && ethLike(l.token)) continue;
      const t = tokenOf(l.token);
      if (!t) continue;
      // vpETH back from a zap that did not deliver it is the router's change.
      const change =
        zap &&
        l.direction === "in" &&
        t === ctx.vpeth &&
        row.zap != null &&
        lc(row.zap.token_out) !== lc(ctx.vpeth.address);
      out.push({
        edgeId: l.direction === "out" ? pmEdge(MAP_HOLDER, node) : pmEdge(node, MAP_HOLDER),
        place: g.kind,
        token: t,
        raw,
        ...(change ? { change: true as const } : {}),
      });
    }
    if (gi === ethAt) {
      const z = row.zap;
      if (zap) {
        // A zap between ETH and vpETH or svpETH counts in no ETH figure; its
        // ETH is the zap's amount, outside the figures.
        const unvalued = (t: string) => lc(t) === lc(ctx.vpeth.address) || lc(t) === lc(ctx.svpeth.address);
        if (ethIn > ZERO)
          out.push({
            edgeId: pmEdge(PM.eth, PM.zap),
            place: "zap",
            token: ethToken(z?.token_in),
            raw: ethIn,
          });
        else if (z && ethLike(z.token_in) && unvalued(z.token_out) && big(z.amount_in) > ZERO)
          out.push({
            edgeId: pmEdge(PM.eth, PM.zap),
            place: "zap",
            token: ethToken(z.token_in),
            raw: big(z.amount_in),
            outside: true,
          });
        if (ethOut > ZERO)
          out.push({
            edgeId: pmEdge(PM.zap, PM.eth),
            place: "zap",
            token: ethToken(z?.token_out),
            raw: ethOut,
          });
        else if (z && ethLike(z.token_out) && unvalued(z.token_in) && big(z.amount_out) > ZERO)
          out.push({
            edgeId: pmEdge(PM.zap, PM.eth),
            place: "zap",
            token: ethToken(z.token_out),
            raw: big(z.amount_out),
            outside: true,
          });
      } else {
        if (ethIn > ZERO) out.push({ edgeId: pmEdge(MAP_HOLDER, node), place: g.kind, token: ctx.weth, raw: ethIn });
        if (ethOut > ZERO) out.push({ edgeId: pmEdge(node, MAP_HOLDER), place: g.kind, token: ctx.weth, raw: ethOut });
      }
    }
    if (fee > ZERO && !feeDone && (g.kind === "curve" || (zap && !groups.some((x) => x.kind === "curve")))) {
      if (zap) out.push({ edgeId: pmEdge(PM.zap, PM.curve), place: "zap" });
      out.push({ edgeId: pmEdge(PM.curve, PM.fee), place: g.kind, token: ctx.peth, raw: fee });
      feeDone = true;
    }
  });
  // Only arrows of the layout: an older answer's zap to another token, whose
  // box is gone (ui-jobs 881), draws nothing.
  return out.filter((f) => EDGES.get(f.edgeId)?.places.includes(f.place));
}

/** An older answer's zap between ETH and another token (USDp, GOLDp, POLAR):
 *  shape 2 sends no such row (ui-jobs 881), and the map has no box for it. */
function oldOtherTokenZap(row: PethLedgerRow, ctx: PethMapContext, shape?: 2): boolean {
  if (shape === 2 || !row.zap) return false;
  const eth = (t: string) => NATIVE.includes(t.toLowerCase()) || t.toLowerCase() === ctx.weth.address.toLowerCase();
  const other = (t: string) => ctx.others[t.toLowerCase()] != null;
  const { token_in: a, token_out: b } = row.zap;
  return (eth(a) && other(b)) || (other(a) && eth(b));
}

const EDGES = new Map(POLARIS_MAP_LAYOUT.edges.map((e) => [e.id, e]));
const TITLE = new Map(POLARIS_MAP_LAYOUT.nodes.map((n) => [n.id, n.title]));

/** The edges a row used: the map's highlight for a timeline row. `shape`:
 *  the shape of the answer the row came in (`pethRowShapes`). */
export function pethMapRowEdges(row: PethLedgerRow, ctx: PethMapContext, shape?: 2): string[] {
  return [...new Set(rowFlows(row, ctx, shape).map((f) => f.edgeId))];
}

/** A row as the fill lists it: its edges, its time, and the assets it moved
 *  along each edge, for rows the page reads after the first read too. */
export function pethMapFillRow(row: PethLedgerRow, ctx: PethMapContext, shape?: 2): MapFillRow {
  return fillRowOf(row, rowFlows(row, ctx, shape));
}

function fillRowOf(row: PethLedgerRow, flows: Flow[]): MapFillRow {
  const assets = assetsOf(flows);
  const items = pethMapPlaces(row)
    .map((g) => (g.place ? pethItemKey(g.place.kind, g.place.market, g.place.id) : null))
    .filter((k): k is string => k != null);
  return {
    id: row.tx_hash.toLowerCase(),
    edgeIds: Object.keys(assets),
    at: pethRowAt(row),
    assets,
    ...(items.length > 0 ? { items } : {}),
  };
}

/** A box list line's key (`MapLine.item`), and a row's place's: the place's
 *  kind, market and id. Null for a place no box lists one by one. */
export function pethItemKey(kind: string, market: string | undefined, id: string | undefined): string | null {
  if (id == null || (kind !== "cdp" && kind !== "loan" && kind !== "sp_deposit")) return null;
  return `${kind}:${kind === "loan" ? "" : (market ?? "")}:${id}`;
}

/** The assets flows move along each edge, by edge id, in their order; an
 *  edge they reach with no amount (the zap's arrow to the curve) names none. */
function assetsOf(flows: Flow[]): Record<string, string[]> {
  const assets: Record<string, string[]> = {};
  for (const f of flows) {
    const xs = (assets[f.edgeId] ??= []);
    if (f.token && f.raw != null && !f.change && !xs.includes(f.token.symbol)) xs.push(f.token.symbol);
  }
  return assets;
}

/** Whether the server sends each row's place (ui-jobs 872): `place_counts`
 *  is present, or a row carries a `place` or `places` key. A served row with
 *  `place: null` is a plain transfer; an answer with neither key on any row
 *  says nothing about where its rows went. */
export const pethPlacesServed = (d: Pick<PolarisPethResponse, "place_counts" | "rows">): boolean =>
  d.place_counts !== undefined || (d.rows ?? []).some((r) => "place" in r || "places" in r);

/** Each mechanism box that holds several places of one kind, by the word
 *  its count names them with. */
const PLACES_WORD: Record<string, string> = {
  [PM.cdp]: "CDPs",
  [PM.sp]: "deposits",
  [PM.loan]: "loans",
  [PM.pools]: "pools",
};

/** The receipt of a sum over an arrow's rows (an arrow, a box's "in"). */
function arrowReceipt(edgeId: string, name: string, n: number, what: string, block: string | null): MapReceipt {
  return {
    summary: `${name} — the amounts ${what}, summed over ${plural(n, "transaction")}.`,
    kind: "chain-derived",
    pclass: "indexed",
    via: viaOf(edgeId),
    formula: "Σ amount over these transactions",
    rows: n,
    ...(block ? { source: { block } } : {}),
  };
}

/** The receipt of a sum over the whole ledger's move groups (`moves`): an
 *  arrow, or a box's "in", where the page may list fewer rows. `block`: the
 *  groups' watermark, `moves.block`. */
function ledgerReceipt(edgeId: string, name: string, n: number, what: string, block: string | null): MapReceipt {
  const all = n === 1 ? "1 transaction" : `all ${plural(n, "transaction")}`;
  return {
    summary: `${name} — the amounts ${what}, summed over ${all}.`,
    kind: "chain-derived",
    pclass: "indexed",
    via: viaOf(edgeId),
    formula: "Σ amount over these transactions",
    rows: n,
    ...(block ? { source: { block } } : {}),
  };
}

/** An amount receipt of the zap's ETH arrows where some of their ETH is
 *  outside the address's ETH in or ETH out (a zap into or out of vpETH or
 *  svpETH): the summary says so. */
function withZapEth(edgeId: string, s: { outside?: true }, r: MapReceipt): MapReceipt {
  const paid = edgeId === pmEdge(PM.eth, PM.zap);
  if ((!paid && edgeId !== pmEdge(PM.zap, PM.eth)) || !s.outside) return r;
  const more = paid
    ? " It includes ETH and WETH paid on zaps into vpETH or svpETH, which ETH in does not count."
    : " It includes ETH and WETH received on zaps out of vpETH or svpETH, which ETH out does not count.";
  return { ...r, summary: r.summary + more };
}

/** The receipt of an arrow that states a count and no amounts: a read of the
 *  newest rows only, or rows merged after the first read. `counted`: the rows
 *  loaded, of the address's total. */
function countReceipt(
  edgeId: string,
  name: string,
  n: number,
  counted: MapFill["counted"],
  block: string | null,
): MapReceipt {
  const partial = counted.rows < counted.total;
  const of = `${partial ? "the newest " : "the "}${plural(counted.rows, "transaction")}`;
  return {
    summary:
      !partial && n === counted.rows
        ? `${name} — ${plural(n, "transaction")} went this way.`
        : `${name} — ${n.toLocaleString("en-US")} of ${of} went this way.`,
    kind: "chain-derived",
    pclass: "indexed",
    via: viaOf(edgeId),
    formula: "count of the loaded transactions that went this way",
    rows: n,
    ...(block ? { source: { block } } : {}),
  };
}

/** The block the fill's receipts name: the ledger's, else the answer's. */
export const pethMapLedgerBlock = (d: Pick<PolarisPethResponse, "ledger" | "scanned_to_block"> | null): string | null =>
  d?.ledger?.scanned_to_block ?? d?.scanned_to_block ?? null;

/** What an edge's amounts are, in a receipt's words: "this address sent to
 *  Pools", "Zap router sent this address". */
const edgeWords = (edgeId: string): string => {
  const e = EDGES.get(edgeId);
  if (!e) return "moved this way";
  const t = (id: string) => TITLE.get(id) ?? id;
  if (e.from === MAP_HOLDER) return `this address sent to ${t(e.to)}`;
  if (e.to === MAP_HOLDER) return `${t(e.from)} sent this address`;
  if (e.from === PM.eth) return `this address paid ${t(e.to)}`;
  if (e.to === PM.eth) return `${t(e.from)} paid this address`;
  return `${t(e.from)} passed to ${t(e.to)} on this address's trades`;
};

const edgeName = (edgeId: string): string => {
  const e = EDGES.get(edgeId);
  return e ? `${TITLE.get(e.from)} → ${TITLE.get(e.to)}` : edgeId;
};

/** Each arrow once rows read later are merged in (mergeFillRows): a count,
 *  with its receipt over the recounted rows, and the link of an arrow only
 *  those rows use. `ledgerBlock`: `pethMapLedgerBlock` of the first read. */
export function pethMapNewEdge(ctx: PethMapContext, ledgerBlock: string | null): MapCountEdge {
  return (edgeId, n, counted) => ({
    timelineHref: ctx.timelineHref(edgeId),
    receipt: countReceipt(edgeId, edgeName(edgeId), n, counted, ledgerBlock),
  });
}

/** A row's block time in unix seconds: the route sends seconds as a string;
 *  an ISO time is read too. */
export function pethRowAt(r: Pick<PethLedgerRow, "block_timestamp">): number | null {
  const t = r.block_timestamp;
  if (t == null || t === "") return null;
  if (/^\d+$/.test(t)) return Number(t);
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;

const DIGITS = /^\d+$/;

/** The answer's moves where every part the fill reads is well formed: a
 *  `block` null or a decimal integer string, an array of groups, each with a
 *  non-negative integer `rows`, an array of kinds, a first and last each with
 *  a string `tx_hash` and a decimal integer string block number, and legs whose `dir`
 *  is "in" or "out", whose `kind` and `token` are strings, whose `zap_token`
 *  is a string where present, and whose `raw` is a decimal integer string.
 *  Anything else gives null, and the fill reads the rows instead. */
export function parseMoves(m: unknown): PethMoves | null {
  if (m == null || typeof m !== "object") return null;
  const { groups, block } = m as { groups?: unknown; block?: unknown };
  if (!Array.isArray(groups)) return null;
  if (block !== null && !(typeof block === "string" && DIGITS.test(block))) return null;
  const digits = (x: unknown) => typeof x === "string" && DIGITS.test(x);
  const end = (e: unknown) =>
    e != null &&
    typeof e === "object" &&
    typeof (e as PethMoveEnd).tx_hash === "string" &&
    digits((e as PethMoveEnd).block_number);
  for (const g of groups as PethMoveGroup[]) {
    if (g == null || typeof g !== "object") return null;
    if (!Number.isInteger(g.rows) || g.rows < 0 || !Array.isArray(g.kinds) || !Array.isArray(g.legs)) return null;
    if (!end(g.first) || !end(g.last)) return null;
    for (const l of g.legs)
      if (
        l == null ||
        typeof l !== "object" ||
        !digits(l.raw) ||
        (l.dir !== "in" && l.dir !== "out") ||
        typeof l.kind !== "string" ||
        typeof l.token !== "string" ||
        (l.zap_token !== undefined && typeof l.zap_token !== "string")
      )
        return null;
  }
  return m as PethMoves;
}

/** The curve box's via sentence where the zaps traded through it, by what
 *  they did there (THE CURVE'S LINE). */
const CURVE_DOES = {
  bought: "takes the zap router’s WETH into its reserve and mints pETH back",
  sold: "burns the zap router’s pETH and pays WETH out of its reserve",
  both: "takes the zap router’s WETH into its reserve and mints pETH back, or burns pETH and pays out of its reserve",
} as const;

/** One of the zap router's curve trade figures (a `zap_curve` leg): its
 *  token, its event field, and the words of its receipt. */
const ZAP_CURVE = {
  reserveIn: {
    peth: false,
    field: "BcTokensBought · reserveIn",
    words: "the WETH paid into the curve’s reserve",
  },
  bcTokenIn: {
    peth: true,
    field: "BcTokensSold · bcTokenIn",
    words: "the pETH paid in, the fee included",
  },
  bcTokenOut: {
    peth: true,
    field: "BcTokensBought · bcTokenOut",
    words: "the pETH the curve minted",
  },
  reserveOut: {
    peth: false,
    field: "BcTokensSold · reserveOut",
    words: "the WETH paid out of the curve’s reserve",
  },
} as const;
type ZapCurveFigure = keyof typeof ZAP_CURVE;

/** What the zap router's curve figures count, in their receipts' words. */
const ZAP_TRADES = "the zap router’s curve trades in this address’s zaps into or out of pETH, fpETH, vpETH or svpETH";

/** The zap router's curve trades each way, and their fee, summed over a
 *  fill's rows or move groups: each figure's amount and the rows that carry
 *  it. They are the zap router's curve trades in this address's zaps into or
 *  out of pETH, fpETH, vpETH or svpETH (rails-server 1ba3b480; a zap into or
 *  out of POLAR, USDp or GOLDp alone has no row), wider than the row's curve
 *  fee, which counts only zaps with a pETH or fpETH side. `served`: a row or
 *  a group carried them; an older answer carries none, and the curve's box
 *  then states no figure. */
class ZapCurveSums {
  private m = new Map<ZapCurveFigure, { raw: bigint; rows: number }>();
  fee = { raw: ZERO, rows: 0 };
  served = false;
  private figureOf(l: Pick<PethMapLeg, "dir" | "token">): ZapCurveFigure {
    const peth = l.token === "peth";
    return l.dir === "out" ? (peth ? "bcTokenIn" : "reserveIn") : peth ? "bcTokenOut" : "reserveOut";
  }
  private add(legs: readonly (Pick<PethMapLeg, "dir" | "token" | "measure"> & { raw: bigint })[], rows: number) {
    for (const l of legs) {
      if (l.measure === "zap_curve_fee" && l.raw > ZERO)
        this.fee = { raw: this.fee.raw + l.raw, rows: this.fee.rows + rows };
      if (l.measure !== "zap_curve" || l.raw <= ZERO) continue;
      const k = this.figureOf(l);
      const hit = this.m.get(k) ?? { raw: ZERO, rows: 0 };
      this.m.set(k, { raw: hit.raw + l.raw, rows: hit.rows + rows });
    }
  }
  addRow(row: PethLedgerRow, legs: readonly PethMapLeg[]) {
    if (row.zap_curve_reserve_in_raw !== undefined) this.served = true;
    this.add(legs, 1);
  }
  addGroup(g: PethMoveGroup) {
    if (g.legs.some((l) => l.measure === "zap_curve" || l.measure === "zap_curve_fee")) this.served = true;
    this.add(
      g.legs.map((l) => ({ ...l, raw: big(l.raw) })),
      g.rows,
    );
  }
  get(k: ZapCurveFigure): { raw: bigint; rows: number } {
    return this.m.get(k) ?? { raw: ZERO, rows: 0 };
  }
  /** The fee on those trades, with its receipt, or null where none. */
  feeAmount(ctx: PethMapContext, block: string | null, ledger: boolean): MapAmount | null {
    const { raw, rows } = this.fee;
    if (raw <= ZERO) return null;
    const all = ledger && rows > 1 ? `all ${plural(rows, "transaction")}` : plural(rows, "transaction");
    const receipt: MapReceipt = {
      summary: `Bonding curve → Fee router — the fees on ${ZAP_TRADES}, summed over ${all}.`,
      kind: "chain-derived",
      pclass: "indexed",
      via: viaOf(pmEdge(PM.curve, PM.fee)),
      formula: "Σ feeAmount over these transactions",
      rows,
      ...(block ? { source: { block } } : {}),
    };
    return { ...amount(ctx.peth, raw), receipt };
  }
  /** The curve box's two lines: "from the zap router" (WETH into the
   *  reserve, pETH paid in on a sale) and "to the zap router" (pETH minted,
   *  WETH paid out on a sale), each figure with its event field's receipt.
   *  A line with no figure is none. */
  lines(ctx: PethMapContext, block: string | null, ledger: boolean): MapLine[] {
    const side = (words: string, ks: ZapCurveFigure[]): MapLine | null => {
      const amounts = ks
        .filter((k) => this.get(k).raw > ZERO)
        .map((k) => {
          const f = ZAP_CURVE[k];
          const { raw, rows } = this.get(k);
          const all = ledger && rows > 1 ? `all ${plural(rows, "transaction")}` : plural(rows, "transaction");
          const receipt: MapReceipt = {
            summary: `Bonding curve, ${words} — ${f.words}, on ${ZAP_TRADES}, summed over ${all}.`,
            kind: "chain-derived",
            pclass: "indexed",
            via: `${VIA} · ${f.field}`,
            formula: `Σ ${f.field.replace(" · ", ".")} over these transactions`,
            rows,
            ...(block ? { source: { block } } : {}),
          };
          return { ...amount(f.peth ? ctx.peth : ctx.weth, raw), receipt };
        });
      return amounts.length > 0 ? { label: "note", flow: true, text: words, amounts } : null;
    };
    return [
      side("from the zap router", ["reserveIn", "bcTokenIn"]),
      side("to the zap router", ["bcTokenOut", "reserveOut"]),
    ].filter((l): l is MapLine => l != null);
  }
}

export function buildPethMapFill(d: PolarisPethResponse, ctx: PethMapContext): MapFill {
  const ok = (d.status == null || d.status === "ok") && d.ledger?.complete !== false;
  const served = pethPlacesServed(d);
  // Without the ledger, or without places served, the rows say nothing about
  // the arrows: sum none, and mark no box unused.
  const known = ok && served;
  const rows = ok ? (d.rows ?? []) : [];
  const ledgerBlock = pethMapLedgerBlock(d);
  const headBlock = d.head?.block ?? null;
  // A shape-2 answer's move groups, where they pass `parseMoves`: the whole
  // ledger's amounts and counts.
  const moves = known && d.shape === 2 ? parseMoves(d.moves) : null;
  // `counted`: an edge carries ETH inside the ledger's ETH figures.
  const sums = new Map<string, { s: Sums; rows: number; outside?: true; counted?: true }>();
  // The zap router's curve trades each way, from the moves or the rows read.
  const zapCurve = new ZapCurveSums();
  const fillRows: MapFill["rows"] = [];
  // The rows at each box, once per row.
  const boxRows = new Map<string, number>();
  for (const r of rows) {
    const used = new Set<string>();
    if (known) {
      const flows = rowFlows(r, ctx, d.shape);
      fillRows.push(fillRowOf(r, flows));
      if (moves) continue;
      if (d.shape === 2) zapCurve.addRow(r, rowLegs(r, ctx).legs);
      for (const f of flows) {
        const e = sums.get(f.edgeId) ?? { s: new Sums(), rows: 0 };
        if (f.token && f.raw != null) e.s.add(f.token, f.raw);
        if (f.outside && f.raw != null && f.raw > ZERO) e.outside = true;
        if (!f.outside && f.raw != null && f.raw > ZERO) e.counted = true;
        if (!used.has(f.edgeId)) e.rows++;
        used.add(f.edgeId);
        sums.set(f.edgeId, e);
      }
      const boxes = new Set(
        pethMapPlaces(r)
          .map((g) => PM_NODE_OF_PLACE[g.kind])
          .filter(Boolean),
      );
      // An older answer's zap between ETH and another token draws nothing and
      // counts at no box; every other row counts at its places, drawn or not (a
      // liquidation, a pool-share line), as place_counts does on a partial read.
      if (!oldOtherTokenZap(r, ctx, d.shape)) for (const b of boxes) boxRows.set(b, (boxRows.get(b) ?? 0) + 1);
    }
  }

  // Each edge's earliest and latest row: over the rows read, or with moves
  // over the groups' first and last rows.
  const spans = new Map<string, Pick<MapFill["edges"][string], "first" | "last">>();
  const fillGroups: MapFillGroup[] = [];
  if (moves) {
    const read = new Set(fillRows.map((r) => r.id));
    // Each end's block and its group's place in the server's list.
    const posOf = new Map<MapEdgeEnd, { block: bigint; index: number }>();
    const index = new Map(moves.groups.map((g, i) => [g, i]));
    const endOf = (m: PethMoveEnd, g: PethMoveGroup): MapEdgeEnd | undefined => {
      const at = pethRowAt(m);
      if (at == null) return undefined;
      const id = m.tx_hash.toLowerCase();
      // A row the page has not read links to its event page (`later`).
      const end: MapEdgeEnd = { at, id, ...(read.has(id) ? {} : { later: true as const }) };
      posOf.set(end, { block: big(m.block_number), index: index.get(g)! });
      return end;
    };
    // Chain order of two ends. Within one block the server sends no tx index,
    // but it lists its groups in the chain order of their first rows, so two
    // groups' first rows in one block keep that order, the older first, as a
    // full read's spanWith does. Two last rows in one block cannot be
    // ordered so: the group the server lists later counts as the later.
    const before = (a: MapEdgeEnd, b: MapEdgeEnd) => {
      const x = posOf.get(a)!;
      const y = posOf.get(b)!;
      return a.at < b.at || (a.at === b.at && (x.block < y.block || (x.block === y.block && x.index < y.index)));
    };
    // Newest group first, as the rows are read, so each arrow lists its
    // assets in the order a full read would meet them.
    const groups = [...moves.groups].sort((a, b) => {
      const x = big(a.last.block_number);
      const y = big(b.last.block_number);
      return x === y ? 0 : x > y ? -1 : 1;
    });
    for (const g of groups) {
      const flows = legsToFlows(
        g.legs.map((l) => ({ ...l, raw: big(l.raw) })),
        ctx,
      );
      const used = new Set<string>();
      for (const f of flows) {
        const e = sums.get(f.edgeId) ?? { s: new Sums(), rows: 0 };
        if (f.token && f.raw != null) e.s.add(f.token, f.raw);
        if (f.outside && f.raw != null && f.raw > ZERO) e.outside = true;
        if (!f.outside && f.raw != null && f.raw > ZERO) e.counted = true;
        if (!used.has(f.edgeId)) e.rows += g.rows;
        used.add(f.edgeId);
        sums.set(f.edgeId, e);
      }
      zapCurve.addGroup(g);
      const boxes = new Set((g.transfer ? ["transfer"] : g.kinds).map((k) => PM_NODE_OF_PLACE[k]).filter(Boolean));
      for (const b of boxes) boxRows.set(b, (boxRows.get(b) ?? 0) + g.rows);
      const first = endOf(g.first, g);
      const last = endOf(g.last, g);
      for (const id of used) {
        const s = spans.get(id) ?? {};
        spans.set(id, {
          first: first && (!s.first || before(first, s.first)) ? first : s.first,
          last: last && (!s.last || before(s.last, last)) ? last : s.last,
        });
      }
      const assets = assetsOf(flows);
      fillGroups.push({
        edgeIds: Object.keys(assets),
        assets,
        rows: g.rows,
        ...(first ? { first } : {}),
        ...(last ? { last } : {}),
      });
    }
  } else for (const fr of fillRows) for (const id of fr.edgeIds) spans.set(id, spanWith(spans.get(id) ?? {}, fr));

  // With more rows than the page read and no moves, an arrow states the rows
  // read on it and no amount, and each box what 872's place_counts gives for it.
  const total = ok ? (d.total_rows ?? rows.length) : 0;
  const full = rows.length >= total;
  const whole = full || moves != null;
  const sumReceipt = (edgeId: string, name: string, n: number, what: string) =>
    moves ? ledgerReceipt(edgeId, name, n, what, moves.block) : arrowReceipt(edgeId, name, n, what, ledgerBlock);
  const edges: MapFill["edges"] = {};
  for (const e of POLARIS_MAP_LAYOUT.edges) {
    const s = sums.get(e.id);
    if (!s) continue;
    const name = edgeName(e.id);
    const span = spans.get(e.id);
    edges[e.id] = {
      amounts: whole ? s.s.amounts() : [],
      rowCount: s.rows,
      timelineHref: ctx.timelineHref(e.id),
      // Past the first read without moves the arrow is a count, and its
      // receipt says so.
      receipt: whole
        ? withZapEth(e.id, s, sumReceipt(e.id, name, s.rows, edgeWords(e.id)))
        : countReceipt(e.id, name, s.rows, { rows: rows.length, total }, ledgerBlock),
      ...(span?.first ? { first: span.first } : {}),
      ...(span?.last ? { last: span.last } : {}),
    };
  }

  // Each box's count over the whole ledger where the page did not read every
  // row: place_counts counts a row once per place, so a box with several
  // places states its count across them. The server supplies these counts:
  // on an older answer they can include rows the map does not draw (a zap to
  // another token).
  const placeTally = new Map<string, { rows: number; places: number }>();
  for (const c of (ok ? d.place_counts : null) ?? []) {
    const node = PM_NODE_OF_PLACE[c.place.kind];
    if (!node) continue;
    const t = placeTally.get(node) ?? { rows: 0, places: 0 };
    placeTally.set(node, { rows: t.rows + c.rows, places: t.places + 1 });
  }
  const boxCount = (id: string): { rowCount?: number; line?: MapLine } => {
    if (!known) return {};
    if (whole) {
      const n = boxRows.get(id);
      return n ? { rowCount: n } : {};
    }
    const t = placeTally.get(id);
    // The curve: place_counts counts a zap through it under the zap router,
    // so its count, where it has one, is its direct trades alone.
    if (id === PM.curve) {
      const through = edges[pmEdge(PM.zap, PM.curve)] != null;
      const direct = t ? `${plural(t.rows, "direct trade")} in all` : null;
      const zaps = "the zaps through it are counted in the zap router's transactions";
      const text = direct && through ? `${direct}; ${zaps}` : (direct ?? (through ? upperFirst(zaps) : null));
      return text ? { ...(t ? { rowCount: t.rows } : {}), line: { label: "note", amounts: [], text } } : {};
    }
    if (!t) return {};
    const text =
      t.places > 1 && PLACES_WORD[id]
        ? `${plural(t.rows, "transaction")} in all, across ${t.places.toLocaleString("en-US")} ${PLACES_WORD[id]}`
        : `${plural(t.rows, "transaction")} in all`;
    return { rowCount: t.rows, line: { label: "note", amounts: [], text } };
  };

  const nodes: MapFill["nodes"] = {};
  const put = (id: string, lines: (MapLine | null)[], list?: string) => {
    const c = boxCount(id);
    const ls = [...lines, c.line ?? null].filter(
      (l): l is MapLine => l != null && (l.amounts.length > 0 || l.text != null),
    );
    if (ls.length > 0 || c.rowCount != null)
      nodes[id] = {
        lines: ls,
        ...(c.rowCount != null ? { rowCount: c.rowCount } : {}),
        ...(list && ls.some((l) => l.item) ? { list } : {}),
      };
  };
  const inLine = (node: string): MapLine | null => {
    const e = edges[pmEdge(MAP_HOLDER, node)];
    return e && e.amounts.length > 0
      ? {
          label: "in",
          amounts: e.amounts,
          receipt: sumReceipt(
            pmEdge(MAP_HOLDER, node),
            `${TITLE.get(node)}, in`,
            e.rowCount,
            "this address put into it",
          ),
        }
      : null;
  };
  const rc = ctx.receipts;
  const stored = d.ledger != null && d.ledger.complete === null;
  const latest = (blocks: string[]): string | null =>
    blocks.reduce<string | null>((b, x) => (b == null || BigInt(x) > BigInt(b) ? x : b), null);
  const r = d.rollup;

  // The address: what it holds now, each token with its balance's receipt.
  const heldAmounts = (
    [
      [ctx.peth, r.wallet_peth.raw, "peth", r.wallet_peth.block],
      [ctx.fpeth, r.wallet_fpeth.raw, "fpeth", r.wallet_fpeth.block],
      [ctx.vpeth, r.wallet_vpeth.raw, "vpeth", r.wallet_vpeth.block],
      [ctx.svpeth, r.wallet_svpeth?.raw, "svpeth", r.wallet_svpeth?.block],
    ] as const
  )
    .filter(([, raw]) => big(raw) > ZERO)
    .map(([t, raw, what, block]) => ({ ...amount(t, big(raw)), receipt: rc.held(what, block ?? headBlock) }));
  put(MAP_HOLDER, [
    r.wallet_peth.raw == null
      ? { label: "note", amounts: [], text: "Holdings not read" }
      : { label: "now", amounts: heldAmounts },
  ]);

  const cdps = r.cdp_collateral.items ?? [];
  const cdpBlock = latest(cdps.map((c) => c.as_of_block));
  put(
    PM.cdp,
    [
      inLine(PM.cdp),
      cdps.length > 0 && r.cdp_collateral.raw != null
        ? {
            label: "now",
            amounts: [amount(ctx.peth, big(r.cdp_collateral.raw))],
            receipt: rc.cdpTotal(stored, cdpBlock),
          }
        : null,
      ...cdps.map((c) => {
        const text = `${ctx.marketSymbol[c.market] ?? c.market} CDP #${c.cdp_id}`;
        return {
          label: "note" as const,
          text,
          amounts: [amount(ctx.peth, big(c.coll_raw))],
          receipt: rc.cdp(c.market, c.cdp_id, c.as_of_block, c.as_of_tx),
          item: pethItemKey("cdp", c.market, c.cdp_id) ?? undefined,
        };
      }),
      cdps.length > 0 ? { label: "note", amounts: [], text: "At each CDP's last touch" } : null,
    ],
    listSummary(
      cdps.length,
      "CDP",
      "CDPs",
      cdps.map((c) => ctx.marketSymbol[c.market] ?? c.market),
    ),
  );

  const sps = r.sp_peth.items ?? [];
  put(
    PM.sp,
    [
      inLine(PM.sp),
      sps.length > 0 && r.sp_peth.raw != null
        ? {
            label: "now",
            amounts: [amount(ctx.peth, big(r.sp_peth.raw))],
            receipt: rc.spTotal(stored, latest(sps.map((x) => x.as_of_block))),
          }
        : null,
      ...sps.map((s) => {
        const text = `${ctx.marketSymbol[s.market] ?? s.market} deposit #${s.token_id}`;
        return {
          label: "note" as const,
          text,
          amounts: [amount(ctx.peth, big(s.peth_raw))],
          receipt: rc.sp(s.market, s.token_id, s.as_of_block, s.as_of_tx),
          item: pethItemKey("sp_deposit", s.market, s.token_id) ?? undefined,
        };
      }),
    ],
    listSummary(
      sps.length,
      "deposit",
      "deposits",
      sps.map((s) => ctx.marketSymbol[s.market] ?? s.market),
    ),
  );

  const loans = r.loans_fpeth.items ?? [];
  put(
    PM.loan,
    [
      inLine(PM.loan),
      loans.length > 0 && r.loans_fpeth.raw != null
        ? {
            label: "now",
            amounts: [amount(ctx.fpeth, big(r.loans_fpeth.raw))],
            receipt: rc.loanTotal(stored, null),
          }
        : null,
      ...loans.map((l) => {
        const text = `${POLARIS_LOAN_ONE} #${l.loan_id}`;
        return {
          label: "note" as const,
          text,
          amounts: [amount(ctx.fpeth, big(l.fpeth_raw))],
          receipt: rc.loan(l.loan_id),
          item: pethItemKey("loan", undefined, l.loan_id) ?? undefined,
        };
      }),
    ],
    listSummary(loans.length, POLARIS_LOAN_ONE, POLARIS_LOAN_NAME, []),
  );

  const lps = r.lp.filter((x) => big(x.lp_balance_raw) > ZERO);
  const share = lps.reduce((s, x) => s + big(x.peth_share_raw), ZERO);
  put(PM.pools, [
    inLine(PM.pools),
    lps.length > 0
      ? {
          label: "now",
          amounts: [amount(ctx.peth, share)],
          receipt: rc.lpTotal(lps[0].block ?? headBlock),
        }
      : null,
    ...(lps.length > 1
      ? lps.map((x) => {
          const text = ctx.venueLabel[x.venue] ?? x.venue;
          return {
            label: "note" as const,
            text,
            amounts: [amount(ctx.peth, big(x.peth_share_raw))],
            receipt: rc.lp(x.venue, x.block ?? headBlock),
          };
        })
      : []),
  ]);

  const sv = r.wallet_svpeth;
  const owed = sv ? svpethRewardsOwed(sv.raw, sv.total_supply_raw, sv.router_claimable_raw) : null;
  put(PM.svpeth, [
    inLine(PM.svpeth),
    sv?.raw != null && big(sv.raw) > ZERO
      ? {
          label: "now",
          amounts: [amount(ctx.svpeth, big(sv.raw))],
          receipt: rc.held("svpeth", sv.block ?? headBlock),
        }
      : null,
    sv?.vpeth_raw != null && big(sv.vpeth_raw) > ZERO
      ? {
          label: "note",
          text: "Converts to",
          amounts: [amount(ctx.vpeth, big(sv.vpeth_raw))],
          receipt: rc.held("svpethVpeth", sv.block ?? headBlock),
        }
      : null,
    // The pETH rewards owed to its shares that the fee router has not
    // forwarded: an estimate (lib/polaris/svpeth-rewards.ts).
    owed != null
      ? {
          label: "note",
          sentence: true,
          text: SVPETH_REWARDS_WORDS.before,
          after: SVPETH_REWARDS_WORDS.after,
          amounts: [amount(ctx.peth, owed)],
          receipt: rc.held("svpethRewards", sv?.block ?? headBlock),
        }
      : null,
    // Where its vpETH goes; Morpho Blue keeps its box, unused unless the
    // address moved vpETH there.
    { label: "note", amounts: [], text: "The vault supplies its vpETH to Morpho Blue." },
  ]);

  // The bonding curve, used through the zap or direct: what it does and its
  // fee to the fee router, one line in its box, and the zap router's trades
  // with it each way (THE CURVE'S LINE).
  const feeEdge = edges[pmEdge(PM.curve, PM.fee)];
  const through = edges[pmEdge(PM.zap, PM.curve)] != null;
  const curveUsed =
    through || [pmEdge(MAP_HOLDER, PM.curve), pmEdge(PM.curve, MAP_HOLDER)].some((id) => edges[id] != null);
  // What the zaps did through the curve: where the server sends the trades
  // and every row is summed, buys where the zap router's reserveIn is above
  // zero and sales where its bcTokenIn is. Otherwise buys are assumed, and a
  // sale is any row read with bcTokenIn, or ETH the zap router paid this
  // address inside the ETH figures (zap router → ETH, its uncounted vpETH and
  // svpETH exits left out). That fallback's limit: a zap from fpETH to ETH
  // is counted there too, and may not have sold through the curve.
  const tradesRead = whole && zapCurve.served;
  const bought = zapCurve.get("reserveIn").raw > ZERO || !tradesRead;
  const sold =
    zapCurve.get("bcTokenIn").raw > ZERO || (!tradesRead && sums.get(pmEdge(PM.zap, PM.eth))?.counted === true);
  const does = through ? CURVE_DOES[sold ? (bought ? "both" : "sold") : "bought"] : "mints and burns pETH";
  const curveBlock = moves ? moves.block : ledgerBlock;
  // The fee: on the zap router's trades where they are read (a direct trade's
  // fee is then not in it), else the curve → fee router edge's.
  const zapFee = through && tradesRead ? zapCurve.feeAmount(ctx, curveBlock, moves != null) : null;
  const fee =
    zapFee != null
      ? { amounts: [zapFee], receipt: undefined }
      : feeEdge && feeEdge.amounts.length > 0
        ? { amounts: feeEdge.amounts, receipt: feeEdge.receipt }
        : null;
  put(PM.zap, []);
  put(PM.curve, [
    ...(through && whole ? zapCurve.lines(ctx, curveBlock, moves != null) : []),
    !curveUsed
      ? null
      : fee
        ? {
            label: "note",
            via: true,
            text: `${does};`,
            amounts: fee.amounts,
            ...(fee.receipt ? { receipt: fee.receipt } : {}),
            after: "in fees went to the fee router",
          }
        : { label: "note", via: true, text: does, amounts: [] },
  ]);
  put(PM.outside, []);
  put(PM.splitter, [inLine(PM.splitter)]);
  put(PM.morpho, [inLine(PM.morpho)]);
  put(PM.fee, [{ label: "note", amounts: [], text: "Rewards back to this address: not read yet" }]);

  return {
    subject: {
      address: d.address,
      chain: ctx.chain,
      asOf: { block: headBlock ?? ledgerBlock, time: d.ledger?.scanned_to_timestamp ?? null },
    },
    nodes,
    edges,
    rows: fillRows,
    counted: { rows: rows.length, total },
    ...(moves ? { totals: "ledger" as const, groups: fillGroups } : {}),
    ...(known ? {} : { edgesUnknown: true as const }),
  };
}
