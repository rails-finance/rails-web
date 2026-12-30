// A Liquity-family Trove's life as its overview tells it, on Liquity V1 and
// the Liquity V2 forks: the opening, the redemptions and liquidation, the
// interest and fees, the rate changes and delegate joins, the last rate and
// the event that emptied it. Read from the Lifetime flows replay
// (`replayLiquity`), so the page states one interest figure: the interest
// and management fees the replay finds between the Trove's recorded events.
// A Liquity V1 wallet can open again after a close; the life is the last.

import { digitsOf, digitsSum, negated } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import { lastLife } from "@/lib/shared/last-life";
import { LQ, replayLiquity, type LiquityFlowEvent, type LiquityReplayed } from "@/lib/shared/liquity-flows";

export interface FamilyLife {
  opened: { event: LiquityFlowEvent; coll: number; debt: number };
  /** The event that left the Trove holding nothing: a closed Trove's end;
   *  null while it is open. */
  emptied: LiquityFlowEvent | null;
  /** The life's last event: the end while open. */
  last: LiquityFlowEvent;
  /** `debtCleared` is null where a redemption carries no operation row. */
  redeemed: { count: number; debtCleared: number | null };
  /** Null where the Trove was not liquidated; `debtCleared` null where the
   *  liquidation carries no operation row. */
  liquidated: {
    event: LiquityFlowEvent;
    debtCleared: number | null;
    /** What the liquidation took, and what it left the owner; both null where
     *  the second was not read (Liquity V1). */
    collSeized: number | null;
    surplus: number | null;
    /** All that left the Trove. */
    collLeft: number;
  } | null;
  /** The interest and management fees the debt built between the life's
   *  events; null where an event's debt moved with no operation row to split
   *  the act from the interest. */
  interest: number | null;
  /** The upfront (Liquity V1: borrowing) fees; null where a draw's fee is
   *  not read. */
  fees: number | null;
  rateChanges: number;
  delegateJoins: number;
  /** The last rate above zero, percent, and the event that set it. */
  lastRate: { rate: number; event: LiquityFlowEvent } | null;
  /** How many events the life holds, and the whole history. */
  events: number;
  total: number;
  /** An earlier life came before this one. */
  reopened: boolean;
  /** The figures in every digit, where the rows hold them. `taken` is the
   *  collateral a liquidation took, its surplus included. */
  digits: Partial<Record<"redeemed" | "cleared" | "taken" | "seized" | "surplus" | "fees", DecimalSum>>;
  /** `fees` is null for want of transactions the page did not ask for. */
  feesNotAsked?: true;
  /** The unix seconds of the events each figure counts or adds. */
  times: Record<"redeemed" | "interest" | "fees" | "rateChanges" | "delegateJoins", number[]>;
}

const DUST = 1e-9;
const empty = (e: { collAfter: number; debtAfter: number }) => e.collAfter <= DUST && e.debtAfter <= DUST;
const leg = (r: LiquityReplayed, bucket: string) => r.legs.find((l) => l.bucket === bucket)?.amount ?? 0;

/** A sum with one more term; null once a term was not read. */
const added = (sum: number | null | undefined, term: number): number | null =>
  sum === null ? null : (sum ?? 0) + term;

export interface FamilyLifeOptions {
  /** Draws whose borrowing fee was not read (Liquity V1's flow events). */
  feesUnread?: number;
  /** Of those, the draws whose transaction the page did not ask for. */
  feesNotAsked?: number;
}

/** A Trove's last life from its whole history, in the flows' event shape;
 *  null where the events hold no opening (a history that starts part-way). */
