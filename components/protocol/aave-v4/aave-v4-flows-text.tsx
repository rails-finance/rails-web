// An Aave V4 position's text under the overview's summary, on Ethereum: what
// each line of the chart adds up to at its events' prices, what liquidations
// cost, its peaks and its gas. Base has no flow history to add up, so its page
// keeps the lifetime totals (aave-v4-flows-note.tsx).

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { FlowsBullets, PricingBullets, stillOpen, TODAY_NOT_COMPARED } from "@/components/shared/flows-text";
import type { useAaveV4LifetimeTotals } from "@/hooks/useAaveV4LifetimeTotals";
import { fmtSignedUsd } from "@/lib/aave-v4/format";
import { flowSums, heldNow, unpricedFlows, type FlowPhrases } from "@/lib/shared/flow-sums";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const PHRASES: FlowPhrases = {
  collIn: [["deposited", "supplied {}"]],
  collOut: [
    ["withdrawn", "{} withdrawn"],
    ["liquidatedCollateral", "{} seized in liquidations"],
  ],
  debtIn: [["borrowed", "borrowed {}"]],
  debtOut: [
    ["repaid", "{} repaid"],
    ["liquidatedDebt", "{} repaid by liquidators"],
  ],
  interestInRest: true,
};

export function AaveV4FlowsText({
  timeline,
  failed,
  liveRead,
  liqNet,
  gasEth,
  peaks,
}: {
  /** Null where the day rows were not read. */
  timeline: FlowTimeline | null;
  /** The read of the day rows failed. */
  failed: boolean;
  /** The live balances and the oracle's prices now are both in. */
  liveRead: boolean;
  liqNet: ReturnType<typeof useAaveV4LifetimeTotals>["liqNet"];
  /** Null where an event has no gas recorded. */
  gasEth: number | null;
  peaks: ReactNode;
}) {
  const noPrice = timeline ? unpricedFlows(timeline) : 0;
  return (
    <ul className="space-y-2" data-aave-v4-flows-text="" data-anatomy="F14">
      {timeline && (
        <FlowsBullets
          sums={flowSums(timeline)}
          phrases={PHRASES}
          held={noPrice > 0 ? null : heldNow(timeline, liveRead)}
          lifetimeMarked
        />
      )}
      {failed && !timeline && (
        <ExplainBullet>
          What it supplied and borrowed over its life did not load. Reload the page to try again.
        </ExplainBullet>
      )}
      {timeline && !liveRead && stillOpen(timeline) && TODAY_NOT_COMPARED}
      <PricingBullets nearest={0} noFigure={noPrice} carried={null} />
      {liqNet && noPrice === 0 && (
        <ExplainBullet>
          Liquidations took {liqNet.seized} to clear {liqNet.cleared} of debt, a net{" "}
          <span className="font-semibold text-foreground tabular-nums">{fmtSignedUsd(liqNet.atTimeUsd).display}</span>{" "}
          to the borrower at each event&apos;s prices: the bonus the liquidators kept.
        </ExplainBullet>
      )}
      {liqNet && noPrice > 0 && (
        <ExplainBullet>
          Liquidations took {liqNet.seized} to clear {liqNet.cleared} of debt.
        </ExplainBullet>
      )}
      {peaks && <ExplainBullet>{peaks}</ExplainBullet>}
      {gasEth == null ? (
        <ExplainBullet>Not every event has its gas recorded, so its gas is not added up.</ExplainBullet>
      ) : (
        gasEth > 0 && <ExplainBullet>Its transactions cost {gasEth.toFixed(6)} ETH in gas.</ExplainBullet>
      )}
    </ul>
  );
}
