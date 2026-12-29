// The Lifetime flows panel and the timeline under it, tied together by the day
// (rails-ops TO-DO-ui-jobs 141, reference/lifetime-flows-scrubber.md, "The day
// links the chart and the timeline"): "Sync to chart" cuts the
// timeline at its cursor's day close, and a day mark's button on the timeline
// freezes the chart's cursor there. Freezing the chart cuts nothing. An event
// card states the side's lifetime sum as of that event, from the same day rows
// the bars read and the legs of the events on the page.
//
// Pure, tested offline (scripts/verify/verify-lifetime-flows-state.ts); the
// store at the foot is the one piece of state the panel, the timeline and the
// cards share (components/shared/flow-focus-context.tsx).

import type { LineSpan } from "@/lib/shared/sum-receipt";
import { interestApart } from "@/lib/shared/market-balances";
import {
  apportionSigned,
  NO_FIGURE,
  wholeUsd,
  sideSumRows,
  type SideSumRows,
  type SumLine,
  type SumSign,
} from "@/lib/shared/flows-sum";
import {
  addCents,
  addLeg,
  atFace,
  bucketLegs,
  DAY_MS,
  type FlowBucket,
  flowLeg,
  hasParts,
  lineEvents,
  isGap,
  symbolsOf,
  servedParts,
  sideStateFor,
  unitOf,
  type BucketLegs,
  type FlowLeg,
  type LineCut,
  type FlowModel,
  type FlowSegment,
  type FlowSide,
} from "@/lib/shared/flows-timeline";
import { centsOf, roundAway, shownUsd } from "@/lib/shared/shown-usd";
import type { FlowsStanding } from "@/lib/shared/timeline-dates";
import { numberText } from "@/lib/utils/format";

/** One event of the page as the flow lines read it: the buckets its legs
 *  fill, each in USD at the price its event carries (null where no price). */
export interface FocusEvent {
  id: string;
  /** Unix seconds. */
  ts: number;
  /** The transaction: a card states the account once its transaction had
   *  run, so the sum runs to the transaction's last event. */
  tx?: string;
  /** Each leg's bucket, its USD, and the token amount it moved. An
   *  `accrual` leg (a Liquity Trove's interest since its last event) is not
   *  the event's act: its line is highlighted only where it comes to a
   *  dollar. */
  legs: FlowLeg[];
  /** Where the family's replay states it (the Liquity family): each side's
   *  USD just before and once the event's transaction had run, at the
   *  transaction's price, its token move, and the tokens held or owed once
   *  the transaction had run (`held`). The Aave family reads these
   *  from the Pool at the block instead. */
  sides?: Record<FlowSide, { before: number; after: number; amount: number; symbol: string; held: number }>;
  /** The annual rate in percent the event left in force on the debt, the
   *  batch's management fee included, where the family records one (the
   *  Liquity family): the state card between events states it. */
  rate?: number;
}

/** Where the panel's cursor stands: the last second its figures cover, the
 *  day in words, and whether it is the live stop. */
export interface FlowCursorAt {
  endTs: number;
  word: string;
  live: boolean;
}

// ── The history's running sums, built once ──────────────────────────────────
// Every card of a page states a sum as of its event. The sums below are
// built once for a model and its events and shared by the cards, so a card
// looks its figures up. Each adds in the events' order from the same start as
// a walk to that event would, so the figures are the walk's to the last digit.
// The lists of legs behind a receipt are copied when a receipt reads them.

/** A figure that changes at some events: where it changed (ascending) and
 *  what it then stood at. */
interface Steps<T> {
  at: number[];
  to: T[];
}
const newSteps = <T>(): Steps<T> => ({ at: [], to: [] });
/** How many of the ascending `at` are `i` or before. */
function countTo(at: number[], i: number): number {
  let lo = 0;
  let hi = at.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at[mid] <= i) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function stepAt<T>(s: Steps<T>, i: number): T | undefined {
  const n = countTo(s.at, i);
  return n > 0 ? s.to[n - 1] : undefined;
}
function step<T>(s: Steps<T>, i: number, v: T): void {
  if (s.at[s.at.length - 1] === i) s.to[s.to.length - 1] = v;
  else {
    s.at.push(i);
    s.to.push(v);
  }
}

/** The legs of one line that carry their parts, by event index, with their
 *  event's time once a receipt reads them. */
interface LegSteps {
  at: number[];
  legs: FlowLeg[];
  timed: FlowLeg[] | null;
}

/** One side's running sums by asset. */
interface SideSums {
  /** The first event with a leg that has no amount, asset or price: no sum
   *  by asset stands from there on. */
  brokenAt: number;
  /** Per bucket: its dollars, and per asset (in order of first flow) its
   *  tokens, its dollars and its legs. */
  buckets: Map<
    string,
    { usd: Steps<number>; assets: Map<string, { amount: Steps<number>; usd: Steps<number>; legs: LegSteps }> }
  >;
  /** Per asset, the leg its latest flow price comes from. */
  priceLeg: Map<string, Steps<FlowLeg>>;
}

/** One day's events: their running totals from the day row before. */
interface DaySums {
  exact: boolean;
  /** Per bucket, by event index. */
  after: Map<string, Steps<number>>;
  prev: Record<string, number>;
}

interface EventIndex {
  at: Map<string, number>;
  /** By UTC day, the indexes of its events. */
  days: Map<number, number[]>;
  /** Per event, the last event of its transaction. */
  txEnd: number[];
}
interface ModelSums {
  rowOf: Map<number, number>;
  days: Map<number, DaySums>;
  /** Per row, its legs' dollars by event, line and asset, and the events they are of. */
  priced: Map<number, { usd: Map<string, number>; events: Set<string> }>;
  /** Tokens per bucket. */
  tokens: Map<string, Steps<number>> | null;
  sides: Partial<Record<FlowSide, SideSums>>;
  /** The day rows' legs that carry their parts, per bucket, by row; and
   *  each bucket's unpriced assets, by the row that first names them. */
  rowParts: Map<
    string,
    { at: number[]; legs: FlowLeg[]; unpriced: { row: number; symbol: string }[]; left: number; counted: number }
  > | null;
}

const EVENT_INDEX = new WeakMap<FocusEvent[], EventIndex>();
const MODEL_SUMS = new WeakMap<FocusEvent[], WeakMap<FlowModel, ModelSums>>();

const dayOf = (ts: number) => Math.floor(ts / 86_400);

function indexOf(events: FocusEvent[]): EventIndex {
  let x = EVENT_INDEX.get(events);
  if (x) return x;
  x = { at: new Map(), days: new Map(), txEnd: new Array(events.length) };
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (!x.at.has(e.id)) x.at.set(e.id, i);
    const day = x.days.get(dayOf(e.ts));
    if (day) day.push(i);
    else x.days.set(dayOf(e.ts), [i]);
  }
  for (let i = events.length - 1; i >= 0; i--)
    x.txEnd[i] = events[i].tx && events[i + 1]?.tx === events[i].tx ? x.txEnd[i + 1] : i;
  EVENT_INDEX.set(events, x);
  return x;
}

