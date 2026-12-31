import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import { isLiquityEvent } from "@/lib/shared/types/event-shape";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";

/** Liquity V2's year (Constants.sol `ONE_YEAR = 365 days`): interest is
 *  recorded debt × rate × seconds ÷ this (LiquityBase._calcInterest). */
const ONE_YEAR = 31_536_000;

/**
 * `annualInterestRate` is supplied in **percent units** (0.8 = 0.8% APR) —
 * matching the convention rails-server-onboarding's API uses (it decodes the on-chain
 * 1e18 fixed-point as decimals=16, leaving the value already in percent). The
 * formula divides by 100 to convert to a fraction before multiplying by debt.
 */
export function calculateAccruedInterest(
  recordedDebt: number,
  annualInterestRate: number,
  lastUpdateTime: number,
  currentTime: number,
): number {
  if (recordedDebt <= 0 || annualInterestRate <= 0) return 0;
  const elapsed = currentTime - lastUpdateTime;
  if (elapsed <= 0) return 0;
  return (recordedDebt * (annualInterestRate / 100) * elapsed) / ONE_YEAR;
}

/** A raw log integer at `places`, else the API's rounded float. The floats
 *  are rounded for display (a rate to two places, a debt to cents); interest
 *  worked from them drifts from the contract's (4.12% for 4.12302% is 0.07%
 *  short on every event). */
function rawAt(raw: string | undefined | null, places: number, float: number): number {
  if (raw == null || raw === "" || !/^-?\d+$/.test(raw)) return float;
  const n = Number(raw) / 10 ** places;
  return Number.isFinite(n) ? n : float;
}

/** The trove's rate after an event, at the log's precision (percent). */
export function exactRateAfter(ctx: LiquityContext): number {
  return rawAt(ctx.stateAfter?.raw?.annualInterestRate, 16, ctx.stateAfter?.annualInterestRate ?? 0);
}

/** The trove's debt after an event, at the log's precision. */
export function exactDebtAfter(ctx: LiquityContext): number {
  return rawAt(ctx.stateAfter?.raw?.debt, 18, ctx.stateAfter?.debt ?? 0);
}

/** The trove's collateral after an event, at the log's precision. The float
 *  is rounded to four places, so a figure printed at three from it can land
 *  a unit above the chain's (208.5715 for 208.571495 prints 208.572). */
export function exactCollAfter(ctx: LiquityContext): number {
  return rawAt(ctx.stateAfter?.raw?.coll, 18, ctx.stateAfter?.coll ?? 0);
}

/** The trove's collateral before an event, at the log's precision. */
export function exactCollBefore(ctx: LiquityContext): number {
  return rawAt(ctx.stateBefore?.raw?.coll, 18, ctx.stateBefore?.coll ?? 0);
}

/** The operation's collateral move (TroveOperation `_collChangeFromOperation`),
 *  at the log's precision. */
export function exactCollChange(ctx: LiquityContext): number {
  const op = ctx.troveOperation;
  return op ? rawAt(op.raw?.collChangeFromOperation, 18, op.collChangeFromOperation) : 0;
}

/** The operation's debt move (TroveOperation `_debtChangeFromOperation`), at
 *  the log's precision. */
export function exactDebtChange(ctx: LiquityContext): number {
  const op = ctx.troveOperation;
  return op ? rawAt(op.raw?.debtChangeFromOperation, 18, op.debtChangeFromOperation) : 0;
}

/** The debt an operation took in from other Troves' liquidations
 *  (TroveOperation `_debtIncreaseFromRedist`), at the log's precision. */
export function exactDebtRedist(ctx: LiquityContext): number {
  const op = ctx.troveOperation;
  return op ? rawAt(op.raw?.debtIncreaseFromRedist, 18, op.debtIncreaseFromRedist || 0) : 0;
}

/** The collateral it took in with it (`_collIncreaseFromRedist`), at the log's precision. */
export function exactCollRedist(ctx: LiquityContext): number {
  const op = ctx.troveOperation;
  return op ? rawAt(op.raw?.collIncreaseFromRedist, 18, op.collIncreaseFromRedist || 0) : 0;
}

