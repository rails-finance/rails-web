// A Pendle position's PT, YT and LP over time, as the Chart tab reads them
// (lib/shared/flows-timeline.ts). Nothing is priced: each token is drawn in its
// own units, two at most, each on its own axis (`sideUnits`).
//
// The events are the ones Pendle's routers logged, and a token also moves
// outside them: a transfer, a mint or a redemption sent to its contract. So a
// token is drawn only where its router events alone give the balance read at
// the page's block and never go below nothing on the way. Any other is left
// out, with the reason in words.

import type { FocusEvent } from "@/lib/shared/flow-focus";
import {
  daysFromEvents,
  unitScaleFor,
  type FlowBucket,
  type FlowEvent,
  type FlowSide,
  type FlowTimeline,
} from "@/lib/shared/flows-timeline";
import type { DayObs } from "@/lib/shared/price-series";
import { eventId } from "./event-label";
import { LEG_NAME } from "./format";
import { lpName } from "./words";
import type { PendleLeg, PendlePosition, PendleTimelineRow, PendleToken, PendleWalletPositions } from "./types";

const DAY_S = 86_400;
const ZERO = BigInt(0);
const LEGS: PendleLeg[] = ["pt", "yt", "lp"];
const SIDES: FlowSide[] = ["collateral", "debt"];
/** The axis's sides: two. */
const ROOM = SIDES.length;

/** What the chart left out, as a sentence. */
export interface PendleUndrawn {
  leg: PendleLeg;
  why: string;
}

/** One drawn token, by the side of the chart it is on. */
export interface PendleDrawn {
  leg: PendleLeg;
  side: FlowSide;
  /** "PT", "YT" or "LP": the chart has no room for the token's whole symbol. */
  symbol: string;
  decimals: number;
  scale: number;
}

export interface PendleFlowsModel {
  timeline: FlowTimeline | null;
  focus: FocusEvent[];
  drawn: PendleDrawn[];
  undrawn: PendleUndrawn[];
  /** Each drawn token's raw balance right after an event, by the event's id. */
  after: ReadonlyMap<string, Partial<Record<PendleLeg, string>>>;
  /** What the wallet had received of it by then, raw. */
  received: ReadonlyMap<string, Partial<Record<PendleLeg, string>>>;
}

/** A market token under the name its figures wear. */
export const legTokenOf = (t: PendlePosition["tokens"], leg: PendleLeg): PendleToken =>
  leg === "pt" ? t.pt : leg === "yt" ? t.yt : { ...t.market, symbol: lpName(t) };

/** Each side's name on the chart. */
const SIDE_NAME: Record<PendleLeg, string> = { pt: "Principal token", yt: "Yield token", lp: "Pool share" };

/** The same in a receipt's sentence. */
const NOUN: Record<PendleLeg, string> = { pt: "principal tokens", yt: "yield tokens", lp: "pool shares" };

const n = (v: number) => v.toLocaleString("en-US");
const units = (raw: bigint, decimals: number): number => Number(raw) / 10 ** decimals;

interface Replay {
  leg: PendleLeg;
  events: number;
  held: bigint;
  /** The balance after each row, in the rows' order. */
  after: bigint[];
  /** What was received up to and with each row. */
  received: bigint[];
  why: string | null;
}

/** One token's router events added up, and why they cannot be drawn. Null for
 *  a token the position never had. */
function replay(
  leg: PendleLeg,
  p: PendlePosition,
  rows: readonly PendleTimelineRow[],
  data: Pick<PendleWalletPositions, "coverage" | "truncated">,
): Replay | null {
  const name = LEG_NAME[leg];
  const balance = p.balances[leg];
  let held = ZERO;
  let events = 0;
  let below = false;
  let into = ZERO;
  const received: bigint[] = [];
  const after = rows.map((r) => {
    const legs = r.legs.filter((l) => l.leg === leg && l.amount !== "0");
    if (legs.length) events++;
    for (const l of legs) {
      held += BigInt(l.amount);
      if (!l.amount.startsWith("-")) into += BigInt(l.amount);
    }
    received.push(into);
    if (held < ZERO) below = true;
    return held;
  });
  if (events === 0 && (balance == null || balance === "0")) return null;
  const left = `${name} is not on the chart:`;
  const why =
    balance == null
      ? `${left} its balance was not read, so its router events cannot be held against it.`
      : data.truncated
        ? `${left} this wallet has more router events than one read returns, so its balance on past days is not known.`
        : legTokenOf(p.tokens, leg).decimals == null
          ? `${left} its decimals were not read.`
          : held !== BigInt(balance) && data.coverage
            ? `${left} its router events do not add up to the ${name} held now. Blocks ${n(data.coverage.fromBlock)} to ${n(data.coverage.toBlock)} are not in the router record yet, and some ${name} may have moved outside Pendle's routers.`
            : held !== BigInt(balance) || below || p.boundaries.some((b) => b.leg === leg)
              ? `${left} some of it moved outside Pendle's routers, so its balance on past days is not known.`
              : null;
  return { leg, events, held, after, received, why };
}

