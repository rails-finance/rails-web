// A Liquity-family Trove's life as its overview tells it, on Liquity V1 and
// the Liquity V2 forks: the opening, the redemptions and liquidation, the
// interest and fees, the rate changes and delegate joins, the last rate and
// the event that emptied it. Read from the Lifetime flows replay
// (`replayLiquity`), so the page states one interest figure: the interest
// and delegate fees the replay finds between the Trove's recorded events.
// A Liquity V1 wallet can open again after a close; the life is the last.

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
  liquidated: { event: LiquityFlowEvent; debtCleared: number | null; collSeized: number; surplus: number } | null;
  /** The interest and delegate fees the debt built between the life's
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
  /** How many events the life holds. */
  events: number;
}

const DUST = 1e-9;
const empty = (e: { collAfter: number; debtAfter: number }) => e.collAfter <= DUST && e.debtAfter <= DUST;
const leg = (r: LiquityReplayed, bucket: string) => r.legs.find((l) => l.bucket === bucket)?.amount ?? 0;

export interface FamilyLifeOptions {
  /** Draws whose borrowing fee was not read (Liquity V1's flow events). */
  feesUnread?: number;
  /** The events' rate as a percent: the forks state a fraction. */
  ratePct?: (rate: number) => number;
}

/** A Trove's last life from its whole history, in the flows' event shape;
 *  null where the events hold no opening (a history that starts part-way). */
export function familyLife(events: readonly LiquityFlowEvent[], o: FamilyLifeOptions = {}): FamilyLife | null {
  // The replay orders by time, block and log index, and replays the
  // balances from the first event.
  const replayed = replayLiquity([...events]);
  if (replayed.length === 0) return null;
  const first = replayed[0].ev;
  if ((first.collBefore ?? 0) > DUST || (first.debtBefore ?? 0) > DUST) return null;
  // The last life: from the event that filled an empty Trove to the one
  // that emptied it, or to the last event while open. A row after the
  // emptying (a surplus claim) is not part of it.
  let start = -1;
  let end = -1;
  let held = false;
  replayed.forEach((r, i) => {
    const now = !empty(r.ev);
    if (now && !held) {
      start = i;
      end = -1;
    }
    if (!now && held) end = i;
    held = now;
  });
  if (start < 0) return null;
  const life = replayed.slice(start, end >= 0 ? end + 1 : undefined);
  const pct = o.ratePct ?? ((r: number) => r);
  let interest = 0;
  let fees = 0;
  let unsplit = false;
  let redeemedCount = 0;
  let redeemedDebt: number | null = 0;
  let liquidated = null as FamilyLife["liquidated"];
  let lastRate = null as FamilyLife["lastRate"];
  let rateChanges = 0;
  let delegateJoins = 0;
  let prevDebt = start > 0 ? replayed[start - 1].ev.debtAfter : 0;
  life.forEach((r, i) => {
    const e = r.ev;
    interest += leg(r, LQ.interest) + leg(r, LQ.batchFee);
    fees += leg(r, LQ.upfront);
    // The replay counts a debt move with no operation row as interest.
    if (i > 0 && e.debtOp == null && Math.abs(e.debtAfter - prevDebt) > DUST) unsplit = true;
    prevDebt = e.debtAfter;
    if (e.rate > 0) lastRate = { rate: pct(e.rate), event: e };
    if (e.rateBy === "owner") rateChanges += 1;
    if (e.joinsBatch) delegateJoins += 1;
    const cleared = e.debtOp != null ? Math.max(0, -e.debtOp) : null;
    if (e.kind === "redemption") {
      redeemedCount += 1;
      redeemedDebt = redeemedDebt != null && cleared != null ? redeemedDebt + cleared : null;
    } else if (e.kind === "liquidation") {
      const was = liquidated;
      liquidated = {
        event: e,
        debtCleared:
          cleared != null && (was == null || was.debtCleared != null) ? (was?.debtCleared ?? 0) + cleared : null,
        collSeized: (was?.collSeized ?? 0) + leg(r, LQ.collLiquidated),
        surplus: (was?.surplus ?? 0) + leg(r, LQ.surplus),
      };
    }
  });
  const opened = life[0].ev;
  return {
    opened: { event: opened, coll: opened.collAfter, debt: opened.debtAfter },
    emptied: end >= 0 ? replayed[end].ev : null,
    last: life[life.length - 1].ev,
    redeemed: { count: redeemedCount, debtCleared: redeemedDebt },
    liquidated,
    interest: unsplit ? null : Math.max(0, interest),
    fees: (o.feesUnread ?? 0) > 0 ? null : fees,
    rateChanges,
    delegateJoins,
    lastRate,
    events: life.length,
  };
}
