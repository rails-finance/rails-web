// A Uniswap position over time, as the Chart tab reads it
// (lib/shared/flows-timeline.ts): its two tokens, in the pool's quote token at
// the pool's price. The liquidity stays between events while the price moves,
// and the price alone splits it between the two tokens, so a day the page has a
// price for has its amounts too.
//
// A price is read at each event that gives one and on each of the last 30 days.
// A day with no price within 7 days before it has no figure: today's price is
// never taken for it.

import { formatDate } from "@/lib/date";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import {
  daysFromEvents,
  unitScaleFor,
  type FlowBucket,
  type FlowDayRow,
  type FlowEvent,
  type FlowLeg,
  type FlowTimeline,
  type FlowUnsure,
} from "@/lib/shared/flows-timeline";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { BandPoint, DayObs, PriceBand } from "@/lib/shared/price-series";
import { amountsFor, type Amounts, type PoolPosition, Pricer } from "./position";
import { isNothing, type UniEvent, type UniHistory, type UniPriceRead } from "./position-events";
import type { UniPositionRead } from "./types";

const DAY_S = 86_400;
const BASE = "base";
const QUOTE = "quote";

const BUCKETS: FlowBucket[] = [
  { key: "added", label: "Added", event: "Add liquidity", side: "collateral", dir: "in", totalWord: "deposited" },
  { key: "removed", label: "Removed", event: "Remove liquidity", side: "collateral", dir: "out", hatch: "reverse" },
  { key: "fees", label: "Fees collected", event: "Collect", side: "collateral", dir: "out", hatch: "dots" },
];

const n = (v: number) => v.toLocaleString("en-US");

/** What an event moved, by the line of the chart it is on. */
export const movesOf = (e: UniEvent): { bucket: string; amounts: Amounts }[] =>
  [
    { bucket: e.kind === "increase" ? "added" : "removed", amounts: e.moved },
    { bucket: "fees", amounts: e.fees },
  ].flatMap((m) => (m.amounts && !isNothing(m.amounts) ? [{ ...m, amounts: m.amounts }] : []));

export interface UniFlows {
  timeline: FlowTimeline;
  /** The events as the page shares them beside the chart, oldest first. */
  focus: FocusEvent[];
}

