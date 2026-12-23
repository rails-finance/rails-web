// A Liquity-family Trove's life as its overview tells it, on Liquity V1 and
// the Liquity V2 forks: the opening, the redemptions and liquidation, the
// interest and fees, the rate changes and delegate joins, the last rate and
// the day it ended. Built from the Trove's events, each reduced to one
// shape first (`forkLifeEvent`, `v1LifeEvent`), so one reducer serves both.

/** What the life reads of one event. Amounts in display units; the rate in
 *  percent. */
export interface LifeEvent {
  timestamp: number;
  txHash?: string;
  blockNumber?: number;
  kind: "open" | "adjust" | "close" | "rate" | "delegate" | "redeem" | "liquidate" | "other";
  /** An opening inside a delegate's batch counts as a delegate join too. */
  joinsBatch?: boolean;
  collBefore: number;
  collAfter: number;
  debtBefore: number;
  debtAfter: number;
  /** The rate in force after the event, percent; absent where it carries none. */
  rate?: number | null;
  /** The principal the owner's act moved (TroveOperation), signed; null
   *  where the event carries no operation row and its debt moved. */
  debtOp: number | null;
  /** Debt the event added that no one borrowed: an upfront fee, or Liquity
   *  V1's borrowing fee. */
  fee: number;
  /** The event borrowed and carries no fee row (a Liquity V1 draw whose
   *  borrowing fee the index does not hold). */
  feeUnread?: boolean;
  /** Debt a redistribution added. */
  debtRedist: number;
  /** Collateral a liquidation left for the owner to claim. */
  collSurplus: number;
}

export interface FamilyLife {
  opened: { event: LifeEvent; at: number; coll: number; debt: number };
  /** The last event's time: a closed Trove's end. */
  last: LifeEvent;
  redeemed: { count: number; debtCleared: number };
  /** Null where the Trove was not liquidated. */
  liquidated: { event: LifeEvent; debtCleared: number; collSeized: number; surplus: number } | null;
  /** Interest and fees charged, by difference; null where an event's debt
   *  moved with no operation row to split principal from interest. */
  charged: number | null;
  /** Null where a borrowing event's fee is not read. */
  fees: number | null;
  rateChanges: number;
  delegateJoins: number;
  /** The last rate above zero and the event that set it. */
  lastRate: { rate: number; event: LifeEvent } | null;
}

const DUST = 1e-9;
const num = (s: string | number | null | undefined): number => {
  const n = typeof s === "number" ? s : Number(s);
  return Number.isFinite(n) ? n : 0;
};

/** A Trove's life from its whole history, or null where the events hold no
 *  opening. `owed` is an open Trove's debt today, 0 once closed. */
export function familyLife(events: readonly LifeEvent[], owed: number): FamilyLife | null {
  const sorted = [...events].sort((a, b) => a.timestamp - b.timestamp);
  const open = sorted.find((e) => e.kind === "open");
  if (!open) return null;
  let principal = 0;
  let repaid = 0;
  let redeemedDebt = 0;
  let redeemedCount = 0;
  let fees = 0;
  let redist = 0;
  let unsplit = false;
  let feesUnread = false;
  let liquidated = null as FamilyLife["liquidated"];
  let lastRate = null as FamilyLife["lastRate"];
  let rateChanges = 0;
  let delegateJoins = 0;
  for (const e of sorted) {
    fees += e.fee;
    if (e.feeUnread) feesUnread = true;
    redist += e.debtRedist;
    if (e.rate != null && e.rate > 0) lastRate = { rate: e.rate, event: e };
    if (e.kind === "rate") rateChanges += 1;
    if (e.kind === "delegate" || e.joinsBatch) delegateJoins += 1;
    if (e.kind === "redeem") {
      redeemedCount += 1;
      redeemedDebt += Math.max(0, e.debtOp != null ? -e.debtOp : e.debtBefore - e.debtAfter);
      continue;
    }
    if (e.kind === "liquidate") {
      const seized = Math.max(0, e.collBefore - e.collAfter - e.collSurplus);
      liquidated = {
        event: e,
        debtCleared: (liquidated?.debtCleared ?? 0) + Math.max(0, e.debtBefore - e.debtAfter),
        collSeized: (liquidated?.collSeized ?? 0) + seized,
        surplus: (liquidated?.surplus ?? 0) + e.collSurplus,
      };
      continue;
    }
    const moved = e.debtAfter - e.debtBefore;
    if (e.debtOp == null) {
      if (Math.abs(moved) > DUST && e.kind !== "open") unsplit = true;
      // An opening's debt is all principal and its fee.
      if (e.kind === "open") principal += Math.max(0, e.debtAfter - e.fee - e.debtRedist);
      continue;
    }
    if (e.debtOp > 0) principal += e.debtOp;
    else repaid += -e.debtOp;
  }
  const charged = unsplit
    ? null
    : Math.max(0, repaid + redeemedDebt + (liquidated?.debtCleared ?? 0) + owed - principal - redist);
  const after = { coll: open.collAfter, debt: open.debtAfter };
  return {
    opened: { event: open, at: open.timestamp, ...after },
    last: sorted[sorted.length - 1],
    redeemed: { count: redeemedCount, debtCleared: redeemedDebt },
    liquidated,
    charged,
    fees: feesUnread ? null : fees,
    rateChanges,
    delegateJoins,
    lastRate,
  };
}

