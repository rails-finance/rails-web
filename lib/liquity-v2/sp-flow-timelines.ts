// Lifetime flows for a Liquity V2 (or fork) stability-pool deposit: the page's rows
// replayed into the day rows the Lifetime flows panel reads
// (lib/shared/flows-timeline.ts), each bar in its own token
// (`FlowTimeline.sideUnits`). Nothing is priced (decision 0022, token mode;
// the bars per its 2026-11-17 amendment).
//
// The deposit's bar is the pool's stablecoin (BOLD on Liquity V2): deposited
// and its yield the touches paid in,
// less withdrawn, burned by liquidations and the yield claimed, holds the
// deposit recorded at the last touch. The second bar is the branch collateral:
// paid in at touches, less claimed, holds the stash. Today each bar adds what
// the pool has done since the last touch to the line it belongs to
// (`live.pending`): the burn, the yield and the collateral pending.
//
// With the liquidations read (`Opts.liquidations`), each liquidation is booked at
// its own time in place of the next touch's (./sp-stretches.ts).
//
// Polaris's deposit (lib/polaris/sp-loan-flow-timelines.ts) is the shape; the
// panel draws a paid-in bar's markers the same way here.

import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowBucket, FlowDayRow, FlowEvent, FlowTimeline } from "@/lib/shared/flows-timeline";
import type { DayObs } from "@/lib/shared/price-series";
import { daysFromEvents, unitScaleFor, unreadToday } from "@/lib/shared/flows-timeline";
import type {
  LiquityV2DepositDay,
  LiquityV2DepositEventRow,
  LiquityV2DepositLiquidationsResponse,
} from "@/lib/sources/api/liquity-v2-sp";
import { big, depositLegs, max0, units, type DepositNow } from "./sp-math";
import { placeStretches, STRETCH_WHY, stretchTotals, type PlacedStretch } from "./sp-stretches";
import { LIQUITY_V2_SP, spPoolOf, type SpDeployment } from "./sp-deployment";

const DAY_S = 86_400;
const DUST = 1e-12;
const ZERO = BigInt(0);
const A = "a";
const B = "b";

type Grains = { collateral: number; debt: number };

/** Each side's "price", its grain, every day: a unit factor, so it names
 *  no block. */
function sidePrices(firstDay: number, endDay: number, G: Grains) {
  const a: DayObs[] = [];
  const b: DayObs[] = [];
  for (let d = firstDay; d <= endDay; d++) {
    a.push([d, G.collateral]);
    b.push([d, G.debt]);
  }
  return { [A]: a, [B]: b };
}

/** The page's flows: the panel's timeline and the rows as the event cards'
 *  sums read them (lib/shared/flow-focus.ts). */
export interface SpDepositFlows {
  timeline: FlowTimeline;
  focus: FocusEvent[];
}

function focusEvents(events: FlowEvent[], buckets: FlowBucket[], G: Grains): FocusEvent[] {
  const out = new Set(buckets.filter((b) => b.dir === "out").map((b) => b.key));
  const sideOf = new Map(buckets.map((b) => [b.key, b.side]));
  return events.map((e) => {
    const move = { collateral: 0, debt: 0 };
    for (const l of e.legs) move[sideOf.get(l.bucket)!] += (out.has(l.bucket) ? -1 : 1) * (l.usd ?? 0);
    const side = (k: "collateral" | "debt") => {
      const bal = e.balances.find((b) => b.side === k)!;
      const after = bal.amount * G[k];
      return {
        before: Math.max(0, after - move[k]),
        after,
        amount: move[k] / G[k],
        symbol: bal.symbol,
        held: bal.amount,
      };
    };
    return {
      id: e.id,
      ts: e.ts,
      ...(e.tx ? { tx: e.tx } : {}),
      legs: e.legs.map((l) => ({ ...l, amount: (l.usd ?? 0) / G[sideOf.get(l.bucket)!] })),
      sides: { collateral: side("collateral"), debt: side("debt") },
    };
  });
}

