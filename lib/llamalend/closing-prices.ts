import { llamaAtBlockPriceProv } from "@/lib/llamalend/event-provenance";
import { closingPricesAt, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { BaseActivityEvent, LlamalendContext } from "@/lib/shared/types/event-shape";

type LlamalendEvent = BaseActivityEvent & { context: { data: LlamalendContext } };

/** A closed loan's price: the market's oracle at the closing block, as the row
 *  there carries it: in dollars where the market borrows crvUSD, else in the
 *  token it borrows. */
export function llamalendClosingPrices(
  events: readonly LlamalendEvent[],
  controller: string,
  amm?: string,
): ClosingPrices | undefined {
  return closingPricesAt(
    events,
    (ev) => {
      const c = ev.context.data;
      const raw = c.raw?.priceAtBlock;
      if (raw == null || !/^\d+$/.test(raw) || !(Number(raw) > 0)) return undefined;
      return [
        {
          symbol: c.collateralSymbol,
          price: Number(raw) / 1e18,
          ...(c.borrowedIsCrvusd ? {} : { unit: c.borrowedSymbol }),
          info: llamaAtBlockPriceProv(
            c.collateralSymbol,
            c.borrowedSymbol,
            { txHash: ev.txHash, blockNumber: ev.blockNumber, controller },
            amm,
            raw,
            "timeline",
          ),
        },
      ];
    },
    (ev) => ev.context.data.role !== "liquidator",
  );
}
