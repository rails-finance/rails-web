import { aaveV3LiquidationTxs } from "@/lib/aave-v3/chain-truth-tower";
import { atBlockPriceProv, type V3Coords } from "@/lib/aave-v3/event-provenance";
import { aaveV3FlowLegs } from "@/lib/aave-v3/flows-timeline";
import { closingPricesOfLegs, unlessFolderLater, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** A closed position's prices: the Pool's oracle at the closing block, as the
 *  rows there carry them. */
export function aaveV3ClosingPrices(
  events: readonly BaseActivityEvent[],
  folders: readonly ServedFolder[] | null | undefined,
  pool: V3Coords["pool"],
): ClosingPrices | undefined {
  const liquidations = aaveV3LiquidationTxs([...events]);
  return unlessFolderLater(
    closingPricesOfLegs(
      events,
      (ev) => aaveV3FlowLegs(ev, liquidations),
      (l, ev) => atBlockPriceProv(l.symbol, { txHash: ev.txHash, blockNumber: ev.blockNumber, pool }, l.price!),
    ),
    folders,
  );
}
