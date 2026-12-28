import { priceKeyFor } from "@/lib/aave/prices";
import { aaveV4PricedLegs } from "@/lib/aave-v4/flows-timeline";
import { pricePillProv } from "@/lib/aave-v4/position-provenance";
import { closingPricesOfLegs, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { AaveV4PriceSource, BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** A closed spoke position's prices: the on-chain prices its closing rows
 *  carry. */
export function aaveV4ClosingPrices(events: readonly BaseActivityEvent[]): ClosingPrices | undefined {
  return closingPricesOfLegs(
    events,
    (ev) => aaveV4PricedLegs(ev).map((l) => ({ ...l, address: priceKeyFor(l.symbol) ?? "" })),
    (l, ev) => {
      const read = aaveV4PricedLegs(ev).find((x) => x.symbol === l.symbol && x.price === l.price);
      return read?.source
        ? pricePillProv(l.symbol, read.source as AaveV4PriceSource, read.block, ev.blockNumber)
        : undefined;
    },
  );
}
