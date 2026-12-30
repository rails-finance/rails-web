// A Uniswap V3 or V4 position's history as one list of events, each with the
// tokens it moved, the fees it paid out, the pool's price there and what the
// position held after it.
//
// The rules read here:
// - an event is named by its transaction and its number among the position's
//   events there (`orderInTx`), which stay the same whichever source answered;
// - a V4 event can stand in two of the answer's lists (a withdrawal and the
//   collection it settled); the two entries share `order` and are one event;
// - a V3 collection pays out withdrawn tokens and fees together. What was
//   withdrawn and not yet collected is taken off it first, and the rest is fees;
// - the price is the one at the event: V4's is on its receipt, and V3's is
//   worked from the tokens a deposit or a withdrawal moved, where both moved.
//   With none, the nearest price the page read within 7 days, else none: the
//   event then has its token amounts alone. No event takes today's price for
//   being the only one there is.
//
// Pure: scripts/test/uniswap-events.test.mjs reads it.

import { formatDate } from "../date";
import { nearestRead, type DatedRead } from "../shared/near-price";
import { amountsFor, Pricer, quoteIsToken0, sqrtFromX96, type Amounts } from "./position";
import type { UniPositionRead } from "./types";
import { v4EventKey, v4Events, type V4EventRow } from "./v4-history";

const ZERO = BigInt(0);
const DAY_S = 86_400;
/** How far the two prices a V3 event's amounts give may differ: more, and the
 *  amounts are too small to give one. */
const AGREE = 1e-3;

export type UniEventKind = "increase" | "decrease" | "collect";

/** The pool's price an event is valued at, quote per base. */
export interface UniEventPrice {
  value: number;
  sqrt: number;
  /** "event": at the event. "near": read at another time, within 7 days. */
  at: "event" | "near";
  /** The block it was read or worked at, and its time. */
  block: number;
  time: number;
}

export interface UniEvent {
  id: string;
  /** 1 for the first event. */
  n: number;
  kind: UniEventKind;
  block: number;
  time: number;
  txHash: string;
  /** The liquidity added or removed; null on a collection. */
  liquidity: string | null;
  /** The tokens put in or taken out of the liquidity; null on a collection. */
  moved: Amounts | null;
  /** What the event paid the owner, withdrawn tokens and fees together; null
   *  where it paid nothing (a deposit, a V3 withdrawal not collected yet). */
  paid: Amounts | null;
  /** What the event's head names, raw: `moved`, or on a collection `paid`. */
  raw: { base: string; quote: string };
  /** The fees in `paid`; null where one reading of the block cannot split them. */
  fees: Amounts | null;
  /** `fees`, raw. */
  feesRaw: { base: string; quote: string } | null;
  price: UniEventPrice | null;
  /** The position after the event. `holds` null where the price that splits
   *  the liquidity between the two tokens is not known. */
  after: { liquidity: string; holds: Amounts | null; worth: number | null };
  v4: V4EventRow | null;
}

/** A price the page read, as `nearestRead` takes it. */
export interface UniPriceRead extends DatedRead {
  day: number;
  sqrt: number;
  block: number;
}

/** The events the page draws: the whole history, or where the newest blocks were not read, those
 *  through the index's checkpoint. */
export const drawnHistory = (r: UniPositionRead): UniPositionRead["history"] =>
  r.history ?? (r.tail ? (r.archivedHistory ?? null) : null);

export const tailUnreadWords = (throughBlock: number): string =>
  `Rails could not read this position's events after block ${throughBlock.toLocaleString("en-US")}. Try again in a minute.`;

/** Why a total stops at the block `throughWords` names. */
export const TAIL_TOTALS =
  "Rails could not read this position's events after that block, so these totals leave out any since. Try again in a minute.";

const SLOT_S = 12;
/** Slots without a block that could lie between the block and the page's. */
const MISSED = 10;

/** Where the events that were read end: "Through 27 Dec 2026, block 26,100,000"; null where all were
 *  read. A block's day is counted back from the page's block, 12 seconds each (Ethereum, the one chain
 *  whose answer has a tail), and left out within two minutes of midnight. */
