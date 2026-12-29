import { priceAtBlockProv } from "@/lib/compound-v2/event-provenance";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { closingPricesOfLegs, unlessFolderLater, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { CTokenFlowReplay } from "@/lib/shared/ctoken-flows";
import type { ServedFolder } from "@/lib/shared/timeline-folder";

/** A closed account's prices: Compound's oracle at the closing block, where the
 *  Lifetime flows read has it. */
export function compoundV2ClosingPrices(
  replay: CTokenFlowReplay | null,
  folders?: readonly ServedFolder[] | null,
): ClosingPrices | undefined {
  const rows = (replay?.replayed ?? []).map((r) => ({ r, blockNumber: r.ev.block, timestamp: r.ev.ts }));
  return unlessFolderLater(
    closingPricesOfLegs(
      rows,
      ({ r }) =>
        r.legs.length > 0
          ? [
              {
                symbol: r.ev.symbol,
                address: r.ev.underlying ?? undefined,
                price: r.ownPrice ? r.price : null,
              },
            ]
          : [],
      (l, { r }) => {
        const m = COMPOUND_V2_MARKET_BY_KEY[r.ev.market];
        return priceAtBlockProv(l.symbol, {
          txHash: r.ev.tx,
          blockNumber: r.ev.block,
          ctoken: m?.ctoken,
          marketLabel: m?.cSymbol,
        });
      },
    ),
    folders,
  );
}