const D = {
  deposited: "v2-sp-deposited",
  yieldIn: "v2-sp-yield-in",
  withdrawn: "v2-sp-withdrawn",
  burned: "v2-sp-burned",
  yieldClaimed: "v2-sp-yield-claimed",
  collIn: "v2-sp-coll-in",
  collClaimed: "v2-sp-coll-claimed",
} as const;

/** `o.placed`: a liquidation stands on its own day, so the collateral it paid is
 *  a movement of that day; `o.coll` false, none was ever paid. */
function depositBuckets(coll: string, S: string, o: { placed?: boolean; coll?: boolean } = {}): FlowBucket[] {
  const second: FlowBucket[] = [
    {
      ...{ key: D.collIn, label: `${coll} paid in`, event: "", flow: "interest", side: "debt", dir: "in" },
      ...(o.placed ? { flow: "movement" } : {}),
    },
    { key: D.collClaimed, label: `${coll} claimed`, event: "", flow: "movement", side: "debt", dir: "out" },
  ];
  return [
    { key: D.deposited, label: "Deposited", event: "Deposit", side: "collateral", dir: "in" },
    {
      key: D.yieldIn,
      label: `${S} yield paid in`,
      event: "",
      flow: "interest",
      side: "collateral",
      dir: "in",
      hatch: "dashes",
    },
    { key: D.withdrawn, label: "Withdrawn", event: "Withdrawal", side: "collateral", dir: "out" },
    {
      key: D.burned,
      label: "Burned by liquidations",
      event: "",
      flow: "movement",
      side: "collateral",
      dir: "out",
      tone: "liquidation",
      hatch: "forward",
    },
    {
      key: D.yieldClaimed,
      label: `${S} yield claimed`,
      event: "Claim",
      side: "collateral",
      dir: "out",
      hatch: "vertical",
    },
    ...(o.coll === false ? [] : second),
  ];
}

type Opts = {
  open: boolean;
  now: DepositNow | null;
  /** The chain has an event the index has not read, so today is not known. */
  behind?: boolean;
  nowSec: number;
  /** The liquidations read, null where it gave none. Unset, a burn stands on
   *  the touch that recorded it. */
  liquidations?: LiquityV2DepositLiquidationsResponse<string> | null;
  withdrawnAt?: number;
};

/** The days of a stretch that is not known, as one row on the day after the
 *  touch it starts at: the same totals, and balances with their reason. None
 *  where the next touch is within a day. */
function unknownRow(at: FlowDayRow, nextDay: number, why: string, c: string, S: string): FlowDayRow | null {
  if (nextDay <= at.day + 1) return null;
  return {
    day: at.day + 1,
    events: at.events,
    ...(at.txs != null ? { txs: at.txs } : {}),
    tick: at.tick,
    cum: at.cum,
    balances: [
      { asset: A, symbol: S, side: "collateral", amount: 0, unread: why },
      { asset: B, symbol: c, side: "debt", amount: 0, unread: why },
    ],
    prices: [],
    legs: [],
  };
}

/** A deposit's rows, oldest first, as the panel's timeline and focus events.
 *  Null without a row. */