export function throughWords(r: Pick<UniPositionRead, "tail" | "head">): string | null {
  if (!r.tail) return null;
  const block = r.tail.from - 1;
  const latest = r.head.time - (r.head.block - block) * SLOT_S;
  const day = formatDate(latest);
  const dated = day === formatDate(latest - MISSED * SLOT_S) ? `${day}, ` : "";
  return `Through ${dated}block ${block.toLocaleString("en-US")}`;
}

/** What the exports' list of events leaves out, as a sentence; null where it holds them all. */
export const exportCut = (r: UniPositionRead): string | null =>
  r.tail
    ? `This list ends at block ${(r.tail.from - 1).toLocaleString("en-US")}. The position's events after it were not read.`
    : null;

/** Whether every event names its transaction, its time and its place, and on V4
 *  carries its receipt, which the position page needs: an answer from before the server gave them, or
 *  with no history, keeps the page it had. */
export function eventsPlaced(r: UniPositionRead): boolean {
  const h = drawnHistory(r);
  if (!h || h.increase.length === 0 || (r.historyPending ?? 0) > 0 || r.historyFailed) return false;
  return [...h.increase, ...h.decrease, ...h.collect].every(
    (e) =>
      (r.version !== "v4" || e.v4 != null) &&
      (e.time ?? 0) > 0 &&
      e.order != null &&
      e.orderInTx != null &&
      (e.txHash ?? e.v4?.txHash) != null,
  );
}

const sqrtAtTick = (t: number) => Math.pow(1.0001, t / 2);

/** The square-root price at which `liquidity` over the range is these two
 *  amounts; null where one of them is 0 (any price past that end gives it) or
 *  the two do not give the same price. */
export function sqrtFromAmounts(liquidity: bigint, a0: string, a1: string, tl: number, tu: number): number | null {
  const l = Number(liquidity);
  const [x, y] = [Number(a0), Number(a1)];
  if (!(l > 0) || !(x > 0) || !(y > 0)) return null;
  const from1 = sqrtAtTick(tl) + y / l;
  const from0 = 1 / (1 / sqrtAtTick(tu) + x / l);
  if (Math.abs(from1 / from0 - 1) > AGREE) return null;
  // A unit's rounding moves √P by 1/L from token 1, and 1/√P by 1/L from token 0.
  return from1 > 1 ? from1 : from0;
}

interface Raw {
  kind: UniEventKind;
  block: number;
  time: number;
  txHash: string;
  order: number;
  orderInTx: number;
  liquidity: string | null;
  a0: bigint;
  a1: bigint;
  paid: [bigint, bigint] | null;
  fees: [bigint, bigint] | null;
  sqrt: number | null;
  v4: V4EventRow | null;
}

