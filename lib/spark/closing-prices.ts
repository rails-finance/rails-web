import { closingPricesOfLegs, unlessFolderLater, type ClosingPrices } from "@/lib/shared/closing-prices";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { isSparkEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { atBlockPriceProv } from "@/lib/spark/event-provenance";
import { sparkFlowLegs, sparkLiquidationTxs } from "@/lib/spark/flows-timeline";

/** A closed position's prices: SparkLend's oracle at the closing block, as the
 *  rows there carry them. */
export function sparkClosingPrices(
  events: readonly BaseActivityEvent[],
  folders?: readonly ServedFolder[] | null,
): ClosingPrices | undefined {
  const rows = events.filter(isSparkEvent);
  const liquidations = sparkLiquidationTxs(rows);
  return unlessFolderLater(
    closingPricesOfLegs(
      rows,
      (ev) => sparkFlowLegs(ev, liquidations),
      (l, ev) => atBlockPriceProv(l.symbol, { txHash: ev.txHash, blockNumber: ev.blockNumber }, l.price!),
    ),
    folders,
  );
}