/** The operation's upfront fee (TroveOperation `_debtIncreaseFromUpfrontFee`),
 *  at the log's precision. */
export function exactUpfrontFee(ctx: LiquityContext): number {
  const op = ctx.troveOperation;
  return op ? rawAt(op.raw?.debtIncreaseFromUpfrontFee, 18, op.debtIncreaseFromUpfrontFee || 0) : 0;
}

/** The trove's debt before an event, at the log's precision. */
export function exactDebtBefore(ctx: LiquityContext): number {
  return rawAt(ctx.stateBefore?.raw?.debt, 18, ctx.stateBefore?.debt ?? 0);
}

/** `after` less each of `moves`, all raw log integers at 18 places, worked in
 *  integers. Null where the log lacks one of them. */
function rawLess(after: string | undefined, moves: (string | undefined)[]): number | null {
  const all = [after, ...moves];
  if (!all.every((raw): raw is string => raw != null && /^-?\d+$/.test(raw))) return null;
  const [first, ...rest] = all.map(BigInt);
  return Number(rest.reduce((left, move) => left - move, first)) / 1e18;
}

/** The trove's debt just before an event, from the event's log: the debt
 *  after, less the operation's move and the upfront fee. It holds what the
 *  trove already owed and no event had recorded: the interest, the batch's
 *  management fee and any redistributed debt. Null where the log lacks a
 *  figure. */
export function debtJustBefore(ctx: LiquityContext): number | null {
  const raw = ctx.troveOperation?.raw;
  return rawLess(ctx.stateAfter?.raw?.debt, [raw?.debtChangeFromOperation, raw?.debtIncreaseFromUpfrontFee]);
}

/** The trove's collateral just before an event, from the event's log: the
 *  collateral after, less the operation's move. It holds any redistributed
 *  collateral. Null where the log lacks a figure. */
export function collJustBefore(ctx: LiquityContext): number | null {
  return rawLess(ctx.stateAfter?.raw?.coll, [ctx.troveOperation?.raw?.collChangeFromOperation]);
}

export function calculateInterestBetweenTransactions(
  currentEvent: BaseActivityEvent,
  previousEvent: BaseActivityEvent,
): { accruedInterest: number; accruedManagementFees: number } {
  if (!isLiquityEvent(currentEvent) || !isLiquityEvent(previousEvent)) {
    return { accruedInterest: 0, accruedManagementFees: 0 };
  }
  const prevCtx = previousEvent.context.data;
  const curCtx = currentEvent.context.data;
  const elapsed = currentEvent.timestamp - previousEvent.timestamp;
  if (elapsed <= 0 || !prevCtx.stateAfter) return { accruedInterest: 0, accruedManagementFees: 0 };
  const debt = exactDebtAfter(prevCtx);
  const accruedInterest = calculateAccruedInterest(
    debt,
    exactRateAfter(prevCtx),
    previousEvent.timestamp,
    currentEvent.timestamp,
  );
  const fee = batchFeeInForce(prevCtx, curCtx);
  const accruedManagementFees =
    fee != null && fee > 0 ? calculateAccruedInterest(debt, fee, previousEvent.timestamp, currentEvent.timestamp) : 0;
  return { accruedInterest, accruedManagementFees };
}

/** The batch's annual management fee (percent) in force between two events,
 *  from a BatchUpdated log either one carries: the earlier event's, else the
 *  later one's while the trove stayed in the batch (a fee change is its own
 *  event, so none falls between them). Null where the trove was batched and
 *  neither event carries the log; 0 where it was not batched. */
export function batchFeeInForce(prevCtx: LiquityContext, curCtx: LiquityContext): number | null {
  if (!prevCtx.isInBatch) return 0;
  const prevFee = prevCtx.batchUpdate?.annualManagementFee;
  if (prevFee != null) return prevFee;
  const curFee = curCtx.batchUpdate?.annualManagementFee;
  return curFee != null ? curFee : null;
}