const IN = (leg: PendleLeg) => `pendle-${leg}-in`;
const OUT = (leg: PendleLeg) => `pendle-${leg}-out`;

/** `rows`: the wallet's router events in this market, oldest first. */
export function pendleFlows(
  p: PendlePosition,
  rows: readonly PendleTimelineRow[],
  data: Pick<PendleWalletPositions, "coverage" | "truncated" | "timestamp">,
): PendleFlowsModel {
  const all = LEGS.flatMap((leg) => replay(leg, p, rows, data) ?? []);
  const able = all
    .filter((r) => r.why == null && r.events > 0)
    // What is held first, then the token with the most events.
    .sort((a, b) => Number(b.held > ZERO) - Number(a.held > ZERO) || b.events - a.events);
  // Drawn in the page's order.
  const kept = able.slice(0, ROOM).sort((a, b) => LEGS.indexOf(a.leg) - LEGS.indexOf(b.leg));
  const undrawn: PendleUndrawn[] = [
    ...all.flatMap((r) => (r.why ? [{ leg: r.leg, why: r.why }] : [])),
    ...able.slice(ROOM).map((r) => ({
      leg: r.leg,
      why: `${LEG_NAME[r.leg]} is not on the chart, which has room for two tokens.`,
    })),
  ];
  const drawn: PendleDrawn[] = kept.map((r, i) => {
    const tok = legTokenOf(p.tokens, r.leg);
    let into = ZERO;
    for (const row of rows)
      for (const l of row.legs) if (l.leg === r.leg && !l.amount.startsWith("-")) into += BigInt(l.amount);
    return {
      leg: r.leg,
      side: SIDES[i],
      symbol: LEG_NAME[r.leg],
      decimals: tok.decimals!,
      scale: unitScaleFor(units(into, tok.decimals!)),
    };
  });
  if (drawn.length === 0) return { timeline: null, focus: [], drawn, undrawn, after: new Map(), received: new Map() };

  const G = (d: PendleDrawn) => 10 ** d.scale;
  const after = new Map<string, Partial<Record<PendleLeg, string>>>();
  const received = new Map<string, Partial<Record<PendleLeg, string>>>();
  const events: FlowEvent[] = rows.map((r, i) => {
    const id = eventId(r);
    after.set(id, Object.fromEntries(kept.map((k) => [k.leg, k.after[i].toString()])));
    received.set(id, Object.fromEntries(kept.map((k) => [k.leg, k.received[i].toString()])));
    const legs = drawn.flatMap((d) =>
      r.legs
        .filter((l) => l.leg === d.leg && l.amount !== "0")
        .map((l) => {
          const out = l.amount.startsWith("-");
          const v = units(BigInt(out ? l.amount.slice(1) : l.amount), d.decimals);
          return { bucket: (out ? OUT : IN)(d.leg), usd: v * G(d), symbol: d.symbol, side: d.side };
        }),
    );
    const moved = new Set(legs.map((l) => l.side));
    return {
      id,
      ts: r.timestamp,
      block: r.block,
      tick: moved.size === 2 ? "both" : moved.has("debt") ? "debt" : "collateral",
      legs: legs.map(({ side: _, ...l }) => l),
      tx: r.txHash,
      balances: drawn.map((d) => ({
        asset: d.leg,
        symbol: d.symbol,
        side: d.side,
        amount: units(kept.find((k) => k.leg === d.leg)!.after[i], d.decimals),
      })),
      prices: drawn.map((d) => ({ asset: d.leg, usd: G(d) })),
    };
  });
  const buckets: FlowBucket[] = drawn.flatMap((d) => [
    {
      key: IN(d.leg),
      label: `${LEG_NAME[d.leg]} received`,
      event: `${LEG_NAME[d.leg]} received`,
      side: d.side,
      dir: "in" as const,
    },
    {
      key: OUT(d.leg),
      label: `${LEG_NAME[d.leg]} paid`,
      event: `${LEG_NAME[d.leg]} paid`,
      side: d.side,
      dir: "out" as const,
    },
  ]);
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    events,
  );
  const firstDay = Math.floor(rows[0].timestamp / DAY_S);
  const lastDay = Math.floor(rows[rows.length - 1].timestamp / DAY_S);
  const live = drawn.map((d) => ({ d, amount: units(kept.find((k) => k.leg === d.leg)!.held, d.decimals) }));
  const open = live.some((l) => l.amount > 0);
  const today = open ? Math.max(Math.floor(data.timestamp / DAY_S), lastDay) : lastDay + 1;
  const span = Array.from({ length: today - firstDay + 1 }, (_, i) => firstDay + i);
  const usdOf = (side: FlowSide) => live.filter((l) => l.d.side === side).reduce((s, l) => s + l.amount * G(l.d), 0);
  const [one, two] = drawn;
  const unit = { symbol: one.symbol, scale: one.scale };
  const sideWords = (say: (d: PendleDrawn) => string) => Object.fromEntries(drawn.map((d) => [d.side, say(d)]));

  const timeline: FlowTimeline = {
    unit,
    ...(two
      ? { sideUnits: { collateral: unit, debt: { symbol: two.symbol, scale: two.scale } }, secondHeld: true as const }
      : {}),
    buckets,
    days,
    live: {
      collateralUsd: usdOf("collateral"),
      debtUsd: usdOf("debt"),
      assets: live.flatMap(({ d, amount }) =>
        amount > 0 ? [{ side: d.side, symbol: d.symbol, amount, usd: amount * G(d) }] : [],
      ),
    },
    // Each token's "price" is its grain, so it names no block.
    todayPrices: Object.fromEntries(drawn.map((d) => [d.leg, G(d)])),
    dailyPrices: Object.fromEntries(drawn.map((d) => [d.leg, span.map((day): DayObs => [day, G(d)])])),
    seriesCarry: true,
    totalsSaid: true,
    today,
    totalEvents: rows.length,
    // One token: the words of the chart's rows lower the label in a sentence.
    labels: two
      ? { collateral: SIDE_NAME[one.leg], debt: SIDE_NAME[two.leg] }
      : { collateral: "Holding", debt: "Debt" },
    addresses: Object.fromEntries(drawn.map((d) => [d.symbol, legTokenOf(p.tokens, d.leg).address])),
    words: {
      nouns: { position: "wallet", first: NOUN[one.leg], ...(two ? { second: NOUN[two.leg] } : {}) },
      held: "Held",
      basis: sideWords(
        (d) =>
          `Every figure is in ${d.symbol}, from Pendle's router events.${
            d.side === "collateral" ? undrawn.map((u) => ` ${u.why}`).join("") : ""
          }`,
      ),
      heldBasis: sideWords((d) => `the ${d.symbol} this wallet's router events add up to by then.`),
      valueLine: `the ${LEG_NAME[one.leg]} held`,
      linePrices: two ? `with the ${one.symbol} and the ${two.symbol} each on its own scale` : `in ${one.symbol}`,
      moment: { tokensOnly: drawn.map((d) => d.side) },
    },
  };
  const scaleOf = new Map(drawn.flatMap((d) => [IN(d.leg), OUT(d.leg)].map((k) => [k, G(d)] as const)));
  const focus: FocusEvent[] = events.map((e) => ({
    id: e.id,
    ts: e.ts,
    tx: e.tx,
    legs: e.legs.map((l) => ({ ...l, amount: (l.usd ?? 0) / scaleOf.get(l.bucket)! })),
  }));
  return { timeline, focus, drawn, undrawn, after, received };
}
