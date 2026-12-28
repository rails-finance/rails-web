"use client";

// The Flows note's sentences on what rebalances cost an f(x) position's owner
// (lib/fx/rebalance-cost.ts), each figure with its receipt.

import { ExplainBullet } from "@/components/shared/explain-groups";
import { Prov, ProvReceiptsScope, useReceiptRegistry, type Provenance } from "@/components/shared/provenance";
import type { FxPoolKey } from "@/lib/fx/asset-catalog";
import { fxRebalanceCostProv } from "@/lib/fx/event-provenance";
import type { FxRebalanceCost } from "@/lib/fx/rebalance-cost";
import { formatExact, numberText } from "@/lib/utils/format";

function Figure({ info, n }: { info: Provenance; n: number }) {
  return (
    <Prov info={info} value={formatExact(n)} symbol="fxUSD">
      {numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} fxUSD
    </Prov>
  );
}

export function FxRebalanceCostLine({ cost, pool }: { cost: FxRebalanceCost; pool: FxPoolKey }) {
  const registry = useReceiptRegistry();
  const { taken, cleared, bounty, ratio } = cost;
  const over = taken - cleared;
  const rest = over - bounty;
  const named = ratio != null ? `${(ratio * 100).toFixed(2).replace(/\.?0+$/, "")}% bounty` : "bounty";
  const P = fxRebalanceCostProv(pool, cost);
  // Within half a basis point of the debt, the two agree but for rounding.
  const agree = Math.abs(rest) < Math.max(0.01, cleared * 5e-5);
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <ExplainBullet data-fx-rebalance-cost="">
        At the oracle&apos;s min price at the block before each, the collateral rebalances took was worth{" "}
        <Figure info={P.taken} n={taken} />, <Figure info={P.over} n={Math.abs(over)} /> {over >= 0 ? "more" : "less"}{" "}
        than the <Figure info={P.cleared} n={cleared} /> of debt they cleared.{" "}
        {agree ? (
          <>That is the pool&apos;s {named} on the debt, which the owner pays.</>
        ) : (
          <>
            The pool&apos;s {named} on that debt, which the owner pays, comes to <Figure info={P.bounty} n={bounty} />;
            the <Figure info={P.rest} n={Math.abs(rest)} /> between the two is the price&apos;s change from that block
            to the rebalance&apos;s, with any funding the pool took in the rebalance&apos;s block.
          </>
        )}
      </ExplainBullet>
    </ProvReceiptsScope>
  );
}
