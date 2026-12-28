// How high up a Liquity V2 branch's interest rates its redemptions reached
// each UTC day, against one Trove's rate at the time: the Trove page's
// Redemptions tab (components/protocol/liquity/redemption-reach-chart.tsx).
// The highest rates are rails-server's /api/liquity-v2/redemption-rates
// (services/liquity-v2-redemption-rates.ts there; ui-jobs 1233).
//
// RULES.
// - A redemption takes the branch's last zombie Trove (debt under the minimum)
//   first, whatever its rate, then the lowest rate up. A zombie's rate says
//   nothing of how far up the redemption went, so it is left out of the day's
//   highest rate and counted beside it.
// - After a shutdown the redeemer names the Troves, so an urgent redemption
//   reaches no rate; its day has none.
// - The rate is the one on the redemption's own TroveOperation log: the
//   Trove's at that moment, its delegate's where it had one.
// - A day with no redemption has no highest rate, and nothing is carried
//   across it. A day not read, or with a Trove whose state was not read, has
//   none either, with its reason. So does a day the pace has redemptions on
//   and the rates do not: the two reads can stand a minute apart.
//
// Pure, and imports nothing: tested offline in scripts/test/redemption-reach.test.mjs.

const DAY_S = 86_400;

/** A YYYY-MM-DD as a UTC day number, or null. */
function dayOfIso(s: string): number | null {
  const ms = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(ms) ? ms / (DAY_S * 1000) : null;
}

/** A day with a redemption, as the route answers it. */
export interface ReachRow {
  day: string;
  bold: string;
  operations: number;
  troves: number;
  leftOut: { zombies: number; urgent: number; unread: number };
  /** The operation that set the highest rate; null with `noRate`. */
  highest: ReachTop | null;
  noRate: "unread" | "zombies" | "urgent" | null;
}

export interface ReachTop {
  /** Its annual interest rate, 1e18 = 100%. */
  rate: string;
  troveId: string;
  transactionHash: string;
  logIndex: number;
  /** The BOLD redeemed from that Trove. */
  bold: string;
}

/** BOLD's price at a completed UTC day's end: the day, dollars, the block. */
export type DayPrice = [number, number, ...unknown[]];

/** The highest-rate read's answer. */
export interface ReachAnswer {
  from: string;
  to: string;
  days: ReachRow[];
  /** The days not read yet; a day in neither list had no redemption. */
  unread: string[];
}

export type NoRate = "no-redemption" | "zombies" | "urgent" | "unread" | "unconfirmed";

export interface ReachDay {
  /** The highest rate reached, in percent, or null with its reason. */
  rate: number | null;
  why: NoRate | null;
  /** Zombie Troves' redemptions left out of it. */
  zombies: number;
  /** What set the rate. */
  top?: ReachTop;
}

/** How long the rates' read has to answer, in the browser and in the proxy. */
export const RATES_WAIT_MS = 15_000;

export interface RedemptionReach {
  days: ReadonlyMap<number, ReachDay>;
  from: number;
  to: number;
  /** The Trove's rate from each moment it changed, ascending; null from its close. */
  own: readonly (readonly [number, number | null])[];
  /** The Trove's own redemptions by day, with the day's first by its event id. */
  taken: ReadonlyMap<number, { amount: number; count: number; first: string }>;
  /** BOLD's price at each completed day's end, ascending; null where it was not read. */
  price: readonly (readonly [number, number])[] | null;
  /** Where the rates' read failed: asks for them again, and whether that is under way. */
  retry?: { ask: () => void; asking: boolean };
}

export interface OwnEvent {
  id: string;
  timestamp: number;
  operation: string;
  rateAfter: number | null | undefined;
  /** BOLD the event took off the debt, where it is a redemption. */
  redeemed: number;
}

const END = new Set(["closeTrove", "liquidate"]);

/** `range` and `redeemed` are the pace's days; `answer` null where the rates
 *  were not read, and every day then says so. */
