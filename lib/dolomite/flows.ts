// Lifetime flows for a Dolomite account, Account.Info = (owner, account
// number): the page's rows replayed into the day rows the Lifetime flows panel
// reads (lib/shared/flows-timeline.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Dolomite").
// ----------------------------------------------------------------------------
// An account holds one SIGNED balance per market: above zero it supplies,
// below zero it owes (the core has no Borrow action), and every market counts
// against one margin line. So the panel is in USD with an asset per market,
// as Compound V2's is. Each row states its market's balance just before and
// after it as the core held it: the par before and after × the market's index
// at the row's block (lib/sources/api/dolomite-timeline.ts). Par is constant
// between two rows of a market, so per market, signed:
//
//     before − after at the market's last row = interest (earned above zero,
//                                               accrued below)
//     after − before                          = the act (the row's deltaWei)
//
// An act that crosses zero splits there: a withdrawal past the balance is
// Withdrawn up to zero and Borrowed past it, a deposit into a debt Repaid up
// to zero and Deposited past it. The act's line is named by the row's kind
// (deposit, withdraw, transfer, trade, liquidation) and the side it lands on.
// A trade moves value between two markets of the account: what it sold leaves
// one market (Sold in trades) and what it bought enters the other (Bought in
// trades); no token enters or leaves Dolomite.
//
// Between rows a balance grows by its market's index (`FlowIndexes`, basis
// "dolomite-rows"): every row carries the market's supply and borrow index at
// its block, so a balance on a later day is the recorded one × the index then
// ÷ the index at the row, the index running in a straight line from one of the
// account's rows on the market to the next; after the last, to the live read
// (wei ÷ par now), else at the market's rate now.
//
// Prices: each row at Dolomite's oracle price at or before its block where the
// route serves it (`oraclePrice`), else the market's price that day in the
// shared daily price store (the last LogOraclePrice of the day; every block
// with an event on a market carries one), else the store's last price before
// it, else the nearest priced row's; between events the store's price for the
// day, else the last one carried (`seriesCarry`); today's is the live read's.
//
// Pure: tested offline in scripts/verify/verify-dolomite-flows.ts.

import type { BaseActivityEvent, DolomiteContext, DolomiteEventType } from "@/lib/shared/types/event-shape";
import { isDolomiteEvent } from "@/lib/shared/types/event-shape";
import type { AssetBalance, FocusEvent } from "@/lib/shared/flow-focus";
import type {
  FlowBucket,
  FlowEvent,
  FlowIndexes,
  FlowLeg,
  FlowSide,
  FlowTimeline,
  FlowWords,
} from "@/lib/shared/flows-timeline";
import { daysFromEvents, flowLeg, livePriced, STALE_DAYS } from "@/lib/shared/flows-timeline";
import { centsOf, shownUsd } from "@/lib/shared/shown-usd";
import { externalActor } from "@/lib/shared/external-actor";
import { nearestRead, type DatedRead } from "@/lib/shared/near-price";

const DAY_S = 86_400;
/** Dolomite's year for its rates (lib/dolomite/asset-catalog.ts). */
const ONE_YEAR_S = 31_536_000;
const DUST = 1e-12;

/** Bucket keys. */
export const DL = {
  deposited: "dl-deposited",
  received: "dl-received",
  bought: "dl-bought",
  seizedIn: "dl-seized-in",
  earned: "dl-earned",
  withdrawn: "dl-withdrawn",
  sent: "dl-sent",
  sold: "dl-sold",
  seized: "dl-seized",
  paidOut: "dl-paid-out",
  borrowed: "dl-borrowed",
  borrowedSent: "dl-borrowed-sent",
  borrowedTrade: "dl-borrowed-trade",
  borrowedLiq: "dl-borrowed-liq",
  accrued: "dl-accrued",
  repaid: "dl-repaid",
  repaidTransfer: "dl-repaid-transfer",
  repaidTrade: "dl-repaid-trade",
  liquidated: "dl-liquidated",
  writtenOff: "dl-written-off",
} as const;

const SUPPLY_KEYS = new Set<string>([
  DL.deposited,
  DL.received,
  DL.bought,
  DL.seizedIn,
  DL.earned,
  DL.withdrawn,
  DL.sent,
  DL.sold,
  DL.seized,
  DL.paidOut,
]);
const OUT_KEYS = new Set<string>([
  DL.withdrawn,
  DL.sent,
  DL.sold,
  DL.seized,
  DL.paidOut,
  DL.repaid,
  DL.repaidTransfer,
  DL.repaidTrade,
  DL.liquidated,
  DL.writtenOff,
]);
const ACCRUAL_KEYS = new Set<string>([DL.earned, DL.accrued]);