function sumsOf(model: FlowModel, events: FocusEvent[]): ModelSums {
  let by = MODEL_SUMS.get(events);
  if (!by) MODEL_SUMS.set(events, (by = new WeakMap()));
  let x = by.get(model);
  if (!x) {
    x = { rowOf: new Map(), days: new Map(), priced: new Map(), tokens: null, sides: {}, rowParts: null };
    for (let i = model.rows.length - 1; i >= 0; i--) x.rowOf.set(model.rows[i].day, i);
    by.set(model, x);
  }
  return x;
}

/** Where the page's events hold this id; -1 where they do not. */
export const focusIndexOf = (events: FocusEvent[], id: string): number => indexOf(events).at.get(id) ?? -1;

/** The page's event with this id. */
export function focusEventOf(events: FocusEvent[], id: string | undefined): FocusEvent | null {
  const i = id == null ? undefined : indexOf(events).at.get(id);
  return i == null ? null : events[i];
}

function daySums(model: FlowModel, events: FocusEvent[], sums: ModelSums, stop: number, ri: number): DaySums {
  const had = sums.days.get(stop);
  if (had) return had;
  const day = indexOf(events).days.get(stop + model.start / DAY_MS) ?? [];
  const row = model.rows[ri];
  const prev: Record<string, number> = ri > 0 ? model.rows[ri - 1].cum : {};
  const keys = model.buckets.map((b) => b.key);
  const move: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  const run: Record<string, number> = Object.fromEntries(keys.map((k) => [k, prev[k] ?? 0]));
  const after = new Map<string, Steps<number>>();
  for (const i of day) {
    addLegs(move, events[i]);
    addLegs(run, events[i]);
    for (const l of events[i].legs) {
      if (l.usd != null && l.bucket in run) {
        let s = after.get(l.bucket);
        if (!s) after.set(l.bucket, (s = newSteps()));
        step(s, i, run[l.bucket]);
      }
    }
  }
  const exact = keys.every((k) => agrees(move[k], (row.cum[k] ?? 0) - (prev[k] ?? 0)));
  const out = { exact, after, prev };
  sums.days.set(stop, out);
  return out;
}

const legKey = (event: string, { bucket, symbol }: FlowLeg) => `${event}|${bucket}|${symbol ?? ""}`;

/** What a day row's legs count for each event; null on a served row, which lists none. */
function rowPriced(model: FlowModel, sums: ModelSums, ri: number) {
  if (!model.hasLegs) return null;
  let x = sums.priced.get(ri);
  if (!x) {
    x = { usd: new Map(), events: new Set() };
    for (const l of model.rows[ri].legs) {
      if (l.event == null) continue;
      x.events.add(l.event);
      if (l.usd != null) x.usd.set(legKey(l.event, l), (x.usd.get(legKey(l.event, l)) ?? 0) + l.usd);
    }
    sums.priced.set(ri, x);
  }
  return x;
}

function tokenSums(model: FlowModel, events: FocusEvent[]): Map<string, Steps<number>> {
  const sums = sumsOf(model, events);
  if (sums.tokens) return sums.tokens;
  const out = new Map<string, Steps<number>>(model.buckets.map((b) => [b.key, newSteps()]));
  events.forEach((e, i) => {
    for (const l of e.legs) {
      const s = out.get(l.bucket);
      if (s && l.amount != null) step(s, i, (s.to[s.to.length - 1] ?? 0) + l.amount);
    }
  });
  sums.tokens = out;
  return out;
}

function sideSums(model: FlowModel, events: FocusEvent[], side: FlowSide): SideSums {
  const sums = sumsOf(model, events);
  const had = sums.sides[side];
  if (had) return had;
  const out: SideSums = { brokenAt: Infinity, buckets: new Map(), priceLeg: new Map() };
  for (const b of model.buckets) if (b.side === side) out.buckets.set(b.key, { usd: newSteps(), assets: new Map() });
  walk: for (let i = 0; i < events.length; i++)
    for (const l of events[i].legs) {
      const b = out.buckets.get(l.bucket);
      if (!b) continue;
      if (l.amount == null || !l.symbol || isGap(l)) {
        out.brokenAt = i;
        break walk;
      }
      const parts = hasParts(l);
      let a = b.assets.get(l.symbol);
      if (!a) {
        a = { amount: newSteps(), usd: newSteps(), legs: { at: [], legs: [], timed: null } };
        b.assets.set(l.symbol, a);
      }
      step(a.amount, i, (a.amount.to[a.amount.to.length - 1] ?? 0) + l.amount);
      step(b.usd, i, (b.usd.to[b.usd.to.length - 1] ?? 0) + (atFace(l) ? l.amount : (l.usd ?? 0)));
      step(a.usd, i, addLeg(a.usd.to[a.usd.to.length - 1] ?? 0, l));
      if (parts) {
        a.legs.at.push(i);
        a.legs.legs.push(l);
      }
      if (l.amount > 0 && l.usd != null) {
        let p = out.priceLeg.get(l.symbol);
        if (!p) out.priceLeg.set(l.symbol, (p = newSteps()));
        // A leg whose price was not read leaves an earlier flow's price standing.
        if (!parts || l.price != null || p.at.length === 0) step(p, i, l);
      }
    }
  sums.sides[side] = out;
  return out;
}

/** The events of one event's transaction, first to last, and the one before
 *  them. Null where the page does not hold the event. */
export function txEventsOf(
  events: FocusEvent[],
  id: string,
): { first: number; last: number; events: FocusEvent[]; prev: FocusEvent | null } | null {
  const index = indexOf(events);
  const at = index.at.get(id);
  if (at == null) return null;
  const { tx } = events[at];
  let first = at;
  while (tx && first > 0 && events[first - 1].tx === tx) first--;
  const last = index.txEnd[at];
  return { first, last, events: events.slice(first, last + 1), prev: events[first - 1] ?? null };
}

/** Per events and flow kinds, each asset's first event with a flow, by side. */
const FIRST_MOVED = new WeakMap<
  FocusEvent[],
  WeakMap<readonly FlowBucket[], Partial<Record<FlowSide, Map<string, number>>>>
>();

/** The assets a side's flows had moved through event `last`, in order of
 *  first flow; interest alone is no flow. */
export function assetsMovedTo(
  { buckets }: { buckets: readonly FlowBucket[] },
  events: FocusEvent[],
  side: FlowSide,
  last: number,
): string[] {
  let by = FIRST_MOVED.get(events);
  if (!by) FIRST_MOVED.set(events, (by = new WeakMap()));
  let sides = by.get(buckets);
  if (!sides) by.set(buckets, (sides = {}));
  let first = sides[side];
  if (!first) {
    const keys = new Set(buckets.filter((b) => b.side === side).map((b) => b.key));
    first = new Map<string, number>();
    for (let i = 0; i < events.length; i++)
      for (const l of events[i].legs)
        if (l.symbol && !l.accrual && keys.has(l.bucket) && !first.has(l.symbol)) first.set(l.symbol, i);
    sides[side] = first;
  }
  return [...first].filter(([, i]) => i <= last).map(([s]) => s);
}