export function redemptionReach(
  range: { from: number; to: number },
  redeemed: readonly { day: number; count: number }[],
  answer: ReachAnswer | null,
  events: readonly OwnEvent[],
  price: readonly DayPrice[] | null,
): RedemptionReach {
  const { from, to } = range;
  const days = new Map<number, ReachDay>();
  const none = (why: NoRate): ReachDay => ({ rate: null, why, zombies: 0 });
  if (answer) for (const d of redeemed) if (d.count > 0) days.set(d.day, none("unread"));
  for (const r of answer?.days ?? []) {
    const day = dayOfIso(r.day);
    if (day == null) continue;
    const zombies = r.leftOut.zombies;
    days.set(
      day,
      r.highest
        ? { rate: Number(r.highest.rate) / 1e16, why: null, zombies, top: r.highest }
        : { rate: null, why: r.noRate ?? "unread", zombies },
    );
  }
  for (const iso of answer?.unread ?? []) {
    const day = dayOfIso(iso);
    if (day != null) days.set(day, none("unconfirmed"));
  }
  if (!answer) for (let d = from; d <= to; d++) days.set(d, none("unread"));
  const own: [number, number | null][] = [];
  const taken = new Map<number, { amount: number; count: number; first: string }>();
  for (const e of [...events].sort((a, b) => a.timestamp - b.timestamp)) {
    const rate = END.has(e.operation) ? null : e.rateAfter;
    if (rate !== undefined && (own.length === 0 || own[own.length - 1][1] !== rate)) own.push([e.timestamp, rate]);
    if (e.operation === "redeemCollateral" && e.redeemed > 0) {
      const day = Math.floor(e.timestamp / DAY_S);
      const at = taken.get(day);
      taken.set(day, { amount: (at?.amount ?? 0) + e.redeemed, count: (at?.count ?? 0) + 1, first: at?.first ?? e.id });
    }
  }
  return { days, from, to, own, taken, price: price && price.map(([d, v]) => [d, v] as const) };
}

/** The highest rate reached on a day. */
export function reachAt(r: RedemptionReach, day: number): ReachDay {
  if (day < r.from || day > r.to) return { rate: null, why: "unread", zombies: 0 };
  return r.days.get(day) ?? { rate: null, why: "no-redemption", zombies: 0 };
}

/** The Trove's rate in force at a moment, or null before it opened and once closed. */
export function ownRateAt(r: RedemptionReach, ts: number): number | null {
  let v: number | null = null;
  for (const [at, rate] of r.own) {
    if (at > ts) break;
    v = rate;
  }
  return v;
}

/** The Trove's rate at a day's end; `changed` where it moved that day. */
export function ownRateOn(r: RedemptionReach, day: number): { rate: number | null; changed: boolean } {
  const end = (day + 1) * DAY_S - 1;
  return {
    rate: ownRateAt(r, end),
    changed: r.own.some(([at], i) => i > 0 && at >= day * DAY_S && at <= end),
  };
}

export function priceOn(r: RedemptionReach, day: number): number | null {
  if (!r.price) return null;
  let lo = 0;
  let hi = r.price.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const d = r.price[mid][0];
    if (d === day) return r.price[mid][1];
    if (d < day) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

/** The highest rate over `n` days to `to`: null where no redemption reached one,
 *  and `partial` where a day among them has none for want of a read. */
export function reachOver(
  r: RedemptionReach,
  to: number,
  n: number,
): { rate: number | null; day: number | null; zombies: number; partial: boolean } {
  let rate: number | null = null;
  let day: number | null = null;
  let zombies = 0;
  let partial = false;
  for (let d = to - n + 1; d <= to; d++) {
    const at = reachAt(r, d);
    zombies += at.zombies;
    if (at.why === "unread" || at.why === "unconfirmed") partial = true;
    if (at.rate != null && (rate == null || at.rate >= rate)) {
      rate = at.rate;
      day = d;
    }
  }
  return { rate, day, zombies, partial };
}

export const ratePct = (v: number) => `${v.toFixed(2)}%`;

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export const REACH_WORDS = {
  help: (unit: string) =>
    `the branch's redemptions by day, every Trove on the branch. Bars are the ${unit} redeemed; the scale is compressed, a bar's height growing with the square root of the amount, so a small day stays visible beside the largest and the marks at the left are unevenly spaced. The orange line is the highest interest rate redeemed that day, with a gap where there was no redemption. The other line is this Trove's interest rate, and an orange foot marks a day it was redeemed. The strip above is ${unit}'s daily price against $1.`,
  reached: "Highest rate reached",
  reachedTip:
    "The highest interest rate among the Troves redeemed. It describes past redemptions: the next can stop lower or go higher. A redemption takes the lowest rates first, after one zombie Trove, if there is one: a Trove redeemed to under the 2,000 BOLD minimum. A zombie is taken whatever its rate, so it is left out here.",
  debtInFrontTip:
    "The BOLD debt a redemption on this branch takes before it reaches this Trove. A redemption is spread across the branches, so more BOLD than this must be redeemed in all before it gets here.",
  redeemedTip: "BOLD redeemed from every Trove on this branch, before the redemption fee.",
  whyNone: {
    "no-redemption": "no redemption",
    zombies: "only a zombie Trove was redeemed",
    urgent: "the redeemer chose the Troves",
    unread: "not read",
    unconfirmed: "the day's last events haven't been confirmed yet",
  } satisfies Record<NoRate, string>,
  leftOut: (n: number) => plural(n, "zombie redemption left out", "zombie redemptions left out"),
};