/** Every bucket the family can fill, in drawing order. */
const BUCKETS: FlowBucket[] = [
  { key: DL.deposited, label: "Deposited", event: "Deposit", side: "collateral", dir: "in" },
  {
    key: DL.received,
    label: "Received by transfer",
    event: "Received",
    side: "collateral",
    dir: "in",
    hatch: "grid",
  },
  { key: DL.bought, label: "Bought in trades", event: "Trade", side: "collateral", dir: "in", hatch: "checker" },
  {
    key: DL.seizedIn,
    label: "Seized as liquidator",
    event: "Seized collateral received",
    side: "collateral",
    dir: "in",
    hatch: "horizontal",
  },
  // Interest is dashed (rails-ops reference/lifetime-flows-scrubber.md): the
  // event's words name none, since it moves on most events.
  {
    key: DL.earned,
    label: "Interest earned",
    event: "",
    flow: "interest",
    side: "collateral",
    dir: "in",
    hatch: "dashes",
  },
  { key: DL.withdrawn, label: "Withdrawn", event: "Withdraw", side: "collateral", dir: "out" },
  { key: DL.sent, label: "Sent by transfer", event: "Sent", side: "collateral", dir: "out", hatch: "dots" },
  { key: DL.sold, label: "Sold in trades", event: "Trade", side: "collateral", dir: "out", hatch: "vertical" },
  {
    key: DL.seized,
    label: "Seized in liquidations",
    event: "Collateral seized",
    side: "collateral",
    dir: "out",
    tone: "liquidation",
    hatch: "forward",
    link: "liquidation",
  },
  {
    key: DL.paidOut,
    label: "Paid as liquidator",
    event: "Liquidation payout",
    side: "collateral",
    dir: "out",
    hatch: "cross",
  },
  { key: DL.borrowed, label: "Borrowed", event: "Borrow", side: "debt", dir: "in" },
  {
    key: DL.borrowedSent,
    label: "Borrowed to send by transfer",
    event: "Borrow (sent)",
    side: "debt",
    dir: "in",
    hatch: "grid",
  },
  { key: DL.borrowedTrade, label: "Borrowed in trades", event: "Trade", side: "debt", dir: "in", hatch: "checker" },
  {
    key: DL.borrowedLiq,
    label: "Borrowed to liquidate",
    event: "Liquidation payout",
    side: "debt",
    dir: "in",
    hatch: "horizontal",
  },
  { key: DL.accrued, label: "Interest accrued", event: "", flow: "interest", side: "debt", dir: "in", hatch: "dashes" },
  { key: DL.repaid, label: "Repaid", event: "Repay", side: "debt", dir: "out" },
  {
    key: DL.repaidTransfer,
    label: "Repaid by a transfer in",
    event: "Repay (received)",
    side: "debt",
    dir: "out",
    hatch: "dots",
  },
  { key: DL.repaidTrade, label: "Repaid by trades", event: "Trade", side: "debt", dir: "out", hatch: "vertical" },
  {
    key: DL.liquidated,
    label: "Repaid by liquidators",
    event: "Liquidated",
    side: "debt",
    dir: "out",
    tone: "liquidation",
    hatch: "forward",
    link: "liquidation",
  },
  {
    key: DL.writtenOff,
    label: "Written off by vaporization",
    event: "Vaporized",
    side: "debt",
    dir: "out",
    tone: "liquidation",
    hatch: "cross",
    link: "liquidation",
  },
];

/** Each kind's lines: a rise lands on [collateral in, debt out], a fall on
 *  [collateral out, debt in]. Every kind but a transfer or a trade moves one
 *  way; its other pair is there for completeness and named for the nearest
 *  act (on 1 Oct 2026 no row moved the other way). */
const ACT: Record<Exclude<DolomiteEventType, "call">, { up: [string, string]; down: [string, string] }> = {
  deposit: { up: [DL.deposited, DL.repaid], down: [DL.withdrawn, DL.borrowed] },
  withdraw: { up: [DL.deposited, DL.repaid], down: [DL.withdrawn, DL.borrowed] },
  transfer_in: { up: [DL.received, DL.repaidTransfer], down: [DL.sent, DL.borrowedSent] },
  transfer_out: { up: [DL.received, DL.repaidTransfer], down: [DL.sent, DL.borrowedSent] },
  trade_taker: { up: [DL.bought, DL.repaidTrade], down: [DL.sold, DL.borrowedTrade] },
  trade_maker: { up: [DL.bought, DL.repaidTrade], down: [DL.sold, DL.borrowedTrade] },
  // The borrower's two legs: its debt repaid by the liquidator, its
  // collateral taken.
  liquidation: { up: [DL.deposited, DL.liquidated], down: [DL.seized, DL.borrowed] },
  seize_out: { up: [DL.deposited, DL.liquidated], down: [DL.seized, DL.borrowed] },
  // The liquidator's two legs: the collateral it took, the debt it paid.
  seize_in: { up: [DL.seizedIn, DL.repaid], down: [DL.paidOut, DL.borrowedLiq] },
  liquidation_payout: { up: [DL.seizedIn, DL.repaid], down: [DL.paidOut, DL.borrowedLiq] },
  vaporize: { up: [DL.deposited, DL.writtenOff], down: [DL.seized, DL.borrowed] },
};

/** Every line the family can draw, in drawing order. */
export const dolomiteFlowBuckets = (): FlowBucket[] => BUCKETS;

const LIQ_KINDS = new Set<DolomiteEventType>(["liquidation", "seize_out", "vaporize"]);

/** A row of the account's liquidation, a vaporization included. */
export const isDolomiteLiquidation = (kind: DolomiteEventType): boolean => LIQ_KINDS.has(kind);

/** One row as the replay reads it: token amounts in whole tokens, signed
 *  (below zero is debt). */
export interface DolomiteFlowRow {
  id: string;
  /** Unix seconds. */
  ts: number;
  block: number;
  tx: string;
  kind: Exclude<DolomiteEventType, "call">;
  /** The market id, the asset of the model. */
  market: string;
  symbol: string;
  /** The market's token, for its icon. */
  token?: string;
  decimals: number;
  /** The market's balance just before and after the row, signed. */
  before: number;
  after: number;
  /** The same two in every digit. */
  exact?: { before?: string; after?: string };
  /** The market's supply and borrow index at the row's block. */
  supplyIndex: number;
  borrowIndex: number;
  /** The row's deltaWei, signed, for the checks. */
  amount: number | null;
  /** USD per token at or before the row's block, where the route served it. */
  price: number | null;
  /** Whether the account's owner made the transaction (false: a liquidator,
   *  another wallet's transfer in). */
  byOwner: boolean;
  /** A transfer to or from another account of the same owner. */
  ownTransfer: boolean;
}

