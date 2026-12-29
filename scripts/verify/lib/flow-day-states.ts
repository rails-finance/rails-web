// The day states the shared flow-legs fixtures hold (rails-ops
// reference/lifetime-flows-scrubber.md, "One classifier, two repos"): after
// each active day, every balance, price and per-asset total so far, and the
// transactions so far. rails-server's tests build the same from their rows.
import assert from "node:assert/strict";
import type { FlowDayRow } from "@/lib/shared/flows-timeline";

export interface DayState {
  day: number;
  events: number;
  tick: string;
  cum: Record<string, number>;
  /** Every balance stated so far, `${side}:${asset}` → amount. */
  held: Record<string, number>;
  /** Each asset's last at-block price so far: [usd, unix seconds]. */
  prices: Record<string, [number, number]>;
  /** Transactions so far (the card's count). */
  txs: number;
  /** Running USD per `${bucket}|${symbol}` so far. */
  cells: Record<string, number>;
}

/** The fixture's day states from day rows: every balance, price and asset
 *  total so far. rails-server's test builds the same from its own rows. */
export function dayStates(rows: FlowDayRow[]): DayState[] {
  const held: Record<string, number> = {};
  const prices: Record<string, [number, number]> = {};
  const cells: Record<string, number> = {};
  return rows.map((d) => {
    for (const b of d.balances) held[`${b.side}:${b.asset}`] = b.amount;
    for (const p of d.prices) prices[p.asset] = [p.usd, p.ts];
    for (const c of d.cumAsset ?? []) cells[`${c.bucket}|${c.symbol}`] = c.usd;
    const cum = Object.fromEntries(Object.entries(d.cum).filter(([, v]) => v !== 0));
    return {
      day: d.day,
      events: d.events,
      tick: d.tick,
      cum,
      held: { ...held },
      prices: { ...prices },
      txs: d.txs ?? 0,
      cells: { ...cells },
    };
  });
}

const BITS = new DataView(new ArrayBuffer(8));
const bitsOf = (n: number): bigint => {
  BITS.setFloat64(0, n);
  return BITS.getBigInt64(0);
};

/** An amount the web reads from the chain's integer and the server divides as a
 *  float: the same double, or the one beside it. */
const sameAmount = (got: number, want: number) => {
  const d = bitsOf(got) - bitsOf(want);
  return d >= BigInt(-1) && d <= BigInt(1);
};
/** Dollars added up in another order. */
const sameSum = (got: number, want: number) => Math.abs(got - want) <= 1e-12 * Math.abs(want);

/** `got` with each number `same` accepts put at the fixture's. */
const settled = (
  got: Record<string, number>,
  want: Record<string, number> | undefined,
  same: (a: number, b: number) => boolean,
) => Object.fromEntries(Object.entries(got).map(([k, v]) => [k, want?.[k] != null && same(v, want[k]) ? want[k] : v]));

/** The web's legs against the fixture's: amounts to the neighbouring double,
 *  all else as it stands. */
export function assertLegs<L extends { amount: number }>(got: Record<string, L[]>, want: Record<string, L[]> = {}) {
  const at = Object.fromEntries(
    Object.entries(got).map(([id, legs]) => [
      id,
      legs.map((l, i) => {
        const w = want[id]?.[i];
        return w && sameAmount(l.amount, w.amount) ? { ...l, amount: w.amount } : l;
      }),
    ]),
  );
  assert.deepEqual(at, want);
}

/** The web's day states against the fixture's: balances to the neighbouring
 *  double, dollar sums to a relative 1e-12, all else as it stands. */
export function assertDays(got: DayState[] = [], want: DayState[] = []) {
  const at = got.map((d, i) => ({
    ...d,
    held: settled(d.held, want[i]?.held, sameAmount),
    cum: settled(d.cum, want[i]?.cum, sameSum),
    cells: settled(d.cells, want[i]?.cells, sameSum),
  }));
  assert.deepEqual(at, want);
}