/** The dollar price a leg gives its asset. */
const legPrice = (l: FlowLeg): { price: number; block?: number | null; priceNote?: string } =>
  l.last ??
  (hasParts(l) && l.price != null
    ? { price: l.price, block: l.block, priceNote: l.priceNote }
    : { price: (l.usd as number) / (l.amount as number) });

/** The events a line adds through event `last`, or those less the event `card`:
 *  `at` the indexes of the events with a leg on it. */
const spanOf =
  (at: number[], events: FocusEvent[], last: number, card: number, key: string, symbol?: string) =>
  (earlier: boolean, usd = false): LineSpan => {
    const out: LineSpan = { events: 0 };
    // A dollar sum adds the events with a price; a token sum adds them all.
    const counted = lineEvents();
    let n = 0;
    for (const i of at.slice(0, countTo(at, last))) {
      if (earlier && i === card) continue;
      let added = 0;
      for (const l of events[i].legs)
        if (l.bucket === key && (symbol == null || l.symbol === symbol)) added += counted.add(l, events[i].id, usd);
      if (added === 0) continue;
      n += added;
      out.first ??= events[i].ts;
      out.last = events[i].ts;
    }
    return { ...out, events: n, ...(counted.out.length > 0 ? { out: counted.out } : {}) };
  };

/** `span` on a line, not enumerable: a sum's figures compare without it. */
function withSpan<T extends object>(o: T, span: TokenSumLine["span"]): T & Pick<TokenSumLine, "span"> {
  return span ? Object.defineProperty(o, "span", { value: span, enumerable: false }) : o;
}

/** A line's legs through event `last`, each with its event's time. */
function legsTo(x: LegSteps, events: FocusEvent[], last: number): FlowLeg[] {
  x.timed ??= x.legs.map((l, i) => ({ ...l, ts: events[x.at[i]].ts }));
  return x.timed.slice(0, countTo(x.at, last));
}

/** The legs behind a card's totals: every day row's through `row`, then
 *  `then`'s. */
function partsTo(model: FlowModel, sums: ModelSums, row: number, then: FlowLeg[]): BucketLegs {
  if (!sums.rowParts) {
    const by: NonNullable<ModelSums["rowParts"]> = new Map();
    model.rows.forEach((r, k) => {
      for (const l of r.legs) {
        if (!hasParts(l)) continue;
        let b = by.get(l.bucket);
        if (!b) by.set(l.bucket, (b = { at: [], legs: [], unpriced: [], left: Infinity, counted: Infinity }));
        b.at.push(k);
        b.legs.push(l);
        if (l.leftOut) b.left = Math.min(b.left, k);
        if (l.usd != null) b.counted = Math.min(b.counted, k);
        const symbol = isGap(l) ? l.symbol : undefined;
        if (symbol && !b.unpriced.some((u) => u.symbol === symbol)) b.unpriced.push({ row: k, symbol });
      }
    });
    sums.rowParts = by;
  }
  const out: BucketLegs = { legs: {}, unpriced: {} };
  for (const [k, b] of sums.rowParts) {
    const n = countTo(b.at, row);
    if (n > 0) out.legs[k] = b.legs.slice(0, n);
    const unpriced = b.unpriced.filter((u) => u.row <= row).map((u) => u.symbol);
    if (unpriced.length > 0) out.unpriced[k] = unpriced;
  }
  const tail = bucketLegs(then);
  // A line whose every leg is left out has no figure.
  for (const k of new Set([...sums.rowParts.keys(), ...(tail.left ?? [])])) {
    const b = sums.rowParts.get(k);
    if (!((b && b.left <= row) || tail.left?.includes(k))) continue;
    (out.left ??= []).push(k);
    if ((b && b.counted <= row) || tail.legs[k]?.some((l) => l.usd != null)) {
      if (tail.unpriced[k])
        tail.unpriced[k] = tail.unpriced[k].filter((s) => tail.legs[k].some((l) => isGap(l) && l.symbol === s));
    } else out.unpriced[k] = [...new Set([...(out.unpriced[k] ?? []), ...symbolsOf(out.legs[k] ?? [])])];
  }
  for (const [k, legs] of Object.entries(tail.legs)) out.legs[k] = out.legs[k] ? out.legs[k].concat(legs) : legs;
  for (const [k, syms] of Object.entries(tail.unpriced))
    out.unpriced[k] = [...new Set([...(out.unpriced[k] ?? []), ...syms])];
  return out;
}

/** `make`'s value as a property of `o`, made on the first read. */
export function onRead<K extends string, T>(o: object, key: K, make: () => T): void {
  let made: { v: T } | null = null;
  Object.defineProperty(o, key, { enumerable: true, configurable: true, get: () => (made ??= { v: make() }).v });
}

// ── The lifetime sum at one event ───────────────────────────────────────────

/** The running totals per bucket once the event's transaction had run
 *  (`after`), and that less this event's legs (`before`). */
export interface EventCum {
  before: Record<string, number>;
  after: Record<string, number>;
  /** False where the page lacks an event of that day and cannot tell which
   *  side of this one it fell: the totals then leave it out, and the card says
   *  so. They stand at the event either way (ui-jobs 1307, 1308). */
  exact: boolean;
  /** Where not `exact`: the assets with no price on the page at an event of
   *  the day, if that and no missing event is the reason. */
  noPrice?: string[];
  /** Where not `exact`: the page holds every event of the day, prices each, and
   *  the day's row counts one at other dollars. */
  otherUsd?: true;
  /** The event's day, as a stop of the model. */
  stop: number;
  /** The buckets this event filled, and its legs. */
  buckets: Set<string>;
  legs: FocusEvent["legs"];
  /** Events after this one in the position's history. */
  later: boolean;
  /** Each line's legs that carry their parts through the transaction, for the
   *  receipts, and the assets of its unpriced
   *  ones (`bucketLegs`). Listed on the first read. */
  readonly parts: BucketLegs;
  /** Where the totals stop, for the count of what a line adds. */
  readonly cut: LineCut;
}

/** A leg's figure agrees with the day row's where it is within a dollar, or
 *  a hundredth of a percent of a larger move. */
const agrees = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 1e-4);

/** An event's dollars added to running totals per bucket. */
function addLegs(into: Record<string, number>, e: FocusEvent, sign: 1 | -1 = 1): void {
  for (const l of e.legs) if (l.usd != null && l.bucket in into) into[l.bucket] = addLeg(into[l.bucket], l, sign);
}

/** When the first and last of a group's events ran, in unix seconds. */
export type GroupSpan = { firstAt: number; lastAt: number };

/** The running totals around one event: the day row before its day, plus the
 *  legs of that day's events through its transaction (the account the card
 *  states is the transaction's); on the page's first day, where older events
 *  are missing, the day row less the events after it. `events` ascending;
 *  `model` the whole life (not a window); `groups` those the page holds closed. */