const num = (s: string | undefined | null): number | null => {
  if (s == null || s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** The page's rows as the replay reads them, oldest first. Null where a row
 *  that moves a balance carries no index (a payload from before the route sent
 *  them): the replay then cannot state the balances the core held. */
export function dolomiteFlowRows(events: readonly BaseActivityEvent[], owner: string): DolomiteFlowRow[] | null {
  const list = events.filter(isDolomiteEvent);
  // The route answers in chain order; a list handed newest first is turned.
  const asc = list.length > 1 && list[0].blockNumber > list[list.length - 1].blockNumber ? [...list].reverse() : list;
  const sorted = asc
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.blockNumber - b.e.blockNumber || a.i - b.i)
    .map((x) => x.e);
  const out: DolomiteFlowRow[] = [];
  const w = owner.toLowerCase();
  for (const e of sorted) {
    const c: DolomiteContext = e.context.data;
    if (c.eventType === "call" || c.marketId < 0) continue;
    const before = num(c.balanceBefore);
    const after = num(c.balanceAfter);
    const si = num(c.index?.supply);
    const bi = num(c.index?.borrow);
    if (before == null || after == null || si == null || bi == null || !(si > 0) || !(bi > 0)) return null;
    const isTransfer = c.eventType === "transfer_in" || c.eventType === "transfer_out";
    out.push({
      id: e.id,
      ts: e.timestamp,
      block: e.blockNumber,
      tx: e.txHash,
      kind: c.eventType,
      market: String(c.marketId),
      symbol: c.marketSymbol,
      ...(c.marketToken ? { token: c.marketToken } : {}),
      decimals: c.decimals,
      before,
      after,
      exact: { before: c.balanceBefore, after: c.balanceAfter },
      supplyIndex: si / 1e18,
      borrowIndex: bi / 1e18,
      amount: num(c.weiDelta),
      price: c.oraclePrice?.usd != null && c.oraclePrice.usd > 0 ? c.oraclePrice.usd : null,
      byOwner:
        LIQ_KINDS.has(c.eventType) || c.eventType === "seize_in" || c.eventType === "liquidation_payout"
          ? false
          : c.eventType === "transfer_in" && c.counterparty != null && c.counterparty !== w
            ? false
            : externalActor({ txFrom: c.txFrom, poolCaller: c.caller }, w) == null,
      ownTransfer: isTransfer && c.counterparty != null && c.counterparty === w,
    });
  }
  return out;
}

/** The daily price store's series key for a market (rails-ops
 *  reference/daily-prices.md). */
export const dolomiteSeriesKey = (marketId: string | number) => `dolomite:${marketId}`;

/** What the page's live read states now, per market. */
export interface DolomiteLiveMarket {
  /** The signed balance now (wei, whole tokens). */
  balance: number;
  /** The market's supply or borrow index now (wei ÷ par), on the balance's
   *  side; null where the account holds nothing. */
  supplyIndex: number | null;
  borrowIndex: number | null;
  price: number | null;
  /** The block the live read stands at, where it names one (ui-jobs 743). */
  block?: number | null;
  /** Yearly rates as fractions. */
  supplyApr: number | null;
  borrowApr: number | null;
}

export interface DolomiteFlowOptions {
  /** Unix seconds now; the page's clock. */
  now: number;
  /** The live read by market id; null where it has not landed or failed (a
   *  market it does not list is held at zero). */
  live: Record<string, DolomiteLiveMarket> | null;
  /** A daily price per market, [UTC day, USD] ascending (the shared daily
   *  price store's): a row the route did not price takes its day's. */
  dailyPrices?: Record<string, [number, number][]>;
  /** The block each daily price was read at, by market and day (ui-jobs 743). */
  dailyBlocks?: Record<string, Record<number, number>>;
}

/** How a row's price was found. */
export type DolomitePriceBasis = "block" | "day" | "live" | "carried" | "nearest" | "latest" | "none";

/** A replayed row: its legs in tokens and the market's balances after it. */
export interface DolomiteReplayed {
  ev: DolomiteFlowRow;
  price: number;
  basis: DolomitePriceBasis;
  /** Where a price not read at the row's block stands: the store's day, or
   *  the nearest priced row's block (ui-jobs 743). */
  priceDay?: number;
  priceBlock?: number;
  /** With no price: the day of the nearest one, more than 7 days away. */
  farDay?: number;
  legs: { bucket: string; amount: number }[];
  /** The market's supply and debt after the row (magnitudes). */
  supply: number;
  debt: number;
}

/** The store's price for `day`, or the last before it. */
function storeOn(obs: [number, number][] | undefined, day: number): { usd: number; day: number } | null {
  if (!obs || obs.length === 0 || obs[0][0] > day) return null;
  let lo = 0;
  let hi = obs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (obs[mid][0] <= day) lo = mid;
    else hi = mid - 1;
  }
  return obs[lo][1] > 0 ? { usd: obs[lo][1], day: obs[lo][0] } : null;
}

/** The price each row is valued at, and how it was found. */
type RowPrice = Pick<DolomiteReplayed, "price" | "basis" | "priceDay" | "priceBlock" | "farDay">;

interface PriceRead extends DatedRead {
  day: number;
  usd: number;
  block: number | null;
  from: "row" | "store" | "live";
}

/** The price nearest an event in time on its market, within 7 days
 *  (near-price.ts): a row's at its block, a day's close in the store, or the
 *  latest read's. */
function dolomitePriceAt(rows: readonly DolomiteFlowRow[], o: DolomiteFlowOptions) {
  const today = Math.floor(o.now / DAY_S);
  const lists = new Map<string, PriceRead[]>();
  const listOf = (m: string): PriceRead[] => {
    let list = lists.get(m);
    if (!list) {
      list = [];
      for (const r of rows)
        if (r.market === m && r.price != null)
          list.push({ at: r.ts, day: Math.floor(r.ts / DAY_S), usd: r.price, block: r.block, from: "row" });
      for (const [day, usd] of o.dailyPrices?.[m] ?? [])
        if (usd > 0)
          list.push({
            at: Math.min((day + 1) * DAY_S, o.now),
            day,
            usd,
            block: o.dailyBlocks?.[m]?.[day] ?? null,
            from: "store",
          });
      const live = o.live?.[m];
      if (live?.price != null && live.price > 0)
        list.push({ at: o.now, day: today, usd: live.price, block: live.block ?? null, from: "live" });
      list.sort((a, b) => a.at - b.at);
      lists.set(m, list);
    }
    return list;
  };
  return (m: string, ts: number) => nearestRead(listOf(m), ts);
}

function pricesFor(rows: DolomiteFlowRow[], o: DolomiteFlowOptions): RowPrice[] {
  const today = Math.floor(o.now / DAY_S);
  const near = dolomitePriceAt(rows, o);
  return rows.map((r): RowPrice => {
    if (r.price != null) return { price: r.price, basis: "block" };
    const day = Math.floor(r.ts / DAY_S);
    const s = storeOn(o.dailyPrices?.[r.market], day);
    const sb = s ? o.dailyBlocks?.[r.market]?.[s.day] : undefined;
    if (s && s.day === day)
      return { price: s.usd, basis: "day", priceDay: s.day, ...(sb != null ? { priceBlock: sb } : {}) };
    const lv = o.live?.[r.market];
    if (day >= today && lv?.price != null && lv.price > 0)
      return { price: lv.price, basis: "live", ...(lv.block != null ? { priceBlock: lv.block } : {}) };
    const { read, far } = near(r.market, r.ts);
    if (!read) return { price: 0, basis: "none", ...(far ? { farDay: far.day } : {}) };
    return {
      price: read.usd,
      basis: read.from === "live" ? "latest" : read.from === "store" && read.day < day ? "carried" : "nearest",
      ...(read.from === "store" ? { priceDay: read.day } : {}),
      ...(read.block != null ? { priceBlock: read.block } : {}),
    };
  });
}

