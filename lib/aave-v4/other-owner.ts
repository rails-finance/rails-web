// An Aave V4 event the page's wallet sent for another owner's position. The
// answer holds only the events that wallet sent there, so its lists of what the
// position supplies and owes hold only the reserves those events moved, and can
// miss a debt.
//
// RULE: such an event carries no list, and keeps its moved reserve's balances
// where both were read from the spoke at its block (`balanceBasis: "chain"`).
// Any other balance adds up this wallet's events alone and can make a debt look
// smaller, so it is left out. What needs a list or a balance left out reads "—"
// with its reason.
//
// Client-safe.

import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";
import { movedBorrowAPR } from "@/lib/aave-v4/borrow-rate";

export const OTHER_POSITION_WHY =
  "Not stated: this event moved another account's position, and this page has only the events its wallet sent there.";
export const BALANCE_WHY =
  "Not stated: this event moved another account's position, and that position's balance was not read at this block.";
export const NO_OWNER_WHY = "Not stated: the event does not name the account whose position it moved.";

/** Whether `wallet` sent the event for another owner's position. A liquidation
 *  names its liquidator and no owner. */
export function aaveV4SentForAnother(ctx: AaveV4Context, wallet: string): boolean {
  const w = wallet.toLowerCase();
  return ctx.eventType === "liquidation" ? ctx.liquidator?.toLowerCase() === w : (ctx.owner?.toLowerCase() ?? w) !== w;
}

/** The account whose position the event moved; undefined where it names none. */
export const aaveV4PositionOwner = (ctx: AaveV4Context, wallet: string): string | undefined =>
  ctx.otherPosition ? ctx.owner : (ctx.owner ?? wallet);

const withoutLists = (ctx: AaveV4Context): AaveV4Context => ({
  ...ctx,
  ...(ctx.balanceBasis === "chain" && ctx.supplyBefore != null && ctx.supplyAfter != null
    ? {}
    : { supplyBefore: undefined, supplyAfter: undefined, supplyInterestSincePrevious: undefined }),
  ...(ctx.balanceBasis === "chain" && ctx.debtBefore != null && ctx.debtAfter != null
    ? {}
    : { debtBefore: undefined, debtAfter: undefined, debtInterestSincePrevious: undefined }),
  // The moved reserve's rate stands on its list row alone.
  borrowAPR: movedBorrowAPR(ctx),
  allSupplies: undefined,
  allDebts: undefined,
  otherPosition: true,
});

/** The events, each one sent for another owner without its lists. */
export function aaveV4WithoutOthersLists(events: BaseActivityEvent[], wallet: string): BaseActivityEvent[] {
  return events.map((e) => {
    if (!isAaveV4Event(e) || !aaveV4SentForAnother(e.context.data, wallet)) return e;
    const data = withoutLists(e.context.data);
    const rec = data.swap?.received;
    if (data.swap && rec?.context && isAaveV4Event(rec as BaseActivityEvent))
      data.swap = {
        ...data.swap,
        received: {
          ...rec,
          context: { ...rec.context, data: withoutLists(rec.context.data as AaveV4Context) },
        } as typeof rec,
      };
    return { ...e, context: { ...e.context, data } } as BaseActivityEvent;
  });
}