export function eventCum(
  model: FlowModel,
  events: FocusEvent[],
  id: string,
  groups?: readonly GroupSpan[] | null,
): EventCum | null {
  const index = indexOf(events);
  const at = index.at.get(id);
  if (at == null) return null;
  const ev = events[at];
  const stop = dayOf(ev.ts) - model.start / DAY_MS;
  const sums = sumsOf(model, events);
  const ri = sums.rowOf.get(stop);
  if (ri == null) return null;
  const row = model.rows[ri];
  const day = daySums(model, events, sums, stop, ri);
  // Through this event and the rest of its transaction.
  const last = index.txEnd[at];
  const after: Record<string, number> = {};
  // A page that holds the newest events lacks the oldest ones of its first day:
  // there the totals are the day's close less the events after this one, unless
  // a closed group may hold one of those, or the row counts one at other
  // dollars than the page does, or at some where the page has no price.
  const today = dayOf(ev.ts);
  const later = (index.days.get(today) ?? []).filter((i) => i > last);
  // A served row lists no legs, so it cannot say. Where the day agrees with its
  // row, nothing asks for them.
  const rowLegs = day.exact ? null : rowPriced(model, sums, ri);
  const rowPrices = (id: string, l: FlowLeg) => !rowLegs || rowLegs.usd.has(legKey(id, l));
  const asInRow = ({ id, legs }: FocusEvent) => {
    if (legs.some((l) => isGap(l) && rowPrices(id, l))) return false;
    if (!rowLegs?.events.has(id)) return true;
    const page = new Map<string, number>();
    for (const l of legs) if (l.usd != null) page.set(legKey(id, l), (page.get(legKey(id, l)) ?? 0) + l.usd);
    return [...page].every(([k, usd]) => agrees(usd, rowLegs.usd.get(k) ?? 0));
  };
  const fromClose =
    !day.exact &&
    dayOf(events[0].ts) === today &&
    later.every((i) => asInRow(events[i])) &&
    !groups?.some((g) => g.lastAt >= ev.ts && dayOf(g.firstAt) <= today);
  const exact = day.exact || fromClose;
  const lacksEvent = () =>
    rowLegs ? [...rowLegs.events].some((id) => !index.at.has(id)) : dayOf(events[0].ts) === today;
  const lacks = !exact && lacksEvent();
  const noPrice =
    exact || lacks
      ? []
      : (index.days.get(today) ?? []).flatMap((i) =>
          events[i].legs.flatMap((l) => (isGap(l) && l.symbol && rowPrices(events[i].id, l) ? [l.symbol] : [])),
        );
  if (fromClose) {
    for (const { key } of model.buckets) after[key] = row.cum[key] ?? 0;
    for (const i of later) addLegs(after, events[i], -1);
  } else
    for (const { key } of model.buckets) {
      const s = day.after.get(key);
      after[key] = (s && stepAt(s, last)) ?? day.prev[key] ?? 0;
    }
  const before = { ...after };
  addLegs(before, ev, -1);
  const cum = {
    before,
    after,
    exact,
    ...(noPrice.length > 0
      ? { noPrice: [...new Set(noPrice)] }
      : !exact && !lacks && rowLegs && rowLegs.events.size > 0
        ? { otherUsd: true as const }
        : {}),
    stop,
    buckets: new Set(ev.legs.filter((l) => !(l.accrual && Math.abs(l.usd ?? 0) < 0.5)).map((l) => l.bucket)),
    legs: ev.legs,
    later: at < events.length - 1 || ri < model.rows.length - 1,
  };
  // The legs behind the totals: every earlier day's, then this day's through
  // the transaction, counted as the totals are. A served series states no legs:
  // no line can list them.
  onRead(cum, "parts", () => {
    if (!model.hasLegs) return servedParts(row);
    if (fromClose) {
      const ids = new Set(later.map((i) => events[i].id));
      return partsTo(
        model,
        sums,
        ri - 1,
        row.legs.filter((l) => l.event == null || !ids.has(l.event)),
      );
    }
    const own: FlowLeg[] = [];
    for (const i of index.days.get(dayOf(ev.ts)) ?? [])
      if (i <= last) for (const l of events[i].legs) own.push({ ...l, ts: events[i].ts });
    return partsTo(model, sums, ri - 1, own);
  });
  onRead(cum, "cut", (): LineCut => {
    const event = { id: ev.id, ts: ev.ts };
    const later = new Set<string>();
    for (let i = last + 1; events[i]?.ts === ev.ts; i++) later.add(events[i].id);
    return { ts: ev.ts, later, event };
  });
  return cum as typeof cum & { parts: BucketLegs; cut: LineCut };
}

/** A line of the event card's sum: the panel's line, and whether the event moved
 *  it. The ledger draws what it stood at before as another row, which counts the
 *  events left out of it (lib/shared/event-ledger.ts). */
export type EventSumLine = SumLine & { hl: boolean };

/** One side's sum as of the event: every line in whole dollars landing on
 *  `held`, what the side holds or owes once the event had run (the card's
 *  figure), the balancing item the remainder of the printed lines. */
export function eventSideSum(
  model: FlowModel,
  side: FlowSide,
  cum: EventCum,
  held: number,
): Omit<SideSumRows, "lines"> & { lines: EventSumLine[] } {
  const st = sideStateFor(model, side, cum.after, held, cum.parts);
  const unit = unitOf(model, side);
  const rows = sideSumRows(st, unit);
  return {
    ...rows,
    lines: rows.lines.map((l) => ({ ...l, hl: cum.buckets.has(l.key) })),
  };
}

// ── The sum in the side's token ─────────────────────────────────────────────
// Where the family's replay states each side's tokens (FocusEvent.sides, the
// Liquity family), the card's sum is in the side's token: each line the
// running total of its legs' token amounts, landing on the tokens held or
// owed once the transaction had run. The replay's legs add to its recorded
// balances, so the token lines need no balancing item; the price's effect
// (Market move) exists only in USD.

/** A line of the event card's sum in the side's token. */
export interface TokenSumLine {
  key: string;
  label: string;
  kind: "in" | "out" | "interest";
  /** Signed, in units of the printed last decimal. */
  units: number;
  sign: SumSign;
  /** Unsigned, at the side's decimals: "1.2500". */
  amount: string;
  hl: boolean;
  /** On this event's line, what it stood at just before the event. */
  before: string | null;
  /** The events the line adds, or those before this one (`earlier`): read when
   *  a receipt opens. Not on an interest line, which adds none. */
  span?: (earlier: boolean, usd?: boolean) => LineSpan;
}

export interface TokenSum {
  symbol: string;
  decimals: number;
  lines: TokenSumLine[];
  /** What is held or owed, printed; the lines add to `units`. */
  total: { units: number; amount: string };
  /** What was held or owed just before the event's transaction, printed,
   *  where the transaction moved the side; and its signed move. */
  before: string | null;
  move: number;
  /** Each bucket's running total in tokens, unrounded. */
  after: Record<string, number>;
  held: number;
}

/** The decimals a side's token sum prints at: a $1-face side at cents, else
 *  about five significant digits of the largest figure. */