export function spDepositFlows(
  branch: string,
  rowsAsc: LiquityV2DepositEventRow<string>[],
  o: Opts,
  dep: SpDeployment = LIQUITY_V2_SP,
): SpDepositFlows | null {
  if (rowsAsc.length === 0) return null;
  const c = branch;
  const S = dep.stable.symbol;
  let peakA = 0;
  let peakB = 0;
  let inA = 0;
  let inB = 0;
  const legsOf = rowsAsc.map(depositLegs);
  for (const g of legsOf) {
    inA += units(g.deposited) + units(g.yieldIn);
    inB += units(g.collIn);
    peakA = Math.max(peakA, inA);
    peakB = Math.max(peakB, inB);
  }
  if (o.now) {
    peakA = Math.max(peakA, inA + units(o.now.pendingYield));
    peakB = Math.max(peakB, inB + units(o.now.collSinceTouch));
  }
  const scale = { collateral: unitScaleFor(peakA), debt: unitScaleFor(peakB) };
  const G: Grains = { collateral: 10 ** scale.collateral, debt: 10 ** scale.debt };

  const touch = (r: LiquityV2DepositEventRow<string>, g: ReturnType<typeof depositLegs>): FlowEvent => {
    const legs: FlowEvent["legs"] = [];
    const a = (bucket: string, v: bigint) => v > ZERO && legs.push({ bucket, usd: units(v) * G.collateral, symbol: S });
    const b = (bucket: string, v: bigint) => v > ZERO && legs.push({ bucket, usd: units(v) * G.debt, symbol: c });
    a(D.deposited, g.deposited);
    a(D.withdrawn, g.withdrawn);
    a(D.burned, g.burned);
    a(D.yieldIn, g.yieldIn);
    a(D.yieldClaimed, g.yieldClaimed);
    b(D.collIn, g.collIn);
    b(D.collClaimed, g.collClaimed);
    const movedA = legs.some((l) => l.symbol === S);
    const movedB = legs.some((l) => l.symbol === c);
    return {
      id: r.event_key,
      ts: Number(r.block_timestamp),
      block: Number(r.block_number),
      tick: movedA && movedB ? "both" : movedB ? "debt" : "collateral",
      legs,
      tx: r.tx_hash,
      balances: [
        { asset: A, symbol: S, side: "collateral", amount: units(g.deposit) },
        { asset: B, symbol: c, side: "debt", amount: units(g.stash) },
      ],
      prices: [
        { asset: A, usd: G.collateral },
        { asset: B, usd: G.debt },
      ],
    };
  };
  const events = rowsAsc.map((r, i) => touch(r, legsOf[i]));
  const stretches = o.liquidations === undefined ? null : placeStretches(rowsAsc, o.liquidations, o);
  // With no collateral ever paid the position is one token, drawn alone.
  const coll =
    !stretches ||
    legsOf.some((g) => g.collIn > ZERO) ||
    (o.now?.pendingColl ?? ZERO) > ZERO ||
    stretches.some((s) => s.open && s.unknown != null);
  const buckets = depositBuckets(c, S, { placed: stretches != null, coll });
  let days: FlowDayRow[] = daysFromEvents(
    buckets.map((x) => x.key),
    stretches ? withLiquidations(stretches) : events,
  );
  const firstDay = Math.floor(events[0].ts / DAY_S);
  const lastDay = days[days.length - 1].day;
  const last = legsOf[legsOf.length - 1];
  if (stretches) {
    const today = Math.floor(o.nowSec / DAY_S);
    const added = stretches.flatMap((s) => {
      if (!s.unknown) return [];
      const at = days.findLast((d) => d.day <= Math.floor(events[s.from].ts / DAY_S));
      const next = s.open ? today : Math.floor(events[s.from + 1].ts / DAY_S);
      const row = at && unknownRow(at, next, s.unknown, c, S);
      return row ? [row] : [];
    });
    days = [...days, ...added].sort((x, y) => x.day - y.day);
  }
  const timeline = depositTimeline(
    branch,
    buckets,
    days,
    { firstDay, lastDay: Math.max(lastDay, days[days.length - 1].day), last, scale, G },
    o,
    dep,
    stretches,
  );
  return {
    timeline: stretches ? { ...timeline, totalEvents: rowsAsc.length } : timeline,
    focus: focusEvents(events, buckets, G),
  };

  /** The touches with each stretch's liquidations before the touch that closes
   *  it, which keeps what they leave of its burn and its collateral. */
  function withLiquidations(placed: PlacedStretch[]): FlowEvent[] {
    const from = new Map(placed.map((s) => [s.from, s]));
    return rowsAsc.flatMap((r, i) => {
      const g = legsOf[i];
      const before = stretchTotals(from.get(i - 1));
      const closing = touch(r, {
        ...g,
        burned: max0(g.burned - before.burned),
        collIn: max0(g.collIn - before.paid),
      });
      return [closing, ...(from.get(i)?.liquidations ?? []).map(liquidation)];
    });
  }

  function liquidation({ row, burned, paid, deposit, owed }: PlacedStretch["liquidations"][number]): FlowEvent {
    return {
      id: `sp-liquidation:${row.tx_hash}:${row.log_index}`,
      ts: Number(row.block_timestamp),
      block: Number(row.block_number),
      tick: "liquidation",
      legs: [
        ...(burned > ZERO ? [{ bucket: D.burned, usd: units(burned) * G.collateral, symbol: S }] : []),
        ...(paid > ZERO ? [{ bucket: D.collIn, usd: units(paid) * G.debt, symbol: c }] : []),
      ],
      tx: row.tx_hash,
      countsTx: false,
      balances: [
        { asset: A, symbol: S, side: "collateral", amount: units(deposit) },
        { asset: B, symbol: c, side: "debt", amount: units(owed) },
      ],
      prices: [
        { asset: A, usd: G.collateral },
        { asset: B, usd: G.debt },
      ],
    };
  }
}

