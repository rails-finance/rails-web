import { dolomiteEventPriceProv } from "@/lib/dolomite/event-provenance";
import { closingPricesOfLegs, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { DolomiteEvent } from "@/lib/dolomite/explainer-clauses";

/** A closed account's prices: the margin core's oracle at the closing block, as
 *  the rows there carry them. */
export function dolomiteClosingPrices(events: readonly DolomiteEvent[]): ClosingPrices | undefined {
  return closingPricesOfLegs(
    events,
    (ev) => {
      const c = ev.context.data;
      if (c.eventType === "call" || c.marketId < 0) return [];
      return [{ symbol: c.marketSymbol, address: c.marketToken, price: c.oraclePrice?.usd }];
    },
    (l, ev) =>
      dolomiteEventPriceProv(
        l.symbol,
        { txHash: ev.txHash, blockNumber: ev.blockNumber, marketId: ev.context.data.marketId },
        ev.context.data.oraclePrice?.raw,
      ),
  );
}
