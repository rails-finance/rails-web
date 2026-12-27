// A Vault event's flows with its debt as DAI owed. The index's debt flow is the
// Vat's `dart`, the debt before its stability fee, which reads under the DAI
// drawn or repaid once the ilk has a fee.
//
// Pure: imports types alone through `@/`.
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The event with its DAI (or USDS) flow at `debtChange`, the change in what is
 *  owed. Without the rate at the event's block the flow's amount is not known. */
export function makerdaoOwedFlows(event: BaseActivityEvent): BaseActivityEvent {
  if (event.context?.protocol !== "makerdao") return event;
  const { debtChange, collateralSymbol } = event.context.data;
  const owed = debtChange != null ? Math.abs(Number(debtChange)) : null;
  return {
    ...event,
    flows: event.flows.map((f) =>
      f.tokenSymbol === collateralSymbol
        ? f
        : owed != null && Number.isFinite(owed)
          ? { ...f, amountFormatted: owed }
          : { ...f, decimalsUnread: true as const },
    ),
  };
}