/** A row's leg with its parts (ui-jobs 743): Dolomite's oracle price at or
 *  before the row's block; else the day's close in the daily store, or the
 *  nearest price within 7 days, both named; the latest read's on another
 *  basis. A row with none is left out of the dollar figures. */
function dolomiteLeg(r: DolomiteReplayed, l: { bucket: string; amount: number }): FlowLeg {
  return flowLeg({
    bucket: l.bucket,
    amount: l.amount,
    symbol: r.ev.symbol,
    price: r.basis === "none" ? null : r.price,
    block: r.basis === "block" ? r.ev.block : (r.priceBlock ?? null),
    priceNote: dolomitePriceNote(r, r.ev.block),
    ...(r.basis === "latest" || r.basis === "live" ? { basis: DOLOMITE_TODAY_BASIS } : {}),
    ...(ACCRUAL_KEYS.has(l.bucket) ? { accrual: true } : {}),
    ...(r.basis === "none" ? { leftOut: 1 } : {}),
  });
}

/** A UTC day in words. */
const dayWords = (d: number) =>
  new Date(d * 86_400_000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** A row's price in words, against the block `at` the figure stands at. */
function dolomitePriceNote(r: DolomiteReplayed, at: number): string {
  const n = (b: number) => b.toLocaleString("en-US");
  const oracle = `Dolomite's oracle price for ${r.ev.symbol}`;
  if (r.basis === "none")
    return r.farDay != null
      ? `no price: the nearest one read for ${r.ev.symbol} is from ${dayWords(r.farDay)}, more than 7 days from this event`
      : `no price: none is stored for ${r.ev.symbol} within 7 days of this event`;
  return r.basis === "block" && r.ev.block === at
    ? `${oracle}, the last LogOraclePrice at or before block ${n(r.ev.block)}`
    : r.basis === "block"
      ? `${oracle}, the last LogOraclePrice at or before block ${n(r.ev.block)}; this event is at block ${n(at)}`
      : r.basis === "day" || r.basis === "carried"
        ? `${oracle}, ${r.priceBlock != null ? `price at block ${n(r.priceBlock)}` : "a block the daily store's route does not name"}, the close of ${dayWords(r.priceDay ?? Math.floor(r.ev.ts / DAY_S))}; this event is at block ${n(at)}`
        : r.basis === "nearest"
          ? `${oracle}, ${r.priceBlock != null ? `price at block ${n(r.priceBlock)}` : "at a block this read does not name"}, the nearest read; this event is at block ${n(at)}`
          : r.priceBlock != null
            ? `${oracle}, price at the latest read, block ${n(r.priceBlock)}; this event is at block ${n(at)}`
            : `${oracle}, price at the latest read, which names no block; this event is at block ${n(at)}`;
}

/** The basis a leg at the latest read's price stands on, and the family's. */
const DOLOMITE_TODAY_BASIS = "the latest read's price";
const DOLOMITE_BLOCK_BASIS = "each row's price";

/** Why a row's figures are not at its block's price, by how its price was found. */
const UNSURE_WHY: Partial<Record<DolomitePriceBasis, string>> = {
  carried: "priced at the last stored close before its day, within 7 days: no price is stored for the day.",
  live: "priced at the latest read's price: no price is stored for its day yet.",
  nearest: "priced at the nearest read, within 7 days: no price is stored for its day.",
  latest: "priced at the latest read's price, a later one within 7 days: none nearer is stored.",
  none: "left out of the dollar figures: no price is stored within 7 days of it.",
};

/** The per-row replay. */
export function replayDolomite(rows: DolomiteFlowRow[], o: DolomiteFlowOptions): DolomiteReplayed[] {
  const prices = pricesFor(rows, o);
  const last = new Map<string, number>();
  return rows.map((ev, i) => {
    const m = ev.market;
    const legs: { bucket: string; amount: number }[] = [];
    const add = (bucket: string, amount: number) => {
      if (Math.abs(amount) > DUST) legs.push({ bucket, amount });
    };
    const prior = last.get(m) ?? 0;
    // Interest since the market's last row: the par did not move, so the
    // balance before sits on the same side of zero as the last one.
    if (prior > 0 || ev.before > 0) add(DL.earned, ev.before - prior);
    else if (prior < 0 || ev.before < 0) add(DL.accrued, -ev.before + prior);
    // The act, split where it crosses zero.
    const { before: b, after: a } = ev;
    const lines = a >= b ? ACT[ev.kind].up : ACT[ev.kind].down;
    if (a >= b) {
      // A rise: the debt part first (up to zero), then the supply part.
      const debtPart = b < 0 ? Math.min(a, 0) - b : 0;
      const supplyPart = a > 0 ? a - Math.max(b, 0) : 0;
      add(lines[1], debtPart);
      add(lines[0], supplyPart);
    } else {
      const supplyPart = b > 0 ? b - Math.max(a, 0) : 0;
      const debtPart = a < 0 ? Math.min(b, 0) - a : 0;
      add(lines[0], supplyPart);
      add(lines[1], debtPart);
    }
    last.set(m, a);
    return {
      ev,
      price: prices[i].price,
      basis: prices[i].basis,
      ...(prices[i].priceDay != null ? { priceDay: prices[i].priceDay } : {}),
      ...(prices[i].priceBlock != null ? { priceBlock: prices[i].priceBlock } : {}),
      ...(prices[i].farDay != null ? { farDay: prices[i].farDay } : {}),
      legs,
      supply: Math.max(a, 0),
      debt: Math.max(-a, 0),
    };
  });
}

// ── The indexes between rows ────────────────────────────────────────────────

type Knot = [ts: number, index: number];

/** A market's index at `ts`: a straight line between the knots, flat before
 *  the first, and past the last at `apr` (simple) where given, else flat. */
function indexAt(knots: Knot[], ts: number, apr: number | null): number | null {
  if (knots.length === 0) return null;
  if (ts <= knots[0][0]) return knots[0][1];
  let lo = 0;
  let hi = knots.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (knots[mid][0] <= ts) lo = mid;
    else hi = mid - 1;
  }
  const [t0, i0] = knots[lo];
  const next = knots[lo + 1];
  if (!next) return i0 * (1 + (apr ?? 0) * ((ts - t0) / ONE_YEAR_S));
  const [t1, i1] = next;
  return t1 > t0 ? i0 + ((i1 - i0) * (ts - t0)) / (t1 - t0) : i1;
}