function rawEvents(r: UniPositionRead): Raw[] {
  const h = drawnHistory(r)!;
  const place = (e: (typeof h.collect)[number]) => ({
    block: e.block,
    time: e.time!,
    txHash: (e.txHash ?? e.v4?.txHash)!,
    order: e.order!,
    orderInTx: e.orderInTx!,
  });
  if (r.version === "v4") {
    const at = new Map(
      [...h.increase, ...h.decrease, ...h.collect].map((e) => [v4EventKey(e.block, e.v4!), place(e)] as const),
    );
    return v4Events(h)
      .map((e): Raw => {
        const known = e.v4.fees0 != null && e.v4.fees1 != null;
        const fees: [bigint, bigint] | null = known ? [BigInt(e.v4.fees0!), BigInt(e.v4.fees1!)] : null;
        const [a0, a1] = [BigInt(e.amount0), BigInt(e.amount1)];
        const [f0, f1] = fees ?? [ZERO, ZERO];
        // A deposit sets its fees against the tokens put in.
        const paid: [bigint, bigint] = e.kind === "increase" ? [f0, f1] : [a0 + f0, a1 + f1];
        return {
          kind: e.kind,
          ...at.get(e.key)!,
          liquidity: e.liquidity,
          a0,
          a1,
          paid: paid[0] > ZERO || paid[1] > ZERO ? paid : null,
          fees,
          sqrt: sqrtFromX96(e.v4.price.sqrtPriceX96),
          v4: e,
        };
      })
      .sort((a, b) => a.order - b.order);
  }
  const flow =
    (kind: "increase" | "decrease") =>
    (e: (typeof h.increase)[number]): Raw => ({
      kind,
      ...place(e),
      liquidity: e.liquidity,
      a0: BigInt(e.amount0),
      a1: BigInt(e.amount1),
      paid: null,
      fees: [ZERO, ZERO],
      sqrt: sqrtFromAmounts(BigInt(e.liquidity), e.amount0, e.amount1, r.tickLower, r.tickUpper),
      v4: null,
    });
  const all = [
    ...h.increase.map(flow("increase")),
    ...h.decrease.map(flow("decrease")),
    ...h.collect.map(
      (e): Raw => ({
        kind: "collect",
        ...place(e),
        liquidity: null,
        a0: ZERO,
        a1: ZERO,
        paid: [BigInt(e.amount0), BigInt(e.amount1)],
        fees: null,
        sqrt: null,
        v4: null,
      }),
    ),
  ].sort((a, b) => a.order - b.order);
  // Withdrawn and not yet collected, per token.
  const waiting: [bigint, bigint] = [ZERO, ZERO];
  for (const e of all) {
    if (e.kind === "decrease") {
      waiting[0] += e.a0;
      waiting[1] += e.a1;
    } else if (e.kind === "collect") {
      const [p0, p1] = e.paid!;
      const own0 = p0 < waiting[0] ? p0 : waiting[0];
      const own1 = p1 < waiting[1] ? p1 : waiting[1];
      waiting[0] -= own0;
      waiting[1] -= own1;
      e.fees = [p0 - own0, p1 - own1];
    }
  }
  return all;
}

export interface UniHistory {
  /** Oldest first. */
  events: UniEvent[];
  /** Every price the page read, oldest first. */
  reads: UniPriceRead[];
  /** Said where the newest blocks were not read: the events may stop short of the page's block. */
  tail: string | null;
  /** Where the totals then end (`throughWords`): events that leave the liquidity as it is, a collection
   *  or an equal add and remove, can be missing with nothing to show it. */
  through: string | null;
  /** Said where the events do stop short: they do not add up to the liquidity at the page's block, so
   *  no chart is drawn. */
  undrawn: string | null;
}