/** A fork event's context, as far as the life reads it (EbisuContext and
 *  its Asymmetry and Base Dollar twins). */
export interface ForkLifeContext {
  eventType: string;
  collBefore: string;
  collAfter: string;
  debtBefore: string;
  debtAfter: string;
  /** A fraction ("0.05"). */
  interestRate?: string;
  operation?: { debtFromOperation: string; debtUpfrontFee: string; debtFromRedist: string };
  liquidation?: { collSurplus: string };
}

const FORK_KIND: Record<string, LifeEvent["kind"]> = {
  openTrove: "open",
  openTroveAndJoinBatch: "open",
  adjustTrove: "adjust",
  applyPendingDebt: "adjust",
  closeTrove: "close",
  adjustTroveInterestRate: "rate",
  setInterestBatchManager: "delegate",
  redeemCollateral: "redeem",
  liquidate: "liquidate",
};

export function forkLifeEvent(e: {
  timestamp: number;
  txHash?: string;
  blockNumber?: number;
  context: { data: ForkLifeContext };
}): LifeEvent {
  const c = e.context.data;
  const op = c.operation;
  const opDebt = op && op.debtFromOperation !== "" ? Number(op.debtFromOperation) : NaN;
  return {
    timestamp: e.timestamp,
    txHash: e.txHash,
    blockNumber: e.blockNumber,
    kind: FORK_KIND[c.eventType] ?? "other",
    joinsBatch: c.eventType === "openTroveAndJoinBatch",
    collBefore: num(c.collBefore),
    collAfter: num(c.collAfter),
    debtBefore: num(c.debtBefore),
    debtAfter: num(c.debtAfter),
    rate: c.interestRate != null ? num(c.interestRate) * 100 : null,
    debtOp: Number.isFinite(opDebt) ? opDebt : null,
    fee: num(op?.debtUpfrontFee),
    debtRedist: num(op?.debtFromRedist),
    collSurplus: num(c.liquidation?.collSurplus),
  };
}

/** A Liquity V1 event's context, as far as the life reads it. V1 charges
 *  no interest: an act's principal is its debt change less the borrowing
 *  fee, and its debt never grows by itself. */
export interface V1LifeContext {
  eventType: string;
  collBefore: string;
  collAfter: string;
  debtBefore: string;
  debtAfter: string;
  borrowingFee?: string;
}

const V1_KIND: Record<string, LifeEvent["kind"]> = {
  openTrove: "open",
  adjustTrove: "adjust",
  closeTrove: "close",
  redemption: "redeem",
  liquidation: "liquidate",
};

export function v1LifeEvent(e: {
  timestamp: number;
  txHash?: string;
  blockNumber?: number;
  context: { data: V1LifeContext };
}): LifeEvent {
  const c = e.context.data;
  const fee = num(c.borrowingFee);
  const moved = num(c.debtAfter) - num(c.debtBefore);
  const kind = V1_KIND[c.eventType] ?? "other";
  const borrowed = (kind === "open" || kind === "adjust") && moved > DUST;
  return {
    timestamp: e.timestamp,
    txHash: e.txHash,
    blockNumber: e.blockNumber,
    kind,
    collBefore: num(c.collBefore),
    collAfter: num(c.collAfter),
    debtBefore: num(c.debtBefore),
    debtAfter: num(c.debtAfter),
    debtOp: kind === "redeem" || kind === "liquidate" ? null : moved - fee,
    fee,
    feeUnread: borrowed && c.borrowingFee == null,
    debtRedist: 0,
    collSurplus: 0,
  };
}