/** Each market's supply and borrow index knots: one per row, and now from
 *  the live read where it states the market's side. */
export interface DolomiteIndexes {
  supply: Map<string, Knot[]>;
  borrow: Map<string, Knot[]>;
  supplyApr: Map<string, number | null>;
  borrowApr: Map<string, number | null>;
}

function dolomiteIndexes(replayed: DolomiteReplayed[], o: DolomiteFlowOptions): DolomiteIndexes {
  const supply = new Map<string, Knot[]>();
  const borrow = new Map<string, Knot[]>();
  const push = (map: Map<string, Knot[]>, m: string, k: Knot) => {
    const list = map.get(m) ?? [];
    // One block's rows share the index: keep the knots strictly rising in time.
    if (list.length > 0 && list[list.length - 1][0] >= k[0]) list[list.length - 1] = k;
    else list.push(k);
    map.set(m, list);
  };
  const lastTs = new Map<string, number>();
  for (const r of replayed) {
    push(supply, r.ev.market, [r.ev.ts, r.ev.supplyIndex]);
    push(borrow, r.ev.market, [r.ev.ts, r.ev.borrowIndex]);
    lastTs.set(r.ev.market, r.ev.ts);
  }
  for (const [m, ts] of lastTs) {
    const l = o.live?.[m];
    if (!l || !(o.now > ts)) continue;
    if (l.supplyIndex != null && l.supplyIndex > 0) push(supply, m, [o.now, l.supplyIndex]);
    if (l.borrowIndex != null && l.borrowIndex > 0) push(borrow, m, [o.now, l.borrowIndex]);
  }
  const supplyApr = new Map<string, number | null>();
  const borrowApr = new Map<string, number | null>();
  for (const m of lastTs.keys()) {
    supplyApr.set(m, o.live?.[m]?.supplyApr ?? null);
    borrowApr.set(m, o.live?.[m]?.borrowApr ?? null);
  }
  return { supply, borrow, supplyApr, borrowApr };
}

/** A balance a row recorded at `anchorTs`, at `ts`: grown by its market's
 *  index since. */
function grownAt(ix: DolomiteIndexes, market: string, side: FlowSide, recorded: number, anchorTs: number, ts: number) {
  if (!(recorded > 0) || ts <= anchorTs) return recorded;
  const knots = (side === "collateral" ? ix.supply : ix.borrow).get(market) ?? [];
  const apr = (side === "collateral" ? ix.supplyApr : ix.borrowApr).get(market) ?? null;
  const at = indexAt(knots, ts, apr);
  const anchor = indexAt(knots, anchorTs, apr);
  return at != null && anchor != null && anchor > 0 ? (recorded * at) / anchor : recorded;
}

// ── The timeline ────────────────────────────────────────────────────────────

/** The replay with its indexes, for the timeline, the cards and the tests. */
export interface DolomiteFlowReplay {
  replayed: DolomiteReplayed[];
  indexes: DolomiteIndexes;
  /** Whether any balance went below zero: else the panel draws one bar. */
  borrower: boolean;
}

export function dolomiteFlowReplay(rows: DolomiteFlowRow[], o: DolomiteFlowOptions): DolomiteFlowReplay {
  const replayed = replayDolomite(rows, o);
  return {
    replayed,
    indexes: dolomiteIndexes(replayed, o),
    borrower: rows.some((r) => r.before < 0 || r.after < 0),
  };
}

/** What is held and owed now per market: the live read where it landed (a
 *  market it does not list is held at zero), else the last row's balance
 *  grown by the index. */
function nowBalances(rp: DolomiteFlowReplay, o: DolomiteFlowOptions) {
  const last = new Map<string, DolomiteReplayed>();
  for (const r of rp.replayed) last.set(r.ev.market, r);
  const out: { market: string; symbol: string; supply: number; debt: number }[] = [];
  for (const [m, r] of last) {
    if (o.live) {
      const b = o.live[m]?.balance ?? 0;
      out.push({ market: m, symbol: r.ev.symbol, supply: Math.max(b, 0), debt: Math.max(-b, 0) });
      continue;
    }
    out.push({
      market: m,
      symbol: r.ev.symbol,
      supply: grownAt(rp.indexes, m, "collateral", r.supply, r.ev.ts, o.now),
      debt: grownAt(rp.indexes, m, "debt", r.debt, r.ev.ts, o.now),
    });
  }
  return out;
}

/** The panel's lines for an account's replay. */
function bucketsOf(rp: DolomiteFlowReplay): FlowBucket[] {
  const used = new Set(rp.replayed.flatMap((r) => r.legs.map((l) => l.bucket)));
  // Deposited, withdrawn and the interest earned always; the debt's four
  // where the account borrowed; every other line where a row filled it.
  const base = new Set<string>([DL.deposited, DL.withdrawn, DL.earned]);
  if (rp.borrower) for (const k of [DL.borrowed, DL.accrued, DL.repaid]) base.add(k);
  return BUCKETS.filter((b) => base.has(b.key) || used.has(b.key));
}

