// rails-server gives a liquidated Trove the Liquidation log's figures as its
// share, or marks them `scope: "transaction"`: the totals of several Troves
// (api/src/services/liquity-v2-liquidation-share.ts). Totals are no figure of
// this Trove, so its event carries none of them, as a fork's does; the price
// the liquidation used and a surplus of zero hold for each Trove.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isLiquityEvent } from "@/lib/shared/types/event-shape";

export function ownLiquidations(events: BaseActivityEvent[]): BaseActivityEvent[] {
  return events.map((e) => {
    if (!isLiquityEvent(e) || e.context.data.liquidation?.scope !== "transaction") return e;
    const { liquidation, ...data } = e.context.data;
    return {
      ...e,
      context: {
        ...e.context,
        data: {
          ...data,
          collateralPrice: liquidation.price > 0 ? liquidation.price : data.collateralPrice,
          batchSurplus: liquidation.collSurplus,
        },
      },
    };
  });
}