/** The position's events, oldest first; call it where `eventsPlaced`. */
export function uniHistory(r: UniPositionRead, natives?: readonly string[]): UniHistory {
  const quoteIs0 = quoteIsToken0(r.token0, r.token1, natives);
  const pricer = (sqrt: number) => new Pricer(sqrt, r.token0.decimals, r.token1.decimals, quoteIs0);
  const units = pricer(1);
  const pair = (a0: bigint, a1: bigint): Amounts => units.amounts(Number(a0), Number(a1));
  const rawPair = (a0: bigint, a1: bigint) =>
    quoteIs0 ? { base: a1.toString(), quote: a0.toString() } : { base: a0.toString(), quote: a1.toString() };
  const raw = rawEvents(r);
  const at = (time: number, sqrt: number, block: number): UniPriceRead => ({
    at: time,
    day: Math.floor(time / DAY_S),
    sqrt,
    block,
  });
  const reads = [
    ...raw.flatMap((e) => (e.sqrt != null ? [at(e.time, e.sqrt, e.block)] : [])),
    ...r.daily.filter((d) => d.block !== r.head.block).map((d) => at(d.time, sqrtAtTick(d.tick), d.block)),
    at(r.head.time, sqrtFromX96(r.now.sqrtPriceX96), r.head.block),
  ].sort((a, b) => a.at - b.at);
  const [sa, sb] = [sqrtAtTick(r.tickLower), sqrtAtTick(r.tickUpper)];
  let held = ZERO;
  const events = raw.map((e, i): UniEvent => {
    const change = BigInt(e.liquidity ?? "0");
    held += e.kind === "increase" ? change : e.kind === "decrease" ? -change : ZERO;
    if (held < ZERO) held = ZERO;
    let sqrt = e.sqrt;
    let from = { block: e.block, time: e.time };
    let how: UniEventPrice["at"] = "event";
    if (sqrt == null) {
      const { read } = nearestRead(reads, e.time);
      if (read) {
        sqrt = read.sqrt;
        from = { block: read.block, time: read.at };
        // An event of the same block has its price there.
        if (read.block !== e.block) how = "near";
      }
    }
    // One token alone moved: the pool's price was past that end of the range.
    const end = e.sqrt == null && change > ZERO ? (e.a1 === ZERO ? sa : e.a0 === ZERO ? sb : null) : null;
    if (sqrt != null && end != null) sqrt = end === sa ? Math.min(sqrt, sa) : Math.max(sqrt, sb);
    const split = sqrt ?? end;
    const [h0, h1] = split == null ? [0, 0] : amountsFor(held, split, r.tickLower, r.tickUpper);
    const p = sqrt == null ? null : pricer(sqrt);
    return {
      id: `${e.txHash}-${e.orderInTx}`,
      n: i + 1,
      kind: e.kind,
      block: e.block,
      time: e.time,
      txHash: e.txHash,
      liquidity: e.liquidity,
      moved: e.kind === "collect" ? null : pair(e.a0, e.a1),
      paid: e.paid && pair(...e.paid),
      raw: rawPair(...(e.kind === "collect" ? (e.paid ?? [ZERO, ZERO]) : ([e.a0, e.a1] as [bigint, bigint]))),
      fees: e.fees && pair(...e.fees),
      feesRaw: e.fees && rawPair(...e.fees),
      price: p && { value: p.priceAt(null, p.sqrt), sqrt: p.sqrt, at: how, ...from },
      after: {
        liquidity: held.toString(),
        holds: held === ZERO ? { base: 0, quote: 0 } : split == null ? null : units.amounts(h0, h1),
        // Out of range on the quote token's side, no price is needed.
        worth:
          held === ZERO
            ? 0
            : split == null
              ? null
              : worthOf(units.amounts(h0, h1), p && { value: p.priceAt(null, p.sqrt) }),
      },
      v4: e.v4,
    };
  });
  const tail = r.tail ? tailUnreadWords(r.tail.from - 1) : null;
  return { events, reads, tail, through: throughWords(r), undrawn: held === BigInt(r.liquidity) ? null : tail };
}

export const NO_AMOUNTS: Amounts = { base: 0, quote: 0 };
export const isNothing = (a: Amounts | null): boolean => a == null || (a.base === 0 && a.quote === 0);

/** Two amounts in the quote token at a price; null where the base token moved
 *  and there is none. */
export const worthOf = (a: Amounts, price: Pick<UniEventPrice, "value"> | null): number | null =>
  a.base === 0 ? a.quote : price ? a.base * price.value + a.quote : null;

export interface UniTotal {
  amounts: Amounts;
  /** Null where an event has no price; the amounts stand either way. */
  value: number | null;
  /** Events whose fees are not known, which the total is short by. */
  feesUnknown: number;
  /** An event in it is valued at a price read at another time. */
  near: boolean;
}

/** What went in and what came out, each event at its price. */
export function uniTotals(events: readonly UniEvent[]): Record<"added" | "removed" | "fees" | "out", UniTotal> {
  const feesUnknown = events.filter((e) => e.fees == null).length;
  const sum = (of: (e: UniEvent) => Amounts | null) =>
    events.reduce<UniTotal>(
      (s, e) => {
        const a = of(e);
        if (!a || isNothing(a)) return s;
        const w = worthOf(a, e.price);
        return {
          ...s,
          amounts: { base: s.amounts.base + a.base, quote: s.amounts.quote + a.quote },
          value: s.value == null || w == null ? null : s.value + w,
          near: s.near || e.price?.at === "near",
        };
      },
      { amounts: NO_AMOUNTS, value: 0, feesUnknown: 0, near: false },
    );
  const removed = sum((e) => (e.kind === "decrease" ? e.moved : null));
  const fees = sum((e) => e.fees);
  return {
    added: sum((e) => (e.kind === "increase" ? e.moved : null)),
    removed,
    fees: { ...fees, feesUnknown },
    out: {
      amounts: { base: removed.amounts.base + fees.amounts.base, quote: removed.amounts.quote + fees.amounts.quote },
      value: removed.value == null || fees.value == null ? null : removed.value + fees.value,
      feesUnknown,
      near: removed.near || fees.near,
    },
  };
}