/** The replay's rows as the panel's events. */
function flowRows(rp: DolomiteFlowReplay): FlowEvent[] {
  return rp.replayed.map((r) => {
    const moved = { coll: false, debt: false };
    for (const l of r.legs) {
      if (ACCRUAL_KEYS.has(l.bucket)) continue;
      if (SUPPLY_KEYS.has(l.bucket)) moved.coll = true;
      else moved.debt = true;
    }
    const m = r.ev.market;
    const balances: FlowEvent["balances"] = [];
    if (r.ev.before > 0 || r.ev.after > 0)
      balances.push({ asset: m, symbol: r.ev.symbol, side: "collateral", amount: r.supply, index: r.ev.supplyIndex });
    if (r.ev.before < 0 || r.ev.after < 0)
      balances.push({ asset: m, symbol: r.ev.symbol, side: "debt", amount: r.debt, index: r.ev.borrowIndex });
    const liq = LIQ_KINDS.has(r.ev.kind);
    // A row valued without its block's price: the flows rest on the price
    // used; where no price was stored for the row's day, the day's held or
    // owed figure does too.
    const why = UNSURE_WHY[r.basis];
    const sides = new Set<FlowSide>(balances.map((b) => b.side));
    if (moved.coll) sides.add("collateral");
    if (moved.debt) sides.add("debt");
    const unsure =
      why && r.legs.length > 0
        ? [...sides].map((side) => ({
            side,
            why,
            symbol: r.ev.symbol,
            ...(r.basis !== "day" ? { held: true } : {}),
          }))
        : [];
    return {
      id: r.ev.id,
      ts: r.ev.ts,
      block: r.ev.block,
      tick: liq ? "liquidation" : moved.coll && moved.debt ? "both" : moved.debt ? "debt" : "collateral",
      legs: r.legs.map((l) => dolomiteLeg(r, l)),
      tx: r.ev.tx,
      countsTx: r.ev.byOwner,
      // The account acting as a liquidator (seize_in, a payout) is its own act.
      ...(!liq && !r.ev.byOwner && r.ev.kind !== "seize_in" && r.ev.kind !== "liquidation_payout"
        ? { byOther: true }
        : {}),
      balances,
      prices:
        r.price > 0 && r.basis !== "nearest" && r.basis !== "latest" && r.basis !== "none"
          ? [{ asset: m, usd: r.price }]
          : [],
      ...(unsure.length ? { unsure } : {}),
    };
  });
}

/** The strip's marks for the rows a filter leaves: the whole history's lines,
 *  with the days, their legs and the count from those rows alone. Null when
 *  none is left. */
export function dolomiteFlowMarks(rp: DolomiteFlowReplay, only: ReadonlySet<string>): FlowTimeline | null {
  const left = flowRows(rp).filter((r) => only.has(r.id));
  if (left.length === 0) return null;
  const buckets = bucketsOf(rp);
  return {
    buckets,
    days: daysFromEvents(
      buckets.map((b) => b.key),
      left,
    ),
    live: { collateralUsd: 0, debtUsd: 0 },
    totalEvents: left.length,
  };
}

/** The account's rows as the Lifetime flows panel's timeline, in USD. Null
 *  with no rows. */
export function dolomiteFlowTimeline(rows: DolomiteFlowRow[], o: DolomiteFlowOptions): FlowTimeline | null {
  if (rows.length === 0) return null;
  const rp = dolomiteFlowReplay(rows, o);
  const { replayed } = rp;
  const buckets = bucketsOf(rp);
  const flowEvents = flowRows(rp);
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    flowEvents,
  );

  const today = Math.floor(o.now / DAY_S);
  const held = nowBalances(rp, o);
  const open = held.some((h) => h.supply > DUST || h.debt > DUST);
  const lastTs = replayed[replayed.length - 1].ev.ts;
  const endDay = open ? Math.max(today, Math.floor(lastTs / DAY_S) + 1) : Math.floor(lastTs / DAY_S) + 1;

  // Prices by day: each market's rows' prices on their days, the store's on
  // the days between, the first row's standing for the days before it, and
  // today's live price.
  const todayPrice = (m: string) => {
    const p = o.live?.[m]?.price;
    return p != null && p > 0 ? p : null;
  };
  const dailyPrices: Record<string, [number, number][]> = {};
  const byMarket = new Map<string, Map<number, number>>();
  const firstDayOf = new Map<string, number>();
  const firstPriceOf = new Map<string, number>();
  for (const r of replayed) {
    const m = r.ev.market;
    const obs = byMarket.get(m) ?? new Map<number, number>();
    byMarket.set(m, obs);
    if (!firstDayOf.has(m)) firstDayOf.set(m, Math.floor(r.ev.ts / DAY_S));
    // A market that opens with no price has no figure that day.
    if (r.basis === "none" && !firstPriceOf.has(m)) firstPriceOf.set(m, NaN);
    if (!(r.price > 0)) continue;
    if (!firstPriceOf.has(m)) firstPriceOf.set(m, r.price);
    if (r.basis === "block" || r.basis === "day" || r.basis === "live") obs.set(Math.floor(r.ev.ts / DAY_S), r.price);
  }
  for (const [m, obs] of byMarket) {
    const rowDays = new Set(obs.keys());
    for (const [d, p] of o.dailyPrices?.[m] ?? []) if (p > 0 && !rowDays.has(d) && d < today) obs.set(d, p);
    const d0 = firstDayOf.get(m)!;
    const p0 = firstPriceOf.get(m);
    if (p0 != null && ![...obs.keys()].some((d) => d <= d0)) obs.set(d0, p0);
    const p = todayPrice(m);
    if (open && p != null) obs.set(today, p);
    dailyPrices[m] = [...obs].sort((a, b) => a[0] - b[0]);
  }

  // Each market's indexes at each day's close, from its first row to the end.
  const indexes: FlowIndexes = { basis: "dolomite-rows", assets: {} };
  for (const m of byMarket.keys()) {
    const sKnots = rp.indexes.supply.get(m) ?? [];
    const bKnots = rp.indexes.borrow.get(m) ?? [];
    const list: [number, number | null, number | null][] = [];
    for (let d = firstDayOf.get(m)!; d <= endDay; d++) {
      const close = Math.min((d + 1) * DAY_S, o.now);
      list.push([
        d,
        indexAt(sKnots, close, rp.indexes.supplyApr.get(m) ?? null),
        indexAt(bKnots, close, rp.indexes.borrowApr.get(m) ?? null),
      ]);
    }
    indexes.assets[m] = list;
  }

  const assets: NonNullable<FlowTimeline["live"]["assets"]> = [];
  let collateralUsd = 0;
  let debtUsd = 0;
  // Each live figure's price row (ui-jobs 743): the live read's oracle price
  // at its block; else the store's last close, its block named.
  const liveRow = (m: string) => {
    const lv = o.live?.[m];
    if (lv?.price != null && lv.price > 0)
      return livePriced(lv.price, lv.block, o.now, { source: "Dolomite's oracle price now" });
    const obs = dailyPrices[m]?.at(-1);
    return obs ? { day: obs[0], series: true, price: obs[1], block: o.dailyBlocks?.[m]?.[obs[0]] ?? null } : undefined;
  };
  for (const h of held) {
    const p = todayPrice(h.market) ?? (dailyPrices[h.market]?.at(-1)?.[1] || 0);
    const row = p > 0 ? liveRow(h.market) : undefined;
    if (h.supply > DUST) {
      assets.push({
        side: "collateral",
        symbol: h.symbol,
        amount: h.supply,
        usd: h.supply * p,
        ...(row ? { priced: row } : { unpriced: true as const }),
      });
      collateralUsd += h.supply * p;
    }
    if (h.debt > DUST) {
      assets.push({
        side: "debt",
        symbol: h.symbol,
        amount: h.debt,
        usd: h.debt * p,
        ...(row ? { priced: row } : { unpriced: true as const }),
      });
      debtUsd += h.debt * p;
    }
  }
  const todayPrices: Record<string, number> = {};
  for (const m of byMarket.keys()) {
    const p = todayPrice(m) ?? dailyPrices[m]?.at(-1)?.[1];
    if (p != null && p > 0) todayPrices[m] = p;
  }

  const addresses = Object.fromEntries(rows.flatMap((r) => (r.token ? [[r.symbol, r.token]] : [])));
  return {
    buckets,
    days,
    ...(Object.keys(addresses).length > 0 ? { addresses } : {}),
    live: { collateralUsd, debtUsd, assets },
    todayPrices,
    dailyPrices,
    seriesCarry: true,
    // A market the store did not answer for keeps its last row's price between rows.
    carriedWhy: Object.fromEntries(
      [...byMarket.keys()]
        .filter((m) => !o.dailyPrices?.[m]?.length)
        .map((m) => [m, "no daily price is stored for this market, so a day between rows keeps the last row's price."]),
    ),
    indexes,
    today: open ? today : endDay,
    words: dolomiteFlowWords(rp.borrower),
  };
}

