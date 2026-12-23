"use client";

// What a reader of a fork Trove is warned of, from the branch's record and the
// page's live reads: the branch shut down, the Trove dormant after a
// redemption, the branch under its critical ratio, a price that did not
// refresh, and a liquidation's collateral still waiting for its owner. Each statement is a function, so the position page's notice and
// the card's Explanation (Basedollar) say it once.

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { AmountText } from "@/components/shared/amount-text";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ShutdownBullet } from "@/components/protocol/liquity-family/shutdown-bullet";
import { SurplusBullet } from "@/components/protocol/liquity-family/surplus-bullet";
import type { LiquityTroveSurplus, LiquityTroveView } from "@/components/protocol/liquity-family/types";
import type { LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { H } from "@/lib/shared/explainer-prose";
import { FORK_DEBT_SYMBOL } from "@/lib/shared/liquity-fork-live-provenance";
import { forkLiquidationReserve } from "@/lib/shared/liquity-fork-ops";

type Chain = LiquityForkTroveChainResponse;

/** A dormant Trove, else null. The TroveManager points its next redemption at
 *  one dormant Trove, lastZombieTroveId, while that Trove owes debt; no
 *  redemption reaches any other. */
export function forkDormantStatement(chain: Chain): ReactNode {
  if (chain.status !== "zombie") return null;
  const terms = liquityFamilyTerms(chain.protocol);
  const reserve = forkLiquidationReserve(chain.protocol);
  return chain.entireDebt > 0 ? (
    <span key="zombie">
      A partial redemption left this Trove below the branch&rsquo;s minimum debt, which makes it{" "}
      <H>{terms.dormantText}</H>: out of the rate-ordered redemption queue.{" "}
      {chain.redeemedFirst ? (
        <>
          The TroveManager holds it as the branch&rsquo;s last {terms.dormantNoun} (lastZombieTroveId), so the next
          redemption on the branch takes it first.
        </>
      ) : (
        <>
          A redemption reaches only the {terms.dormantNoun} the TroveManager holds as lastZombieTroveId, and that is
          another Trove, so no redemption reaches this one.
        </>
      )}{" "}
      The owner can close it to take back the collateral
      {reserve ? <> and the {reserve} liquidation reserve</> : null}, or borrow back above the minimum to rejoin the
      queue.
    </span>
  ) : (
    <span key="zombie">
      Redemption cancelled all of its debt, which leaves it <H>{terms.dormantText}</H>: outside the redemption queue.
      With no debt, a redemption cannot reach it and there is nothing to liquidate. Closing the Trove returns the{" "}
      <H>
        <AmountText value={chain.entireColl} /> {chain.symbol}
      </H>
      {reserve ? <> and the {reserve} liquidation reserve</> : null} to the owner.
    </span>
  );
}

/** The branch's total ratio, with what follows where it is under its critical
 *  one; null where the read gave none. The docs name the ratios TCR and CCR
 *  where the deployment states an LTV (decision 0065). */
export function forkBranchRatioStatement(chain: Chain): ReactNode {
  if (chain.branchTcr == null) return null;
  const { ltv } = liquityFamilyTerms(chain.protocol);
  const tcr = <H>{(chain.branchTcr * 100).toFixed(0)}%</H>;
  const ccr = `${(chain.ccr * 100).toFixed(0)}%`;
  return (
    <span key="branch">
      {ltv ? (
        <>
          The {chain.symbol} branch&rsquo;s Total Collateral Ratio (TCR) is {tcr}
        </>
      ) : (
        <>
          The {chain.symbol} branch as a whole is {tcr} collateralised
        </>
      )}
      {forkBranchUnderCritical(chain) ? (
        <>
          , below its {ccr} {ltv ? "Critical Collateral Ratio (CCR)" : "critical ratio"}, so new borrowing is paused
          until it recovers
        </>
      ) : null}
      .
    </span>
  );
}

const forkBranchUnderCritical = (chain: Chain) => chain.branchTcr != null && chain.branchTcr < chain.ccr;

/** The live price did not refresh, else null. */
export function forkStalePriceStatement(chain: Chain): ReactNode {
  if (!chain.priceStale) return null;
  return (
    <span key="stale">
      The branch&rsquo;s price didn&rsquo;t refresh on this load, so the price shown is its last recorded value. It
      updates when someone acts on the branch and can lag on a quiet one.
    </span>
  );
}

/** The position page's notice; nothing where nothing is to be said. */
export function LiquityForkPositionNotice({
  protocol,
  v,
  chain,
  shutdown,
  surplus,
}: {
  protocol: Chain["protocol"];
  v: LiquityTroveView;
  /** The live read, on an open Trove. */
  chain: Chain | null;
  shutdown: BranchShutdownState | null;
  /** What a liquidation left in the surplus pool, on a liquidated Trove. */
  surplus: LiquityTroveSurplus | null;
}) {
  const registry = useReceiptRegistry();
  const live = chain && !chain.chainStale ? chain : null;
  // A shut-down branch takes no borrowing and no queued redemption, so its
  // record stands alone.
  const waiting = surplus != null && surplus.claimable > 0;
  const said = waiting
    ? [<SurplusBullet key="surplus" surplus={surplus} symbol={v.collateralType} />]
    : shutdown
      ? [
          <ShutdownBullet
            key="shutdown"
            protocol={protocol}
            state={shutdown}
            symbol={v.collateralType}
            debtSymbol={FORK_DEBT_SYMBOL[protocol] ?? ""}
            coll={live?.entireColl ?? v.collateral}
            debt={live?.entireDebt ?? v.debt}
          />,
        ]
      : live
        ? [
            forkDormantStatement(live),
            forkBranchUnderCritical(live) ? forkBranchRatioStatement(live) : null,
            forkStalePriceStatement(live),
          ].filter(Boolean)
        : [];
  if (said.length === 0) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <div
        className="notice-caution flex items-start gap-2 p-3 text-sm leading-relaxed text-caution-700 dark:text-caution-400"
        data-fork-position-notice=""
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          {said.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      </div>
    </ProvReceiptsScope>
  );
}
