// The SparkLend position page's live Pool read, merged over the indexed view:
// the SparkLend counterpart of `v3ViewWithLiveRead` (lib/aave-v3/chain-position-view.ts),
// under the same rule for an index row the account's events have passed
// (lib/aave-family/index-lag.ts).

import type { SparkPositionView } from "@/components/protocol/spark/spark-position-card";
import { viewWithoutRead, type IndexLag } from "@/lib/aave-family/index-lag";
import { poolBalanceProv } from "@/lib/aave-family/unlisted-debt";
import { scaleV3ChainBalance } from "@/lib/api/fetch-aave-v3-position";
import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";
import type { SparkReserveAmount } from "@/lib/sources/api/spark-positions";

const READ = "GET /api/chain/spark/position";

/** One side of the account as the Pool read gives it. */
function readSide(chain: SparkPositionChainResponse, side: "supply" | "debt", lag: IndexLag): SparkReserveAmount[] {
  const block = chain.blockNumber;
  return chain.reserves
    .map((r) => {
      const amountRaw = side === "supply" ? r.supplyBalanceRaw : r.debtBalanceRaw;
      return {
        symbol: r.symbol,
        address: r.address,
        decimals: r.decimals,
        amount: scaleV3ChainBalance(amountRaw, r.decimals),
        amountRaw,
        balanceSource: "chain" as const,
        read: {
          prov: poolBalanceProv(side, r.symbol, READ, chain),
          note: `${side === "supply" ? "spToken" : "variableDebtToken"}.balanceOf at block ${block.toLocaleString("en-US")}`,
          block,
          why: `the index's balances count the account's events up to block ${lag.indexBlock.toLocaleString("en-US")}, and it has a later one`,
        },
      };
    })
    .filter((r) => r.amountRaw !== "0");
}

/**
 * The health factor and its stamp come from the live read. When the live read
 * finds the account holds nothing while the index still has it open, the
 * account renders closed (liquidated when the index counts a liquidation), so
 * debt is never shown beside a "No debt" health factor or an empty Explanation.
 *
 * `lag`: the account has an event after the index row's block, so the read's
 * balances replace the row's, whatever its status, and a liquidation among the
 * later events counts toward the outcome.
 */
export function sparkViewWithLiveRead(
  view: SparkPositionView,
  chain: SparkPositionChainResponse,
  lag: IndexLag | null = null,
): SparkPositionView {
  const live: SparkPositionView = {
    ...view,
    healthFactor: chain.healthFactor,
    chainHfStale: false,
    readBy: chain.head && { ...chain.head, block: chain.blockNumber },
  };
  const holdsNothing = chain.reserves.every((r) => r.supplyBalanceRaw === "0" && r.debtBalanceRaw === "0");
  if (lag && !holdsNothing)
    return {
      ...live,
      status: "open",
      supplies: readSide(chain, "supply", lag),
      borrows: readSide(chain, "debt", lag),
      atBlock: chain.blockNumber,
    };
  if ((view.status !== "open" && !lag) || !holdsNothing) return live;
  return {
    ...live,
    status: view.liquidationCount > 0 || lag?.liquidatedSince ? "liquidated" : "closed",
    supplies: [],
    borrows: [],
    atBlock: chain.blockNumber,
  };
}

/** The position page's view: the live read merged over the index row, or the
 *  row's alone under the lag rule (`viewWithoutRead`). */
export function sparkPageView(
  view: SparkPositionView | null,
  chain: SparkPositionChainResponse | null,
  chainSettled: boolean,
  lag: IndexLag | null,
): SparkPositionView | null {
  if (!view) return null;
  return chain ? sparkViewWithLiveRead(view, chain, lag) : viewWithoutRead(view, chainSettled, lag);
}