/** The panel's words for a Dolomite account. */
export function dolomiteFlowWords(borrower: boolean): FlowWords {
  return {
    held: "Still supplied",
    // A flow at the latest read's price stands on another basis (dolomiteLeg).
    priceBasis: { collateral: DOLOMITE_BLOCK_BASIS, debt: DOLOMITE_BLOCK_BASIS },
    restBySide: {
      collateral: "Market move and interest since the last event",
      ...(borrower ? { debt: "Market move and interest since the last event" } : {}),
    },
    restNote: {
      collateral:
        "the change in each market's Dolomite oracle price since its flows, and the interest each supply earned since its market's last event",
      debt: "the change in each borrowed asset's Dolomite oracle price since its flows, and the interest each debt built since its market's last event",
    },
    basis: {
      collateral: "Each flow is valued at Dolomite's oracle price for its market on its day.",
      debt: "Each flow is valued at Dolomite's oracle price for its market on its day.",
    },
    heldBasis: {
      collateral:
        "each market's balance after its last event by then, grown by the market's supply index (in a straight line between the account's rows, then to today's), at Dolomite's oracle price that day.",
      debt: "each market's debt after its last event by then, grown by the market's borrow index (in a straight line between the account's rows, then to today's), at Dolomite's oracle price that day.",
    },
    linePrices:
      "at each market's Dolomite oracle price at the end of each day, with the balances grown by their markets' index since the last event",
    moment: {
      noPrice: {
        collateral: "No Dolomite oracle price is recorded for this day, so each market is stated in tokens.",
        debt: "No Dolomite oracle price is recorded for this day, so each market is stated in tokens.",
      },
      notes: [],
    },
  };
}

// ── The cards ───────────────────────────────────────────────────────────────

/** The rows as the event cards' sums read them (lib/shared/flow-focus.ts):
 *  each row's legs in USD at the row's price and in tokens, ascending; the
 *  interest legs are accruals, not the event's act. */
export function dolomiteFocusEvents(rp: DolomiteFlowReplay): FocusEvent[] {
  return rp.replayed.map((r) => ({
    id: r.ev.id,
    ts: r.ev.ts,
    tx: r.ev.tx,
    legs: r.legs.map((l) => dolomiteLeg(r, l)),
  }));
}

/** The account once an event's transaction had run, by side: each market in
 *  tokens (the markets the transaction touched as their rows recorded them,
 *  the others grown by their index to the block) at the price that day, the
 *  side's USD, and whether the transaction moved the side. The shape the
 *  shared cards read (components/shared/ctoken-event-ledger.tsx). */
export interface DolomiteEventState {
  balances: Record<FlowSide, AssetBalance[]>;
  held: Record<FlowSide, number | null>;
  heldBefore: Record<FlowSide, number | null>;
  moved: Record<FlowSide, boolean>;
}

