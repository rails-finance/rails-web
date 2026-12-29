import type { AlchemistEvent } from "@/lib/alchemix/explainer-clauses";
import { alchemixPriceAssets } from "@/lib/alchemix/price-list";
import type { AlchemixCoords } from "@/lib/alchemix/event-provenance";
import type { AlchemixUnderlyingValue } from "@/types/api/alchemix";
import { closingPricesAt, type ClosingPrices } from "@/lib/shared/closing-prices";

/** A closed position's prices: a share's, as the reading at its closing block
 *  has it. */
export function alchemixClosingPrices(
  events: readonly AlchemistEvent[],
  underlying: AlchemixUnderlyingValue | null,
  names: { myt: string; synthetic: string },
  at: { coords: AlchemixCoords; mytAddress: string | null },
): ClosingPrices | undefined {
  return closingPricesAt(
    events,
    (ev) => {
      const s = ev.context.data.stateAtBlockFromReading;
      const raw = s?.sharePriceRaw;
      if (!underlying?.symbol || raw == null || !(Number(raw) > 0) || s?.blockNumber !== ev.blockNumber)
        return undefined;
      const share = Number(raw) / 10 ** underlying.decimals;
      return alchemixPriceAssets(
        {
          formatted: 1,
          underlying: {
            ...underlying,
            raw,
            formatted: share,
            sharePriceRaw: raw,
            sharePriceAsOfBlock: ev.blockNumber,
          },
        },
        names.myt,
        names.synthetic,
        at,
      );
    },
    (ev) => ev.context.data.eventType !== "transfer",
  );
}
