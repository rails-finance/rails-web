import { cometPriceAtBlockProv, type CompoundCoords } from "@/lib/compound/event-provenance";
import type { CompoundFlowReplay } from "@/lib/compound/flows";
import { closingPricesOfLegs, unlessFolderLater, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { ServedFolder } from "@/lib/shared/timeline-folder";

/** A closed position's prices: the Comet's feeds at the closing block, where
 *  the Lifetime flows read has them. */
export function compoundClosingPrices(
  replay: CompoundFlowReplay | null,
  comet: Pick<CompoundCoords, "comet" | "marketLabel">,
  folders?: readonly ServedFolder[] | null,
): ClosingPrices | undefined {
  const rows = (replay?.replayed ?? []).map((r) => ({ r, blockNumber: r.ev.block, timestamp: r.ev.ts }));
  return unlessFolderLater(
    closingPricesOfLegs(
      rows,
      ({ r }) =>
        r.legs.map((l) => ({
          symbol: l.symbol,
          address: l.token,
          price: r.own.has(l.token) ? r.price[l.token] : null,
        })),
      (l, { r }) =>
        cometPriceAtBlockProv(l.symbol, { ...comet, txHash: r.ev.tx, blockNumber: r.ev.block, asset: l.address }),
    ),
    folders,
  );
}
