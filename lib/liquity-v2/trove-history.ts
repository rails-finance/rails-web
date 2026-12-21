// The facts of a Trove's history that its first view's summary tells, built
// from the events and lifetime figures the page already holds. Import-free,
// so the unit tests load it (scripts/test/trove-history.test.mjs).

/** The fields of a Trove's event the history reads. */
export interface TroveHistoryEvent {
  timestamp: number;
  context: { data: { operation: string; stateAfter?: { debt: number; coll: number } | null } };
}

/** The lifetime figures the history reads (`calculateEconomicsFromEvents`,
 *  lib/liquity/economics.ts). */
export interface TroveHistoryEcon {
  position: { totalBorrowed: number; totalRepaid: number };
  costs: { totalUpfrontFees: number };
  redemption: { totalDebtCleared: number } | null;
  liquidation: { totalDebtCleared: number } | null;
}

/** A fact and whether it has anything to say. */
type Told<T> = T & { present: boolean };

export interface TroveHistory<E> {
  /** The opening event and what it left in the Trove. */
  opened: { event: E; at: number; coll: number; debt: number };
  /** Left out where the peaks print as the opening's amounts, or as an
   *  open Trove's amounts today. */
  peak: Told<{ coll: number; debt: number }>;
  /** The index's count, and the debt the redemptions cleared. */
  redeemed: Told<{ count: number; debtCleared: number }>;
  /** The interest, delegate fees and upfront fees the Trove has been
   *  charged: what left its debt or is still in it, less what it borrowed. */
  interest: Told<{ amount: number }>;
  /** The owner's rate changes. */
  rateChanges: Told<{ count: number }>;
  /** The times it joined a delegate's batch, its opening inside one
   *  included. */
  delegateJoins: Told<{ count: number }>;
}

const OPENINGS = new Set(["openTrove", "openTroveAndJoinBatch"]);
const RATE_CHANGES = new Set(["adjustTroveInterestRate"]);
const DELEGATE_JOINS = new Set(["setInterestBatchManager", "openTroveAndJoinBatch"]);

/** The least amount the page's two-decimal amounts print as more than 0. */
const PRINTS = 0.005;

/** Two amounts that print the same at two decimals. */
const same = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100);

/** The Trove's history, or null where the page cannot tell it: it holds no
 *  lifetime figures (not the whole history) or no opening event. `events`
 *  are the Trove's Liquity events; `debtNow` is 0 for a closed Trove; `now`
 *  is an open Trove's amounts today, null for a closed one. `printsSame`
 *  says whether two amounts print alike (default: at two decimals). */
export function troveHistory<E extends TroveHistoryEvent>(input: {
  events: readonly E[];
  econ: TroveHistoryEcon | null;
  peak: { coll: number; debt: number };
  redemptionCount: number;
  debtNow: number;
  now?: { coll: number; debt: number } | null;
  printsSame?: (a: number, b: number) => boolean;
}): TroveHistory<E> | null {
  const { events, econ, peak, redemptionCount, debtNow, now = null, printsSame = same } = input;
  if (!econ) return null;
  let event: E | null = null;
  for (const e of events)
    if (
      OPENINGS.has(e.context.data.operation) &&
      e.context.data.stateAfter &&
      (!event || e.timestamp < event.timestamp)
    )
      event = e;
  if (!event) return null;
  const after = event.context.data.stateAfter!;
  const count = (ops: Set<string>) => events.filter((e) => ops.has(e.context.data.operation)).length;
  const upfront = econ.costs.totalUpfrontFees;
  const left =
    econ.position.totalRepaid +
    (econ.redemption?.totalDebtCleared ?? 0) +
    (econ.liquidation?.totalDebtCleared ?? 0) +
    debtNow;
  // As calculateEconomicsFromEvents works it out, so a closed Trove's figure is the same.
  const interest = Math.max(0, left - (econ.position.totalBorrowed + upfront)) + upfront;
  const isPeak = (at: { coll: number; debt: number }) =>
    printsSame(peak.coll, at.coll) && printsSame(peak.debt, at.debt);
  const rateChanges = count(RATE_CHANGES);
  const delegateJoins = count(DELEGATE_JOINS);
  return {
    opened: { event, at: event.timestamp, coll: after.coll, debt: after.debt },
    peak: { ...peak, present: !(isPeak(after) || (now != null && isPeak(now))) },
    redeemed: {
      count: redemptionCount,
      debtCleared: econ.redemption?.totalDebtCleared ?? 0,
      present: redemptionCount > 0,
    },
    interest: { amount: interest, present: interest >= PRINTS },
    rateChanges: { count: rateChanges, present: rateChanges > 0 },
    delegateJoins: { count: delegateJoins, present: delegateJoins > 0 },
  };
}