/** The deposit's timeline around its day rows: the live figures (what the
 *  pool has done since the last touch, at today), the axes and the words. */
function depositTimeline(
  branch: string,
  buckets: FlowBucket[],
  days: FlowDayRow[],
  at: { firstDay: number; lastDay: number; last: { deposit: bigint; stash: bigint }; scale: Grains; G: Grains },
  o: Opts,
  dep: SpDeployment,
  /** The stretches between touches, where the liquidations are placed. */
  placed: PlacedStretch[] | null = null,
): FlowTimeline {
  const c = branch;
  const S = dep.stable.symbol;
  const { firstDay, lastDay, last, scale, G } = at;
  const today = Math.floor(o.nowSec / DAY_S);
  const endDay = o.open ? Math.max(today, lastDay + 1) : lastDay + 1;

  const n = o.now;
  // What the liquidations since the last touch did, already in the day rows.
  const openStretch = placed?.find((s) => s.open);
  const since = stretchTotals(openStretch);
  const heldA = o.open ? (n ? units(n.now) + units(n.pendingYield) : units(max0(last.deposit - since.burned))) : 0;
  // A closed deposit can still hold a stash, which only a claim sends.
  const heldB = units(last.stash) + (o.open ? (n ? units(n.collSinceTouch) : units(since.paid)) : 0);
  // With no read at head and the liquidations not read, today is not known.
  const unread =
    n || !o.open
      ? null
      : o.behind
        ? STRETCH_WHY.behind
        : placed
          ? openStretch?.unknown
          : o.liquidations !== undefined
            ? STRETCH_WHY.openUnread
            : null;
  // The lines that stop at the last event read: every one where the page lacks a newer event.
  const sinceUnread = unread
    ? { why: unread, keys: o.behind ? buckets.map((b) => b.key) : [D.burned, D.yieldIn, D.collIn] }
    : o.open && !n && o.liquidations !== undefined
      ? { why: STRETCH_WHY.yieldUnread, keys: [D.yieldIn] }
      : null;
  const pending: NonNullable<FlowTimeline["live"]["pending"]> = [];
  if (n) {
    const burned = max0(n.pendingLoss - since.burned);
    const paid = max0(n.collSinceTouch - since.paid);
    if (burned > ZERO) pending.push({ bucket: D.burned, symbol: S, usd: units(burned) * G.collateral });
    if (n.pendingYield > ZERO)
      pending.push({ bucket: D.yieldIn, symbol: S, usd: units(n.pendingYield) * G.collateral });
    if (paid > ZERO) pending.push({ bucket: D.collIn, symbol: c, usd: units(paid) * G.debt });
  }
  // The first side's total adds the yield paid in to what was deposited.
  const earned = days.some((x) => (x.cum[D.yieldIn] ?? 0) > 0) || (n?.pendingYield ?? ZERO) > ZERO;
  const assets: NonNullable<FlowTimeline["live"]["assets"]> = [];
  if (unread)
    assets.push(
      { ...unreadToday("collateral", S), unreadWhy: unread },
      { ...unreadToday("debt", c), unreadWhy: unread },
    );
  else {
    if (heldA > DUST) assets.push({ side: "collateral", symbol: S, amount: heldA, usd: heldA * G.collateral });
    if (heldB > DUST) assets.push({ side: "debt", symbol: c, amount: heldB, usd: heldB * G.debt });
  }

  const two = buckets.some((b) => b.side === "debt");
  return {
    unit: { symbol: S, scale: scale.collateral },
    ...(two
      ? {
          sideUnits: {
            collateral: { symbol: S, scale: scale.collateral },
            debt: { symbol: c, scale: scale.debt },
          },
          secondHeld: true as const,
        }
      : {}),
    buckets,
    days: two ? days : days.map((d) => ({ ...d, balances: d.balances.filter((b) => b.side !== "debt") })),
    live: {
      collateralUsd: unread ? 0 : heldA * G.collateral,
      debtUsd: unread ? 0 : heldB * G.debt,
      assets,
      ...(pending.length ? { pending, pendingFrom: { block: n?.block } } : {}),
    },
    ...(sinceUnread ? { sinceUnread } : {}),
    todayPrices: { [A]: G.collateral, [B]: G.debt },
    dailyPrices: sidePrices(firstDay, endDay, G),
    seriesCarry: true,
    today: o.open ? today : endDay,
    labels: { collateral: `${S} deposit`, debt: `${c} to claim` },
    addresses: { [S]: dep.stable.address, [c]: spPoolOf(dep, c).collateralAddr },
    words: {
      nouns: { position: "deposit", first: "balance", second: "collateral waiting to be claimed" },
      ...(earned ? { inflow: "Deposited and earned" } : {}),
      held: "Held",
      restBySide: { collateral: "Burned since the last event", debt: "Paid in since the last event" },
      restNote: {
        collateral: `the ${S} liquidations burned since the last event`,
        debt: `the ${c} liquidations paid in since the last event`,
      },
      restMoves: { collateral: true, debt: true },
      basis: {
        collateral: `Every figure is in ${S}.`,
        debt: `Every figure is in ${c}; the bar does not price ${c} in ${S}.`,
      },
      heldBasis: placed
        ? {
            collateral: "the deposit after the last event, less what each liquidation since then burned.",
            debt: `the ${c} left to claim after the last event, plus what each liquidation since then paid in.`,
          }
        : {
            collateral: "the deposit recorded at its last event; the pool records a deposit only at an event.",
            debt: `the ${c} stashed at the last event.`,
          },
      ...(two ? { linePrices: `with the deposit in ${S} and the ${c} in ${c}` } : {}),
      moment: { tokensOnly: two ? ["collateral", "debt"] : ["collateral"] },
    },
  };
}

