// The SparkLend position page's live Pool read, merged over the indexed view:
// the SparkLend counterpart of `v3ViewWithLiveRead` (lib/aave-v3/chain-position-view.ts).

import type { SparkPositionView } from "@/components/protocol/spark/spark-position-card";
import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";

/**
 * The health factor and its stamp come from the live read. When the live read
 * finds the account holds nothing while the index still has it open, the
 * account renders closed (liquidated when the index counts a liquidation), so
 * debt is never shown beside a "No debt" health factor or an empty Explanation.
 */
export function sparkViewWithLiveRead(view: SparkPositionView, chain: SparkPositionChainResponse): SparkPositionView {
  const live: SparkPositionView = {
    ...view,
    healthFactor: chain.healthFactor,
    chainHfStale: false,
    readBy: chain.head && { ...chain.head, block: chain.blockNumber },
  };
  const holdsNothing = chain.reserves.every((r) => r.supplyBalanceRaw === "0" && r.debtBalanceRaw === "0");
  if (view.status !== "open" || !holdsNothing) return live;
  return {
    ...live,
    status: view.liquidationCount > 0 ? "liquidated" : "closed",
    supplies: [],
    borrows: [],
    atBlock: chain.blockNumber,
  };
}
