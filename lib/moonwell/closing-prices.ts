import { atBlockPriceProv } from "@/lib/moonwell/event-provenance";
import { MOONWELL_MARKET_BY_KEY } from "@/lib/moonwell/asset-catalog";
import { closingPricesOfLegs, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { BaseActivityEvent, MoonwellContext } from "@/lib/shared/types/event-shape";

type MoonwellEvent = BaseActivityEvent & { context: { data: MoonwellContext } };

/** A closed account's prices: the Comptroller's oracle at the closing block, as
 *  the rows there carry them. */
export function moonwellClosingPrices(events: readonly MoonwellEvent[]): ClosingPrices | undefined {
  return closingPricesOfLegs(
    events,
    (ev) => {
      const c = ev.context.data;
      return [
        {
          symbol: c.marketSymbol,
          address: MOONWELL_MARKET_BY_KEY[c.market]?.underlying ?? undefined,
          price: c.priceAtBlock?.usd,
        },
      ];
    },
    (l, ev) => {
      const m = MOONWELL_MARKET_BY_KEY[ev.context.data.market];
      return atBlockPriceProv(l.symbol, {
        txHash: ev.txHash,
        blockNumber: ev.blockNumber,
        mtoken: m?.mtoken,
        marketLabel: m?.mSymbol,
      });
    },
  );
}