/** A deposit too long to send whole, from its day rows
 *  (/stability-pool/flows/daily): the running sums after each day's last
 *  operation. No focus events: the page lists only the newest operations. */
export function spDepositFlowsFromDays(
  branch: string,
  rows: LiquityV2DepositDay[],
  o: Opts,
  dep: SpDeployment = LIQUITY_V2_SP,
): SpDepositFlows | null {
  if (rows.length === 0) return null;
  const c = branch;
  const S = dep.stable.symbol;
  const v = (raw: string) => units(big(raw));
  let peakA = 0;
  let peakB = 0;
  for (const r of rows) {
    peakA = Math.max(peakA, v(r.deposited) + v(r.yield_in));
    peakB = Math.max(peakB, v(r.coll_in));
  }
  const lastRow = rows[rows.length - 1];
  if (o.now) {
    peakA = Math.max(peakA, v(lastRow.deposited) + v(lastRow.yield_in) + units(o.now.pendingYield));
    peakB = Math.max(peakB, v(lastRow.coll_in) + units(o.now.collSinceTouch));
  }
  const scale = { collateral: unitScaleFor(peakA), debt: unitScaleFor(peakB) };
  const G: Grains = { collateral: 10 ** scale.collateral, debt: 10 ** scale.debt };
  let events = 0;
  let txs = 0;
  let prev: LiquityV2DepositDay | null = null;
  const days: FlowDayRow[] = rows.map((r) => {
    events += r.events;
    txs += r.txs;
    const moved = (keys: (keyof LiquityV2DepositDay)[]) =>
      keys.some((k) => big(String(r[k])) !== (prev ? big(String(prev[k])) : ZERO));
    const movedA = moved(["deposited", "withdrawn", "burned", "yield_in", "yield_claimed"]);
    const movedB = moved(["coll_in", "coll_claimed"]);
    prev = r;
    const ts = Number(r.last_timestamp);
    const cum = {
      [D.deposited]: v(r.deposited) * G.collateral,
      [D.yieldIn]: v(r.yield_in) * G.collateral,
      [D.withdrawn]: v(r.withdrawn) * G.collateral,
      [D.burned]: v(r.burned) * G.collateral,
      [D.yieldClaimed]: v(r.yield_claimed) * G.collateral,
      [D.collIn]: v(r.coll_in) * G.debt,
      [D.collClaimed]: v(r.coll_claimed) * G.debt,
    };
    const cumAsset = Object.entries(cum).map(([bucket, usd]) => ({
      bucket,
      symbol: bucket === D.collIn || bucket === D.collClaimed ? c : S,
      usd,
    }));
    return {
      day: r.day,
      cumAsset,
      events,
      txs,
      tick: movedA && movedB ? "both" : movedB ? "debt" : "collateral",
      cum,
      balances: [
        { asset: A, symbol: S, side: "collateral", amount: v(r.deposit) },
        { asset: B, symbol: c, side: "debt", amount: v(r.stash) },
      ],
      prices: [
        { asset: A, usd: G.collateral, ts },
        { asset: B, usd: G.debt, ts },
      ],
    };
  });
  // The day rows hold no liquidation's own time.
  const added =
    o.liquidations === undefined
      ? []
      : rows.flatMap((r, i) => {
          if (i === 0 || !(r.did_burn || r.did_pay_coll)) return [];
          const row = unknownRow(days[i - 1], r.day, STRETCH_WHY.long, c, S);
          return row ? [row] : [];
        });
  const today = Math.floor(o.nowSec / DAY_S);
  if (
    o.liquidations !== undefined &&
    o.open &&
    !(o.now && o.now.pendingLoss === ZERO && o.now.collSinceTouch === ZERO)
  ) {
    const row = unknownRow(
      days[days.length - 1],
      today,
      o.now || o.behind ? STRETCH_WHY.long : STRETCH_WHY.openUnread,
      c,
      S,
    );
    if (row) added.push(row);
  }
  const coll = o.liquidations === undefined || big(lastRow.coll_in) > ZERO || !o.now || o.now.pendingColl > ZERO;
  const timeline = depositTimeline(
    branch,
    depositBuckets(c, S, { placed: o.liquidations !== undefined, coll }),
    [...days, ...added].sort((x, y) => x.day - y.day),
    {
      firstDay: rows[0].day,
      lastDay: lastRow.day,
      last: { deposit: big(lastRow.deposit), stash: big(lastRow.stash) },
      scale,
      G,
    },
    o,
    dep,
  );
  return { timeline, focus: [] };
}