export function tokenDecimals(max: number, face: boolean): number {
  if (face) return 2;
  if (!(max > 0)) return 4;
  if (max >= 1000) return 2;
  if (max >= 100) return 3;
  if (max >= 1) return 4;
  return Math.min(8, 3 + Math.ceil(-Math.log10(max)));
}

/** "1,234.5000": unsigned, at `decimals`. */
export function fmtTokens(v: number, decimals: number): string {
  return numberText(Math.abs(v), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

const isFace = (model: FlowModel, side: FlowSide) => model.words.moment?.face?.includes(side) ?? false;

/** The decimals a side's token sum prints at once the event's transaction had
 *  run (`eventTokenSum`'s), for the closed card. */
export function eventTokenDecimals(
  model: FlowModel,
  events: FocusEvent[],
  side: FlowSide,
  cum: EventCum,
  id: string,
): number | null {
  const at = indexOf(events).at.get(id);
  const ev = at == null ? null : events[at];
  if (at == null || !ev?.sides) return null;
  const last = indexOf(events).txEnd[at];
  const run = tokenSums(model, events);
  let max = Math.max(0, (events[last].sides?.[side] ?? ev.sides[side]).held);
  for (const b of model.buckets)
    if (b.side === side) max = Math.max(max, Math.abs(stepAt(run.get(b.key) as Steps<number>, last) ?? 0));
  return tokenDecimals(max, isFace(model, side));
}

/** One side's sum as of the event in its token, where the events state the
 *  side's tokens (FocusEvent.sides); null elsewhere. The lines are rounded
 *  together to the side's decimals so they add to the printed total. */
export function eventTokenSum(
  model: FlowModel,
  events: FocusEvent[],
  side: FlowSide,
  cum: EventCum,
  id: string,
): TokenSum | null {
  const at = indexOf(events).at.get(id);
  const ev = at == null ? null : events[at];
  if (at == null || !ev?.sides) return null;
  const last = indexOf(events).txEnd[at];
  const buckets = model.buckets.filter((b) => b.side === side);
  const run = tokenSums(model, events);
  const after: Record<string, number> = Object.fromEntries(
    buckets.map((b) => [b.key, stepAt(run.get(b.key) as Steps<number>, last) ?? 0]),
  );
  const before = { ...after };
  for (const l of ev.legs) if (l.bucket in before && l.amount != null) before[l.bucket] -= l.amount;
  const s = events[last].sides?.[side] ?? ev.sides[side];
  const held = Math.max(0, s.held);
  const ordered = [...buckets.filter((b) => b.dir === "in"), ...buckets.filter((b) => b.dir === "out")];
  const max = Math.max(held, ...ordered.map((b) => Math.abs(after[b.key])));
  const decimals = tokenDecimals(max, isFace(model, side));
  const scale = 10 ** decimals;
  const signed = ordered.map((b) => (b.dir === "out" ? -1 : 1) * after[b.key] * scale);
  const totalUnits = Math.round(held * scale);
  const parts = apportionSigned(signed, totalUnits);
  const lines: TokenSumLine[] = [];
  ordered.forEach((b, i) => {
    if (parts[i] === 0) return;
    const hl = cum.buckets.has(b.key);
    lines.push(
      withSpan(
        {
          key: b.key,
          label: b.label,
          kind: b.dir,
          units: parts[i],
          sign: (lines.length === 0 && parts[i] > 0 ? "" : parts[i] < 0 ? "−" : "+") as SumSign,
          amount: fmtTokens(parts[i] / scale, decimals),
          hl,
          before: hl ? fmtTokens(before[b.key], decimals) : null,
        },
        spanOf((run.get(b.key) as Steps<number>).at, events, last, at, b.key),
      ),
    );
  });
  const move = ev.sides[side].amount;
  const moved = Math.round(move * scale) !== 0;
  // A side that held nothing before (an open, a first deposit) states its
  // after alone.
  const beforeUnits = Math.round(Math.max(0, held - move) * scale);
  return {
    symbol: ev.sides[side].symbol,
    decimals,
    lines,
    total: { units: totalUnits, amount: fmtTokens(totalUnits / scale, decimals) },
    before: moved && beforeUnits !== 0 ? fmtTokens(beforeUnits / scale, decimals) : null,
    move: moved ? move : 0,
    after,
    held,
  };
}

// ── The sum by asset (the Aave family) ──────────────────────────────────────
// A side of an Aave-family account can hold several assets, each its own
// token. Each line states its running total per asset; the interest each
// reserve's index added is the asset's balance at the block less every flow
// in it, so each asset's lines add to its balance in its token. A side
// holding one asset reads as the Liquity family's (`assetTokenSum`); with
// several, only the dollars add across them.

/** One asset of a side at the event: its balance once the transaction had
 *  run and just before it, in tokens, and the oracle price at the block. */
export interface AssetBalance {
  symbol: string;
  amount: number;
  before: number;
  price: number | null;
  /** The block the price stands at, and where it comes from, for the
   *  receipts (ui-jobs 743). */
  block?: number | null;
  priceNote?: string;
  /** With no price: the oracle gave none, it was not read, the page did not ask
   *  for it, or the nearest one stands too far from the event, `far` naming where ("from 3 Sep 2022"). */
  noPrice?: "none" | "unread" | "unasked" | { far: string };
  /** The day of the price (Unix seconds), where it is an old one at the event
   *  (`NEAR_DAYS`). */
  pricedAt?: number;
  /** The event left the market alone: its last recorded balance, with the
   *  interest its index added by the event's block. */
  grown?: true;
  /** Where the asset is held in more than one market: each one's balance and
   *  price (lib/shared/market-balances.ts). `price` is one figure for them all. */
  markets?: MarketBalance[];
  /** The market that holds it, where the position has held it in several. */
  market?: string;
}

/** One market's part of an asset's balance, by the market's name. */
export type MarketBalance = Omit<AssetBalance, "symbol" | "pricedAt" | "market" | "markets"> & {
  market: string;
};

/** A market's part of an amount, at the market's price. */
export type MarketAmount = Omit<MarketBalance, "before">;

export interface AssetSumLine {
  key: string;
  label: string;
  kind: "in" | "out" | "interest";
  /** Per asset, in tokens: a flow's running total (unsigned), or the
   *  interest (signed). */
  parts: { symbol: string; amount: number; span?: TokenSumLine["span"] }[];
  hl: boolean;
}

export interface AssetSum {
  side: FlowSide;
  lines: AssetSumLine[];
  /** Every asset the side's flows or balances name. */
  symbols: string[];
  balances: AssetBalance[];
  /** The interest line's dollars at the block's prices (an asset no longer
   *  held at the price of its latest flow); null where an asset with interest
   *  has no price. */
  interestUsd: number | null;
  /** Each asset's interest in its token, and the price it is valued at,
   *  with that price's block and source where the balance read names them. */
  interest: {
    symbol: string;
    amount: number;
    price: number | null;
    block?: number | null;
    priceNote?: string;
    /** Each market's part, where two hold the asset at two prices. */
    markets?: readonly MarketAmount[];
    /** Why it has no dollars, where its markets are the reason. */
    none?: string;
  }[];
  /** Running tokens per bucket and asset once the transaction had run, and
   *  less this event's legs; and the running USD per bucket and asset, each
   *  leg at its block's price. */
  after: Record<string, Record<string, number>>;
  before: Record<string, Record<string, number>>;
  usd: Record<string, Record<string, number>>;
  /** The legs per bucket and asset that carry their parts, for the
   *  receipts. Listed on the first read. */
  readonly legs: Record<string, Record<string, FlowLeg[]>>;
}

/** The interest line's key and words. */
export const interestLine = (side: FlowSide) => ({
  key: `${side}-index-interest`,
  label: side === "collateral" ? "Interest earned" : "Interest",
});

/** How a family words and floors the interest line of a side by asset. */
export interface AssetSumOptions {
  /** The interest line's words, where the family's buckets already name the
   *  interest its events booked (a Compound V2-family account): the line
   *  then holds the interest since each market's last event. */
  interestLabel?: string;
  /** An asset's interest smaller than this share of its balance is the
   *  float's rounding of a balance its legs already add to, not interest. */
  relDust?: number;
}

/** One side's sum by asset as of the event; null where the page does not
 *  hold every flow before it (its legs do not meet the day rows), so the
 *  tokens cannot be counted. `balances`: the side's assets at the block. */
export function eventAssetSum(
  model: FlowModel,
  events: FocusEvent[],
  side: FlowSide,
  cum: EventCum,
  id: string,
  balances: AssetBalance[],
  opts: AssetSumOptions = {},
): AssetSum | null {
  const at = indexOf(events).at.get(id);
  if (at == null || model.opening) return null;
  const last = indexOf(events).txEnd[at];
  const run = sideSums(model, events, side);
  if (run.brokenAt <= last) return null;
  const buckets = model.buckets.filter((b) => b.side === side);
  const after: Record<string, Record<string, number>> = {};
  const usd: Record<string, number> = {};
  const usdBy: Record<string, Record<string, number>> = {};
  for (const [key, b] of run.buckets) {
    usd[key] = stepAt(b.usd, last) ?? 0;
    after[key] = {};
    usdBy[key] = {};
    for (const [s, a] of b.assets) {
      const amount = stepAt(a.amount, last);
      if (amount == null) break;
      after[key][s] = amount;
      usdBy[key][s] = stepAt(a.usd, last) ?? 0;
    }
  }
  // Each asset's price at its latest flow, for the interest of an asset the
  // side no longer holds (no read at the block prices it).
  const flowPrice = (s: string) => {
    const steps = run.priceLeg.get(s);
    const l = steps && stepAt(steps, last);
    return l ? legPrice(l) : null;
  };
  // The page holds every flow: it holds as many events as the history has,
  // or its legs meet the running totals the card states.
  const holdsAll = model.totalEvents > 0 && events.length >= model.totalEvents;
  for (const b of buckets) {
    const want = cum.after[b.key] ?? 0;
    if (!holdsAll && Math.abs(usd[b.key] - want) > Math.max(1, Math.abs(want) * 1e-3)) return null;
  }
  const before: Record<string, Record<string, number>> = Object.fromEntries(
    buckets.map((b) => [b.key, { ...after[b.key] }]),
  );
  for (const l of events[at].legs)
    if (l.bucket in before && l.symbol && l.amount != null)
      before[l.bucket][l.symbol] = (before[l.bucket][l.symbol] ?? 0) - l.amount;
  const order = [...buckets.filter((b) => b.dir === "in"), ...buckets.filter((b) => b.dir === "out")];
  const symbols: string[] = [];
  const note = (s: string) => {
    if (!symbols.includes(s)) symbols.push(s);
  };
  for (const b of balances) if (b.amount > 0) note(b.symbol);
  for (const b of order) for (const s of Object.keys(after[b.key])) if (Math.abs(after[b.key][s]) > 1e-12) note(s);
  const lines: AssetSumLine[] = [];
  for (const b of order) {
    const parts = symbols
      .filter((s) => Math.abs(after[b.key][s] ?? 0) > 1e-12)
      .map((s) =>
        withSpan(
          { symbol: s, amount: after[b.key][s] },
          spanOf(run.buckets.get(b.key)?.assets.get(s)?.amount.at ?? [], events, last, at, b.key, s),
        ),
      );
    if (parts.length > 0) lines.push({ key: b.key, label: b.label, kind: b.dir, parts, hl: cum.buckets.has(b.key) });
  }
  const flowsOf = (s: string) =>
    order.flatMap((b) => {
      const x = run.buckets.get(b.key)?.assets.get(s)?.legs;
      if (!x?.legs.some((l) => l.market != null)) return [];
      const sign = b.dir === "out" ? (-1 as const) : (1 as const);
      return legsTo(x, events, last).map((leg) => ({ sign, leg }));
    });
  // Each asset's interest: its balance less every flow in it.
  const interest = symbols.map((s) => {
    let net = 0;
    for (const b of order) net += (b.dir === "out" ? -1 : 1) * (after[b.key][s] ?? 0);
    const bal = balances.find((x) => x.symbol === s);
    const amount = (bal?.amount ?? 0) - net;
    // At the balance read's price; an asset no longer held at its latest flow's.
    // Of an asset held in several markets, each market's part.
    const f = flowPrice(s);
    const price = bal?.price ?? f?.price ?? null;
    const apart = interestApart(bal, amount, price, flowsOf(s));
    if (apart && "none" in apart) return { symbol: s, amount, price: null, none: apart.none };
    if (apart) return { symbol: s, amount, price: price ?? apart[0].price, markets: apart };
    if (bal?.price != null) return { symbol: s, amount, price: bal.price, block: bal.block, priceNote: bal.priceNote };
    return f ? { symbol: s, amount, ...f } : { symbol: s, amount, price: null };
  });
  const rel = opts.relDust ?? 0;
  const earned = interest.filter(
    (p) =>
      Math.abs(p.amount) > Math.max(1e-12, rel * Math.abs(balances.find((x) => x.symbol === p.symbol)?.amount ?? 0)),
  );
  // Each asset's interest as shown times its price as shown, to the cent.
  let interestUsd: number | null = 0;
  for (const p of earned)
    interestUsd =
      p.price == null || interestUsd == null
        ? null
        : interestParts(p).reduce((a, x) => addCents(a, signedShownUsd(x.amount, x.price as number)), interestUsd);
  if (earned.length > 0)
    lines.push({
      ...interestLine(side),
      ...(opts.interestLabel ? { label: opts.interestLabel } : {}),
      kind: "interest",
      parts: earned.map(({ symbol, amount }) => ({ symbol, amount })),
      hl: false,
    });
  const sum = { side, lines, symbols, balances, interestUsd, interest, after, before, usd: usdBy };
  onRead(sum, "legs", () => {
    const by: AssetSum["legs"] = {};
    for (const [key, b] of run.buckets) {
      by[key] = {};
      for (const [s, a] of b.assets) {
        const legs = legsTo(a.legs, events, last);
        if (legs.length > 0) by[key][s] = legs;
      }
    }
    return by;
  });
  return sum as typeof sum & Pick<AssetSum, "legs">;
}

/** The decimals a side by asset that holds one asset prints its tokens at
 *  (`assetTokenSum`'s), for the closed card. */
export function assetSumDecimals(sum: AssetSum): number | null {
  if (sum.symbols.length !== 1) return null;
  const held = Math.max(0, sum.balances.find((b) => b.symbol === sum.symbols[0])?.amount ?? 0);
  return tokenDecimals(Math.max(held, ...sum.lines.map((l) => Math.abs(l.parts[0].amount))), false);
}

/** An asset's interest as the amounts and prices its dollars add up. */
export const interestParts = (p: AssetSum["interest"][number]): readonly Omit<MarketAmount, "market">[] =>
  p.markets ?? [p];

/** An asset's interest as legs: its amount as the balance less the flows, at
 *  the balance read's price; a leg a market where two hold it at two prices. */
export const interestLegs = (side: FlowSide, i: AssetSum["interest"][number]): FlowLeg[] =>
  (i.markets ?? [{ ...i, market: null }]).map((x) => {
    const note = x.priceNote ?? "the price the side's balance read carries";
    return flowLeg({
      bucket: interestLine(side).key,
      symbol: i.symbol,
      amount: Math.abs(x.amount),
      price: x.price,
      block: x.block ?? null,
      priceNote: x.market ? `${x.market}: ${note}` : note,
    });
  });

/** A signed amount's shown product: the sign kept, the product of the
 *  magnitudes as shown. */
export const signedShownUsd = (amount: number, price: number): number =>
  (amount < 0 ? -1 : 1) * shownUsd(Math.abs(amount), price);

/** A side by asset that holds one asset, as a sum in that token: the lines
 *  rounded together to its decimals so they add to its balance. Null where
 *  the side names several assets. */
export function assetTokenSum(sum: AssetSum): TokenSum | null {
  if (sum.symbols.length !== 1) return null;
  return assetTokenSumFor(sum, sum.symbols[0]);
}

/** One asset of a side by asset as a sum in its token, the lines rounded
 *  together to its decimals so they add to its balance. */
export function assetTokenSumFor(sum: AssetSum, symbol: string): TokenSum {
  const bal = sum.balances.find((b) => b.symbol === symbol);
  const held = Math.max(0, bal?.amount ?? 0);
  const mine = sum.lines.filter((l) => l.parts.some((p) => p.symbol === symbol));
  const amountOf = (l: AssetSumLine) => l.parts.find((p) => p.symbol === symbol)?.amount ?? 0;
  const signedOf = (l: AssetSumLine) => (l.kind === "out" ? -1 : 1) * amountOf(l);
  const max = Math.max(held, ...mine.map((l) => Math.abs(amountOf(l))));
  const decimals = tokenDecimals(max, false);
  const scale = 10 ** decimals;
  const totalUnits = Math.round(held * scale);
  const parts = apportionSigned(
    mine.map((l) => signedOf(l) * scale),
    totalUnits,
  );
  const lines: TokenSumLine[] = [];
  mine.forEach((l, i) => {
    if (parts[i] === 0) return;
    lines.push(
      withSpan(
        {
          key: l.key,
          label: l.label,
          kind: l.kind,
          units: parts[i],
          sign: (lines.length === 0 && parts[i] > 0 ? "" : parts[i] < 0 ? "−" : "+") as SumSign,
          amount: fmtTokens(parts[i] / scale, decimals),
          hl: l.hl,
          before: l.hl ? fmtTokens(sum.before[l.key]?.[symbol] ?? 0, decimals) : null,
        },
        l.parts.find((p) => p.symbol === symbol)?.span,
      ),
    );
  });
  const move = held - Math.max(0, bal?.before ?? 0);
  const moved = Math.round(move * scale) !== 0;
  // Same rule as eventTokenSum: a side that held nothing before states its after alone.
  const beforeUnits = Math.round(Math.max(0, bal?.before ?? 0) * scale);
  const after: Record<string, number> = {};
  for (const l of mine) after[l.key] = amountOf(l);
  return {
    symbol,
    decimals,
    lines,
    total: { units: totalUnits, amount: fmtTokens(totalUnits / scale, decimals) },
    before: moved && beforeUnits !== 0 ? fmtTokens(beforeUnits / scale, decimals) : null,
    move: moved ? move : 0,
    after,
    held,
  };
}

/** The side's dollar lines with the interest by asset on its own line
 *  (`AssetSum.interestUsd`, at the block's prices) before the balancing
 *  item, which then holds the price's effect alone ("Market move"). Where the
 *  interest has no price, the lines are `eventSideSum`'s. */
export function eventSideSumByAsset(
  model: FlowModel,
  sum: AssetSum,
  cum: EventCum,
  held: number,
): ReturnType<typeof eventSideSum> {
  const rows = eventSideSum(model, sum.side, cum, held);
  const il = sum.lines.find((l) => l.kind === "interest");
  const inCents = rows.total.cents != null;
  const none = sum.interest.find((p) => p.none)?.none;
  if (il && none && inCents) {
    const line: EventSumLine = {
      key: il.key,
      label: il.label,
      kind: "in",
      seg: { key: il.key, label: il.label, fill: "estimate", width: 0, value: 0, market: { none } },
      dollars: 0,
      sign: "",
      amount: NO_FIGURE,
      none,
      hl: false,
    };
    const lines = [...rows.lines.filter((l) => l.kind !== "rest"), line];
    return {
      ...rows,
      lines: centsRest(
        rows,
        lines,
        rows.lines.find((l) => l.kind === "rest"),
        sum.side,
        model,
      ),
    };
  }
  if (!il || sum.interestUsd == null) return rows;
  const dollars = inCents ? roundAway(sum.interestUsd) : Math.round(sum.interestUsd);
  const flows = rows.lines.filter((l) => l.kind !== "rest");
  const rest = rows.lines.find((l) => l.kind === "rest");
  const legs = il.parts.flatMap((p) => {
    const of = sum.interest.find((x) => x.symbol === p.symbol);
    return of ? interestLegs(sum.side, of) : [];
  });
  const interest: EventSumLine = {
    key: il.key,
    label: il.label,
    kind: "in",
    seg: { key: il.key, label: il.label, fill: "estimate", width: 0, value: sum.interestUsd, legs },
    dollars,
    sign: (inCents ? sum.interestUsd : dollars) < 0 ? "−" : "+",
    amount: wholeUsd(inCents ? sum.interestUsd : dollars, unitOf(model, sum.side)),
    hl: false,
    ...(inCents ? { cents: sum.interestUsd } : {}),
  };
  const shown = inCents ? Math.abs(sum.interestUsd) >= 0.005 : dollars !== 0;
  const lines: EventSumLine[] = shown ? [...flows, interest] : [...flows];
  if (inCents) return { ...rows, lines: centsRest(rows, lines, rest, sum.side, model) };
  const restDollars = rows.total.dollars - lines.reduce((a, l) => a + l.dollars, 0);
  const restSeg: FlowSegment = rest?.seg ?? {
    key: `${sum.side}-market`,
    label: "Market move",
    fill: "estimate",
    width: 0,
    value: 0,
  };
  if (restDollars !== 0)
    lines.push({
      key: restSeg.key,
      label: "Market move",
      kind: "rest",
      seg: { ...restSeg, label: "Market move", note: "the change in each asset's price since its flows" },
      dollars: restDollars,
      sign: restDollars < 0 ? "−" : "+",
      amount: wholeUsd(restDollars, unitOf(model, sum.side)),
      hl: false,
    });
  if (lines.length > 0 && lines[0].dollars > 0) lines[0] = { ...lines[0], sign: "" };
  return { ...rows, lines };
}

/** The balancing item of a sum in cents once the interest has its line: the
 *  held cents less every line's, or no figure where a line has none. */
function centsRest(
  rows: ReturnType<typeof eventSideSum>,
  lines: EventSumLine[],
  rest: EventSumLine | undefined,
  side: FlowSide,
  model: FlowModel,
): EventSumLine[] {
  const held = rows.total.cents ?? rows.total.dollars;
  const blocked = lines.some((l) => l.cents == null) || rest?.none != null;
  const seg: FlowSegment = rest?.seg ?? {
    key: `${side}-market`,
    label: "Market move",
    fill: "estimate",
    width: 0,
    value: 0,
  };
  const out = [...lines];
  if (blocked) {
    const none = rest?.none ?? (lines.some((l) => l.none) ? NO_INTEREST_REST : NO_PRICE_REST);
    out.push({
      key: seg.key,
      label: "Market move",
      kind: "rest",
      seg: { ...seg, market: { none } },
      dollars: 0,
      sign: "",
      amount: NO_FIGURE,
      none,
      hl: false,
    });
  } else {
    const lineCents = centsOf(lines.reduce((a, l) => a + (l.cents ?? 0), 0));
    const cents = centsOf(held - lineCents);
    if (Math.abs(cents) >= 0.005)
      out.push({
        key: seg.key,
        label: "Market move",
        kind: "rest",
        seg: {
          ...seg,
          label: "Market move",
          note: "the change in each asset's price since its flows",
          market: { cents, held, lines: lineCents },
        },
        dollars: roundAway(cents),
        sign: cents < 0 ? "−" : "+",
        amount: wholeUsd(cents, unitOf(model, side)),
        cents,
        hl: false,
      });
  }
  if (out.length > 0 && (out[0].cents ?? 0) > 0) out[0] = { ...out[0], sign: "" };
  return out;
}

/** Why Market move has none beside an interest that has none. */
export const NO_INTEREST_REST = "No dollar figure: the interest above has none.";
const NO_PRICE_REST = "No dollar figure: a line above has no price at its block.";

// ── The shared state ────────────────────────────────────────────────────────

export interface FlowFocusState {
  cursor: FlowCursorAt | null;
  /** The chart's frozen day (absolute UTC day; today's at the live stop), or
   *  null while the cursor is not frozen. */
  frozenDay: number | null;
  /** A card's "View on chart": the chart's cursor goes to that day's close
   *  and freezes there. The timeline is untouched. `free`: the cursor goes
   *  there unfrozen (the chip's × while the timeline follows the chart).
   *  `quiet`: an event was opened; a panel closed at its heading stays closed. */
  move: { ts: number; n: number; free?: boolean; quiet?: boolean } | null;
  /** The cut applied to the timeline by "Sync to chart": the
   *  list holds every event up to `endTs` (that day's close), named `word`
   *  ("2 Sep '26"). Null where nothing is cut. Freezing or moving the chart
   *  leaves it where it is; the chip's × clears it. The address bar carries
   *  it as `?to=2026-09-02` (`useRewindParam`). */
  rewind: { endTs: number; word: string } | null;
  /** "Timeline follows the chart" (ui-jobs 305): the timeline is cut at
   *  `cursor` wherever it goes. The reader's preference, kept with Display's
   *  others (`useFollowPreference`). While it is on, `rewind` holds the day the
   *  cursor is frozen on, so the address bar carries a frozen cut only. */
  follow: boolean;
  /** Bumped to bring the cut's top card into view and flash its header (the
   *  chip's text). "Sync to chart" cuts without it: the page stays where it is. */
  go: number;
  /** A cut restored from the address bar: the chart's cursor goes to its
   *  day (`endTs`, that day's close) and freezes there. */
  restore: { endTs: number; n: number } | null;
  /** Where the page's Lifetime flows panel stands: `waiting` while it reads
   *  the history it draws from, `settled` once it has drawn or found nothing
   *  to draw, null where no panel has said. The timeline holds back its Date
   *  pill while it waits, so a page whose chart is about to tie draws none
   *  (`timelineDates` in lib/shared/timeline-dates.ts). */
  flows: FlowsStanding;
}

export interface FlowFocusStore {
  get: () => FlowFocusState;
  set: (patch: Partial<FlowFocusState>) => void;
  subscribe: (fn: () => void) => () => void;
}

export function createFlowFocusStore(): FlowFocusStore {
  let state: FlowFocusState = {
    cursor: null,
    frozenDay: null,
    move: null,
    rewind: null,
    follow: false,
    go: 0,
    restore: null,
    flows: null,
  };
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set: (patch) => {
      state = { ...state, ...patch };
      for (const fn of subs) fn();
    },
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

// ── The timeline's rewind ───────────────────────────────────────────────────

/** The cut the timeline reads. With "Timeline follows the chart" on it is the
 *  chart's cursor (none at today), and the stored cut while the panel is not
 *  mounted or a cut from the address bar is still putting the cursor on its
 *  day; off, the cut "Sync to chart" stored. */
export function timelineCut(
  s: Pick<FlowFocusState, "cursor" | "rewind" | "follow" | "restore">,
): { endTs: number; word: string } | null {
  if (!s.follow || !s.cursor || s.restore) return s.rewind;
  return s.cursor.live ? null : { endTs: s.cursor.endTs, word: s.cursor.word };
}

/** A newest-first list cut to what happened by `cut` (unix seconds); the
 *  list whole where `cut` is null. What goes is always the list's top. */
export function rewindEvents<E extends { timestamp: number }>(events: E[], cut: number | null): E[] {
  return cut == null ? events : events.filter((e) => e.timestamp <= cut);
}

/** Rows over a newest-first flat list, cut to what began by `cut`: a row
 *  stays where its oldest moment (`oldest`) is on or before the cut, and each
 *  kept row's `flatIdx` moves up by the flat events cut before it: the
 *  `removed` newest, less any a straddling row sits above. A row straddling
 *  the cut stays; its members answer the cut. */
export function rewindRows<R extends { flatIdx: number }>(
  rows: R[],
  cut: number | null,
  oldest: (row: R) => number,
  removed: number,
): R[] {
  if (cut == null) return rows;
  return rows
    .filter((r) => oldest(r) <= cut)
    .map((r) => (removed ? { ...r, flatIdx: r.flatIdx - Math.min(r.flatIdx, removed) } : r));
}