export function dolomiteEventStates(
  rp: DolomiteFlowReplay,
  o: Pick<DolomiteFlowOptions, "now" | "live" | "dailyPrices" | "dailyBlocks">,
): Map<string, DolomiteEventState> {
  const out = new Map<string, DolomiteEventState>();
  const { replayed, indexes } = rp;
  // Per market: the signed balance recorded last, when, and the latest price
  // a row of the market took (and its day).
  const rec = new Map<string, { symbol: string; bal: number; ts: number }>();
  const lastPrice = new Map<string, { usd: number; day: number; r: DolomiteReplayed }>();
  const near = dolomitePriceAt(
    replayed.map((r) => r.ev),
    o,
  );
  // A market the transaction left alone takes the newer of its latest row's
  // price and the daily store's for the event's day, as the bars do that day.
  // With neither, the nearest price within 7 days. The price, with the words
  // naming it and its block (ui-jobs 743).
  const priceOf = (
    m: string,
    ts: number,
    sym: string,
    at: number,
  ): { usd: number; block: number | null; note: string; day?: number } | null => {
    const day = Math.floor(ts / DAY_S);
    const row = lastPrice.get(m);
    const store = storeOn(o.dailyPrices?.[m], day);
    const n = (b: number) => b.toLocaleString("en-US");
    if (store && (!row || store.day > row.day)) {
      const b = o.dailyBlocks?.[m]?.[store.day] ?? null;
      return {
        usd: store.usd,
        block: b,
        day: store.day,
        note: `Dolomite's oracle price for ${sym}, ${b != null ? `price at block ${n(b)}` : "a block the daily store's route does not name"}, the close of the store's day; this event is at block ${n(at)}`,
      };
    }
    if (row)
      return {
        usd: row.r.price,
        block: row.r.basis === "block" ? row.r.ev.block : (row.r.priceBlock ?? null),
        day: row.day,
        note: dolomitePriceNote(row.r, at),
      };
    const { read } = near(m, ts);
    return read
      ? {
          usd: read.usd,
          block: read.block,
          note: `Dolomite's oracle price for ${sym}, ${read.block != null ? `price at block ${n(read.block)}` : "at a block this read does not name"}, the nearest read; this event is at block ${n(at)}`,
        }
      : null;
  };
  let i = 0;
  while (i < replayed.length) {
    const tx = replayed[i].ev.tx;
    let j = i;
    while (j + 1 < replayed.length && replayed[j + 1].ev.tx === tx) j++;
    // Before the transaction: each touched market's balance before its first
    // row in it (interest to the block included).
    const before = new Map<string, number>();
    // The markets it moved whose rows have no price within 7 days.
    const noPrice = new Map<string, AssetBalance["noPrice"]>();
    // The last row of each it moved whose price is another moment's: the
    // balance takes the price its event took.
    const near = new Map<string, DolomiteReplayed>();
    const moved = { collateral: false, debt: false };
    for (let k = i; k <= j; k++) {
      const r = replayed[k];
      if (!before.has(r.ev.market)) before.set(r.ev.market, r.ev.before);
      for (const l of r.legs) {
        if (ACCRUAL_KEYS.has(l.bucket)) continue;
        if (SUPPLY_KEYS.has(l.bucket)) moved.collateral = true;
        else moved.debt = true;
      }
      rec.set(r.ev.market, { symbol: r.ev.symbol, bal: r.ev.after, ts: r.ev.ts });
      if (r.basis === "none")
        noPrice.set(r.ev.market, r.farDay != null ? { far: `from ${dayWords(r.farDay)}` } : "unread");
      if (r.price > 0 && r.basis !== "nearest" && r.basis !== "latest" && r.basis !== "none")
        lastPrice.set(r.ev.market, { usd: r.price, day: Math.floor(r.ev.ts / DAY_S), r });
      if (r.price > 0 && (r.basis === "nearest" || r.basis === "latest")) near.set(r.ev.market, r);
      else near.delete(r.ev.market);
    }
    const ts = replayed[j].ev.ts;
    const day = Math.floor(ts / DAY_S);
    const bySym: Record<FlowSide, Map<string, AssetBalance>> = { collateral: new Map(), debt: new Map() };
    const usd: Record<FlowSide, number | null> = { collateral: 0, debt: 0 };
    const usdBefore: Record<FlowSide, number | null> = { collateral: 0, debt: 0 };
    for (const [m, c] of rec) {
      const at = replayed[j].ev.block;
      const own = near.get(m);
      const pr: ReturnType<typeof priceOf> = noPrice.has(m)
        ? null
        : own
          ? { usd: own.price, block: own.priceBlock ?? null, note: dolomitePriceNote(own, at) }
          : priceOf(m, ts, c.symbol, at);
      const p = pr?.usd ?? null;
      const prior = before.get(m);
      // A market the transaction moved stands as its rows recorded it; one it
      // left alone, grown by its index to the block, the same before and after.
      const side = (v: number): FlowSide => (v < 0 ? "debt" : "collateral");
      const after =
        prior != null ? c.bal : Math.sign(c.bal) * grownAt(indexes, m, side(c.bal), Math.abs(c.bal), c.ts, ts);
      const was = prior ?? after;
      for (const s of ["collateral", "debt"] as const) {
        const a = s === "collateral" ? Math.max(after, 0) : Math.max(-after, 0);
        const b0 = s === "collateral" ? Math.max(was, 0) : Math.max(-was, 0);
        if (!(a > DUST) && !(b0 > DUST)) continue;
        const b = bySym[s].get(c.symbol) ?? {
          symbol: c.symbol,
          amount: 0,
          before: 0,
          price: p,
          ...(pr ? { block: pr.block, priceNote: pr.note } : { noPrice: noPrice.get(m) ?? ("unread" as const) }),
          ...(pr?.day != null && day - pr.day > STALE_DAYS ? { pricedAt: pr.day * DAY_S } : {}),
        };
        if (prior == null && Math.abs(after) > Math.abs(c.bal)) b.grown = true;
        b.amount += a;
        b.before += b0;
        if (b.price == null && pr) {
          b.price = pr.usd;
          b.block = pr.block;
          b.priceNote = pr.note;
          delete b.noPrice;
        }
        bySym[s].set(c.symbol, b);
        const addTo = (into: Record<FlowSide, number | null>, v: number) => {
          if (v <= DUST) return;
          into[s] = p == null || into[s] == null ? null : centsOf((into[s] as number) + shownUsd(v, p));
        };
        addTo(usd, a);
        addTo(usdBefore, b0);
      }
    }
    const state: DolomiteEventState = {
      balances: { collateral: [...bySym.collateral.values()], debt: [...bySym.debt.values()] },
      held: usd,
      heldBefore: usdBefore,
      moved,
    };
    for (let k = i; k <= j; k++) out.set(replayed[k].ev.id, state);
    i = j + 1;
  }
  return out;
}

/** How the rows with a flow were priced. */
export function dolomitePricing(rp: DolomiteFlowReplay): Record<DolomitePriceBasis, number> {
  const out: Record<DolomitePriceBasis, number> = {
    block: 0,
    day: 0,
    live: 0,
    carried: 0,
    nearest: 0,
    latest: 0,
    none: 0,
  };
  for (const r of rp.replayed) {
    if (!r.legs.some((l) => !ACCRUAL_KEYS.has(l.bucket))) continue;
    out[r.basis]++;
  }
  return out;
}

/** The leg's sign in its side's sum: an outflow subtracts. */
export const dolomiteLegSign = (bucket: string): 1 | -1 => (OUT_KEYS.has(bucket) ? -1 : 1);
export const isDolomiteSupplyBucket = (bucket: string): boolean => SUPPLY_KEYS.has(bucket);