export function familyLife(events: readonly LiquityFlowEvent[], o: FamilyLifeOptions = {}): FamilyLife | null {
  // The replay puts the events in the chain's order, and replays the
  // balances from the first event.
  const replayed = replayLiquity([...events]);
  if (replayed.length === 0) return null;
  const first = replayed[0].ev;
  if ((first.collBefore ?? 0) > DUST || (first.debtBefore ?? 0) > DUST) return null;
  const span = lastLife(replayed, (r) => !empty(r.ev));
  if (!span) return null;
  const { start, end, emptied } = span;
  const life = replayed.slice(start, end + 1);
  let interest = 0;
  let fees = 0;
  let unsplit = false;
  let redeemedDebt: number | null = 0;
  let liquidated = null as FamilyLife["liquidated"];
  let lastRate = null as FamilyLife["lastRate"];
  // Each figure's terms in every digit; one that is not known leaves its sum
  // with none.
  const exact: Record<keyof FamilyLife["digits"], (string | undefined)[]> = {
    redeemed: [],
    cleared: [],
    taken: [],
    seized: [],
    surplus: [],
    fees: [],
  };
  const times: FamilyLife["times"] = {
    redeemed: [],
    interest: life.map((r) => r.ev.ts),
    fees: [],
    rateChanges: [],
    delegateJoins: [],
  };
  let prevColl = start > 0 ? replayed[start - 1].ev.exact?.collAfter : "0";
  let prevDebt = start > 0 ? replayed[start - 1].ev.debtAfter : 0;
  life.forEach((r, i) => {
    const e = r.ev;
    interest += leg(r, LQ.interest) + leg(r, LQ.batchFee);
    fees += leg(r, LQ.upfront);
    if (leg(r, LQ.upfront) > 0) times.fees.push(e.ts);
    exact.fees.push(e.exact?.upfrontFee);
    // The replay counts a debt move with no operation row as interest, the
    // opening's included.
    if (e.debtOp == null && Math.abs(e.debtAfter - prevDebt) > DUST) unsplit = true;
    prevDebt = e.debtAfter;
    if (e.rate > 0) lastRate = { rate: e.rate, event: e };
    if (e.rateBy === "owner") times.rateChanges.push(e.ts);
    if (e.joinsBatch) times.delegateJoins.push(e.ts);
    const cleared = e.debtOp != null ? Math.max(0, -e.debtOp) : null;
    if (e.kind === "redemption") {
      times.redeemed.push(e.ts);
      exact.redeemed.push(negated(e.exact?.debtOp));
      redeemedDebt = redeemedDebt != null && cleared != null ? redeemedDebt + cleared : null;
    } else if (e.kind === "liquidation") {
      const was = liquidated;
      exact.cleared.push(negated(e.exact?.debtOp));
      exact.surplus.push(e.exact?.surplus);
      const taken = [prevColl, e.exact?.collFromRedist, negated(e.exact?.collAfter)];
      exact.taken.push(...taken);
      exact.seized.push(...taken, negated(e.exact?.surplus));
      liquidated = {
        event: e,
        debtCleared:
          cleared != null && (was == null || was.debtCleared != null) ? (was?.debtCleared ?? 0) + cleared : null,
        collSeized: e.surplusUnread ? null : added(was?.collSeized, leg(r, LQ.collLiquidated)),
        surplus: e.surplusUnread ? null : added(was?.surplus, leg(r, LQ.surplus)),
        collLeft: (was?.collLeft ?? 0) + leg(r, LQ.collLiquidated) + leg(r, LQ.surplus),
      };
    }
    prevColl = e.exact?.collAfter;
  });
  const opened = life[0].ev;
  const digits = (n: number | null | undefined, terms: (string | undefined)[]) =>
    n == null ? undefined : digitsOf(n, digitsSum(terms));
  return {
    opened: { event: opened, coll: opened.collAfter, debt: opened.debtAfter },
    emptied: emptied ? replayed[end].ev : null,
    last: life[life.length - 1].ev,
    redeemed: { count: times.redeemed.length, debtCleared: redeemedDebt },
    liquidated,
    // A replay below zero is a split the rows do not add up to.
    interest: unsplit || interest < -DUST ? null : Math.max(0, interest),
    fees: (o.feesUnread ?? 0) > 0 ? null : fees,
    ...((o.feesNotAsked ?? 0) > 0 ? { feesNotAsked: true as const } : {}),
    rateChanges: times.rateChanges.length,
    delegateJoins: times.delegateJoins.length,
    lastRate,
    events: life.length,
    total: replayed.length,
    reopened: replayed.slice(0, start).some((r) => !empty(r.ev)),
    digits: {
      redeemed: digits(redeemedDebt, exact.redeemed),
      cleared: digits(liquidated?.debtCleared, exact.cleared),
      taken: liquidated ? digitsSum(exact.taken) : undefined,
      seized: digits(liquidated?.collSeized, exact.seized),
      surplus: digits(liquidated?.surplus, exact.surplus),
      fees: digits(fees, exact.fees),
    },
    times,
  };
}
