// A Frankencoin position's challenges from its timeline, one per (hub,
// challenge number): what each put up, how much of it was averted or settled
// by a sale, and which still run. One challenge can settle in several
// ChallengeSucceeded slices, one per bid. Import-free but for types, so the
// tests load it.

import type { BaseActivityEvent, FrankencoinContext } from "../shared/types/event-shape";

type Row = Pick<BaseActivityEvent, "timestamp" | "txHash"> & {
  context?: { protocol: string; data: unknown };
};

export interface FrankencoinChallenge {
  /** The hub's own number; null where a row carries none. */
  number: string | null;
  /** When it started, unix seconds; null where the start is not in the rows. */
  started: number | null;
  /** The collateral not yet averted or sold, whole units; null where the
   *  start is not in the rows. */
  left: number | null;
  /** A phase-2 sale settled at least part of it. */
  sold: boolean;
  averted: boolean;
  /** Its last row, unix seconds. */
  last: number;
}

/** A remainder under this share of the stake is a rounding of the decimals. */
const REST = 1e-9;

export function frankencoinChallenges(events: readonly Row[]): FrankencoinChallenge[] {
  const by = new Map<string, FrankencoinChallenge & { size: number | null; settled: number }>();
  for (const e of events) {
    if (e.context?.protocol !== "frankencoin") continue;
    const ctx = e.context.data as FrankencoinContext;
    const kind = ctx.eventType;
    if (kind !== "challenge_started" && kind !== "challenge_averted" && kind !== "challenge_succeeded") continue;
    const key = `${ctx.hub}|${ctx.challengeNumber ?? `tx:${e.txHash}`}`;
    const c = by.get(key) ?? {
      number: ctx.challengeNumber ?? null,
      started: null,
      left: null,
      sold: false,
      averted: false,
      last: e.timestamp,
      size: null,
      settled: 0,
    };
    const size = Number(ctx.challengeSize ?? 0);
    if (kind === "challenge_started") {
      c.started = e.timestamp;
      c.size = size;
    } else {
      c.settled += size;
      if (kind === "challenge_averted") c.averted = true;
      else c.sold = true;
    }
    c.last = Math.max(c.last, e.timestamp);
    by.set(key, c);
  }
  return [...by.values()]
    .map(({ size, settled, ...c }) => {
      const rest = size == null ? null : size - settled;
      return { ...c, left: rest == null ? null : rest > size! * REST ? rest : 0 };
    })
    .sort((a, b) => (a.started ?? a.last) - (b.started ?? b.last));
}

/** When a challenge's fixed-price phase ends and when the sale price after it
 *  reaches zero, unix seconds. Hub V1 ends the first phase at the position's
 *  expiry where that comes sooner (PositionV1.challengeData), so there it is
 *  null while the expiry is unread; V2 runs both in full. */
export function frankencoinPhases(
  hub: "v1" | "v2",
  start: number,
  period: number,
  expiration: number | null | undefined,
): { first: number; zero: number } | null {
  if (hub === "v2") return { first: start + period, zero: start + 2 * period };
  if (expiration == null) return null;
  const first = Math.max(start, Math.min(start + period, expiration));
  return { first, zero: first + period };
}

/** One of a challenge's phase-2 sales among the others. */
export interface FrankencoinSlice {
  /** Its place among the challenge's sales, from 1, and how many there are. */
  at: number;
  of: number;
  /** Nothing of the challenge is left: no later sale can follow. */
  done: boolean;
  /** Part of the challenger's stake was bought before the sales. */
  bought: boolean;
}

/** Each phase-2 sale's place, by event id. A challenge whose start is not in
 *  the rows is left out: its earlier sales may be missing too. */
export function frankencoinSlices(events: readonly (Row & { id: string })[]): Record<string, FrankencoinSlice> {
  const by = new Map<string, { size: number | null; settled: number; bought: boolean; sales: string[] }>();
  for (const e of [...events].sort((a, b) => a.timestamp - b.timestamp)) {
    if (e.context?.protocol !== "frankencoin") continue;
    const ctx = e.context.data as FrankencoinContext;
    if (ctx.challengeNumber == null) continue;
    const key = `${ctx.hub}|${ctx.challengeNumber}`;
    const g = by.get(key) ?? { size: null, settled: 0, bought: false, sales: [] };
    const size = Number(ctx.challengeSize ?? 0);
    if (ctx.eventType === "challenge_started") g.size = size;
    else if (ctx.eventType === "challenge_averted") {
      g.settled += size;
      g.bought = true;
    } else if (ctx.eventType === "challenge_succeeded") {
      g.settled += size;
      g.sales.push(e.id);
    } else continue;
    by.set(key, g);
  }
  const out: Record<string, FrankencoinSlice> = {};
  for (const { size, settled, bought, sales } of by.values()) {
    if (size == null) continue;
    const done = size - settled <= size * REST;
    sales.forEach((id, i) => (out[id] = { at: i + 1, of: sales.length, done, bought }));
  }
  return out;
}

/** The challenges still running, oldest first. */
export const frankencoinRunning = (list: readonly FrankencoinChallenge[]): FrankencoinChallenge[] =>
  list.filter((c) => c.left != null && c.left > 0);

export interface FrankencoinChallengeTally {
  count: number;
  /** Ended with none of the position's collateral sold. */
  averted: number;
  /** Sold some of the position's collateral. */
  sold: number;
  /** Running, with nothing sold so far. */
  running: number;
  /** When the last one started, or its last row where the start is unread. */
  last: number | null;
}

export function frankencoinChallengeTally(list: readonly FrankencoinChallenge[]): FrankencoinChallengeTally {
  const sold = list.filter((c) => c.sold).length;
  const running = frankencoinRunning(list).filter((c) => !c.sold).length;
  const end = list.at(-1);
  return {
    count: list.length,
    sold,
    running,
    averted: list.filter((c) => !c.sold && c.averted && c.left === 0).length,
    last: end ? (end.started ?? end.last) : null,
  };
}

/** The event types a challenge writes. An auction settlement is a sale's
 *  ledger row; a forced sale writes one too, so it counts only beside a
 *  challenge's sale. */
const CHALLENGE_KINDS = ["challenge_started", "challenge_averted", "challenge_succeeded"];

/** The timeline's Type axis narrowed to the challenges: whether it is now, and
 *  the keys to toggle to make it so. Null where no challenge is listed or
 *  nothing else is. */
export function frankencoinChallengeFilter(
  offered: readonly { key: string }[],
  visible: ReadonlySet<string>,
): { on: boolean; toggle: string[] } | null {
  const keys = offered.map((o) => o.key);
  const kinds = new Set(CHALLENGE_KINDS);
  if (keys.includes("challenge_succeeded")) kinds.add("auction_settlement");
  const wanted = keys.filter((k) => kinds.has(k));
  if (!keys.some((k) => CHALLENGE_KINDS.includes(k)) || wanted.length === keys.length) return null;
  const toggle = keys.filter((k) => visible.has(k) !== kinds.has(k));
  return { on: toggle.length === 0, toggle };
}