export function uniFlows(r: UniPositionRead, p: PoolPosition, { events, reads }: UniHistory): UniFlows {
  const pricer = (sqrt: number) => new Pricer(sqrt, r.token0.decimals, r.token1.decimals, p.quoteIs0);
  const [B, Q] = [p.base.symbol, p.quote.symbol];
  const open = BigInt(r.liquidity) > BigInt(0);
  const dayOf = (ts: number) => Math.floor(ts / DAY_S);
  const firstDay = dayOf(events[0].time);
  const lastEvent = events[events.length - 1];
  const lastEventDay = dayOf(lastEvent.time);
  const today = open ? Math.max(dayOf(r.head.time), lastEventDay) : lastEventDay + 1;

  const valueOf = (a: Amounts, price: number | null) =>
    a.base > 0 && price == null ? null : a.base * (price ?? 0) + a.quote;
  // The axis: about five significant digits of the largest figure.
  let into = 0;
  let peak = open ? p.valueNow : 0;
  for (const e of events) {
    for (const m of movesOf(e)) if (m.bucket === "added") into += valueOf(m.amounts, e.price?.value ?? null) ?? 0;
    peak = Math.max(peak, into, e.after.worth ?? 0);
  }
  const scale = unitScaleFor(peak);
  const G = 10 ** scale;

  const noSplit = `The pool's price was not read within ${NEAR_DAYS} days before this day, so how much of the position was ${B} and how much ${Q} is not known.`;
  const balances = (holds: Amounts | null): FlowEvent["balances"] => [
    { asset: BASE, symbol: B, side: "collateral", amount: holds?.base ?? 0, ...(holds ? {} : { unread: noSplit }) },
    { asset: QUOTE, symbol: Q, side: "collateral", amount: holds?.quote ?? 0, ...(holds ? {} : { unread: noSplit }) },
  ];

  const leftOut = new Map<number, Map<string, number>>();
  const flowEvents: FlowEvent[] = events.map((e) => {
    const price = e.price?.value ?? null;
    const legs: FlowLeg[] = [];
    for (const m of movesOf(e)) {
      if (m.amounts.base > 0) {
        if (price != null) legs.push({ bucket: m.bucket, usd: m.amounts.base * price * G, symbol: B });
        else {
          const lines = leftOut.get(dayOf(e.time)) ?? new Map<string, number>();
          leftOut.set(dayOf(e.time), lines.set(m.bucket, (lines.get(m.bucket) ?? 0) + 1));
        }
      }
      if (m.amounts.quote > 0) legs.push({ bucket: m.bucket, usd: m.amounts.quote * G, symbol: Q });
    }
    const unsure: FlowUnsure[] = [
      ...(e.price?.at === "near"
        ? [
            {
              side: "collateral" as const,
              why: `The pool's price at this event was not read, so ${B} is valued at the one read on ${formatDate(e.price.time)}.`,
              held: true,
            },
          ]
        : []),
      ...(e.fees == null
        ? [
            {
              side: "collateral" as const,
              why: "This event's fees are not known: one reading of its block cannot split them from the principal.",
            },
          ]
        : []),
    ];
    return {
      id: e.id,
      ts: e.time,
      block: e.block,
      tick: "collateral",
      legs,
      tx: e.txHash,
      balances: balances(e.after.holds),
      prices: [
        ...(price != null ? [{ asset: BASE, usd: price * G }] : []),
        // One quote token is one of the unit.
        { asset: QUOTE, usd: G },
      ],
      ...(unsure.length > 0 ? { unsure } : {}),
    };
  });
  const used = new Set([
    ...flowEvents.flatMap((e) => e.legs.map((l) => l.bucket)),
    ...[...leftOut.values()].flatMap((l) => [...l.keys()]),
  ]);
  const buckets = BUCKETS.filter((b) => b.key === "added" || used.has(b.key));
  const eventDays = new Map(
    daysFromEvents(
      buckets.map((b) => b.key),
      flowEvents,
    ).map((d) => [d.day, d] as const),
  );

  // The last price read on each day, and the days of the life with a row: an
  // event's, a price's, and the first with no price near enough before it.
  const priceOn = new Map<number, UniPriceRead>();
  for (const x of reads) if (x.block !== r.head.block) priceOn.set(x.day, x);
  const days: FlowDayRow[] = [];
  let at: { liquidity: bigint; time: number } = { liquidity: BigInt(0), time: 0 };
  let pricedDay = -Infinity;
  let stated = false;
  const after = new Map<number, UniEvent>();
  for (const e of events) after.set(dayOf(e.time), e);
  for (let day = firstDay; day <= (open ? today - 1 : lastEventDay) || eventDays.has(day); day++) {
    const row = eventDays.get(day);
    const e = after.get(day);
    if (e) at = { liquidity: BigInt(e.after.liquidity), time: e.time };
    const read = priceOn.get(day);
    // The day's last word on the amounts: its price where it is later than its last event.
    const [a0, a1] =
      read && read.at > at.time ? amountsFor(at.liquidity, read.sqrt, r.tickLower, r.tickUpper) : [null, null];
    const holds = a0 != null && at.liquidity > BigInt(0) ? pricer(1).amounts(a0, a1!) : null;
    if (read) pricedDay = day;
    if (row) {
      const lines = leftOut.get(day);
      days.push({
        ...row,
        ...(holds ? { balances: balances(holds) } : {}),
        ...(lines ? { leftOut: [...lines].map(([bucket, events]) => ({ bucket, symbol: B, events })) } : {}),
      });
      stated = holds != null || e!.after.holds != null;
      // A price taken from a day before or after stands for this one.
      if (e!.price) pricedDay = Math.max(pricedDay, Math.min(day, dayOf(e!.price.time)));
      continue;
    }
    const gone = stated && at.liquidity > BigInt(0) && day - pricedDay > NEAR_DAYS;
    if (!holds && !gone) continue;
    const before = days[days.length - 1];
    // No event: the row says what the day's price makes of the liquidity.
    days.push({
      day,
      events: before.events,
      txs: before.txs,
      tick: "collateral",
      cum: { ...before.cum },
      balances: balances(holds),
      prices: [],
      legs: [],
      acts: [],
    });
    stated = holds != null;
  }

  const prices: DayObs[] = [...priceOn]
    .filter(([day]) => day >= firstDay && day < today)
    .map(([day, x]) => [day, pricer(x.sqrt).priceAt(null, x.sqrt) * G, x.block]);
  if (open) prices.push([today, p.price * G, r.head.block]);
  const span = Array.from({ length: today - firstDay + 1 }, (_, i) => firstDay + i);
  const per = `${Q} per ${B}`;
  // A side with no bound has no edge to draw.
  const band: PriceBand | null =
    p.range.full || p.range.open
      ? null
      : {
          points: span.map((day): BandPoint => [day, p.range.high, p.range.low, r.opened?.block ?? events[0].block]),
          label: "Range",
          note: { says: "The range of prices in which the position's tokens are traded with and earn fees." },
          inside: "In range, earning fees",
          below: `Under the range, all ${B}`,
          above: `Over the range, all ${Q}`,
          formula: "1.0001^tick at the two ends, scaled by the tokens' decimals",
          summary: `Range — the prices between which the position's liquidity is used, in ${per}, from the ticks ${r.tickLower} and ${r.tickUpper} it was opened with`,
          here: { live: "They do not change.", read: "They do not change." },
          end: open ? "today" : "close",
        };

  const addresses = { [B]: p.base.address, [Q]: p.quote.address };
  const timeline: FlowTimeline = {
    unit: { symbol: Q, scale },
    buckets,
    days,
    live: {
      collateralUsd: open ? p.valueNow * G : 0,
      debtUsd: 0,
      assets: open
        ? [
            { side: "collateral" as const, symbol: B, amount: p.holds.base, usd: p.holds.base * p.price * G },
            { side: "collateral" as const, symbol: Q, amount: p.holds.quote, usd: p.holds.quote * G },
          ].filter((a) => a.amount > 0)
        : [],
    },
    todayPrices: { [BASE]: p.price * G, [QUOTE]: G },
    dailyPrices: { [BASE]: prices, [QUOTE]: span.map((day): DayObs => [day, G]) },
    priceMarks: {
      [BASE]: {
        ...(band ? { band } : {}),
        help: `the pool's price in ${per}, at each event that gives it and once a day for the last 30 days, today at the page's block.${
          band
            ? " The shaded band is the position's range: with the price outside it, the position holds one token and earns no fees."
            : ""
        }`,
      },
    },
    priceSource: "the pool's price, at the position's events and once a day for the last 30 days",
    seriesCarry: true,
    carriedWhy: { [BASE]: "The pool's price was not read for this day, so it keeps the last one read." },
    today,
    totalEvents: events.length,
    totalsSaid: true,
    labels: { collateral: "Worth", debt: "Debt" },
    addresses,
    words: {
      nouns: { first: "tokens" },
      held: "Still in the position",
      valueLine: `what the position is worth in ${Q}`,
      live: `At block ${n(r.head.block)}`,
      restBySide: { collateral: "Price change and fees" },
      restNote: {
        collateral: `the change in what the tokens are worth as the pool's price moved, and the fees collected, in ${Q}`,
      },
      basis: {
        collateral: `Every figure is in ${Q}, with ${B} at the pool's price at each event. Fees not collected yet are not in it.`,
      },
      heldBasis: {
        collateral: `the two tokens the position's liquidity was at the last price read by then; at block ${n(r.head.block)}, the position's worth.`,
      },
      linePrices: `in ${Q}, with ${B} at the pool's price that day`,
      throughput: `each at the pool's price at its event`,
    },
  };
  const focus: FocusEvent[] = events.map((e) => ({
    id: e.id,
    ts: e.time,
    tx: e.txHash,
    legs: movesOf(e).flatMap((m) => [
      ...(m.amounts.base > 0
        ? [
            {
              bucket: m.bucket,
              usd: e.price ? m.amounts.base * e.price.value * G : null,
              symbol: B,
              amount: m.amounts.base,
            },
          ]
        : []),
      ...(m.amounts.quote > 0
        ? [{ bucket: m.bucket, usd: m.amounts.quote * G, symbol: Q, amount: m.amounts.quote }]
        : []),
    ]),
  }));
  return { timeline, focus };
}
