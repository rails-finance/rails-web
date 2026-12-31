"use client";

// Plain-language, data-driven explanation of a Basedollar Trove — a
// subject-first status lead over a short bulleted enumeration (the position form
// of the explanation-copy charter): composition and the live-vs-recorded caveat
// lead, then one bullet each for the interest split, redistribution gains, the
// collateral ratio against the branch minimum, the drop to the liquidation
// price, the redemption-queue position, and the branch as a whole. Every figure
// is the same chain-state values shown (and <Prov>-traced) on the cards around it —
// this panel only narrates it; a figure is bold only where it also sits on the
// position card's stat chrome.
//
// Register: the panel says what a figure MEANS, never how it was read (the
// receipt owns that). The one caveat it keeps is the misleading-figure kind, in
// plain words: a figure that includes pending interest, a price that didn't
// refresh this load.

import { priceFallText } from "@/lib/shared/price-fall";
import { heldUsd, printedUsd } from "@/lib/shared/holder-usd-receipt";
import { formatUsdValue } from "@/lib/utils/format";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { SurplusBullet } from "@/components/protocol/liquity-family/surplus-bullet";
import type { LiquityTroveSurplus } from "@/components/protocol/liquity-family/types";
// The position card's own formatter for this figure, so a $1.18 line reads
// $1.18 in both places.
import { formatLiquidationPrice } from "@/lib/utils/liquidation-utils";
import {
  FORK_DEBT_SYMBOL,
  forkLiveScaling,
  forkLiveVocab,
  forkReadBy,
} from "@/lib/shared/liquity-fork-live-provenance";
import { Prov } from "@/components/shared/provenance";
import { forkAmount, forkCollAmount } from "@/lib/shared/liquity-fork-ops";
import type { LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";
import { H, ProseExplainer } from "@/lib/shared/explainer-prose";
import { AmountText } from "@/components/shared/amount-text";
import { fmtLtv, liquityFamilyTerms } from "@/lib/liquity/ltv";
import { liquidatesAfterShutdown, type BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import {
  forkBranchRatioStatement,
  forkDormantStatement,
  forkStalePriceStatement,
} from "@/components/protocol/liquity-fork/liquity-fork-position-notice";
import { ShutdownBullet } from "@/components/protocol/liquity-family/shutdown-bullet";
import { printCount } from "@/lib/shared/plural";

/** Past-tense narration for a closed or liquidated fork Trove — the card's own
 *  terminal figures (the recorded peaks), with the ending mechanism derived
 *  from the life's last event. On these forks the attribution is exact: every
 *  closed life ends with the owner's own closeTrove (redemption cannot close a
 *  V2-family Trove — it leaves a zombie), and every liquidated life ends with
 *  the liquidation that seized it. */
export function LiquityForkClosedExplanation({
  protocol,
  status,
  collateralSymbol,
  debtSymbol,
  peakCollateral,
  peakDebt,
  seizure,
  surplus,
  redist,
}: {
  /** The deployment, whose docs' terms the bullets take. */
  protocol: string;
  status: "closed" | "liquidated";
  collateralSymbol: string;
  debtSymbol: string;
  /** Highest recorded balances over the life (display units) — the card's
   *  headline figures; each its own lifetime maximum. */
  peakCollateral: number;
  peakDebt: number;
  /** The final liquidation's last recorded balances (the seizure legs) —
   *  from the life's own liquidate event; null while the timeline streams.
   *  `surplus` is the Liquidation log's collateral surplus, which came back
   *  to the owner and is not part of what was taken. */
  seizure?: { coll: number; debt: number; surplus?: number } | null;
  /** Redistributions from liquidated Troves this life received, over its
   *  whole history; absent when the history is not all loaded. */
  redist?: ForkRedistTally | null;
  /** The liquidation's collateral surplus, read at the head. */
  surplus?: LiquityTroveSurplus | null;
}) {
  const liquidated = status === "liquidated";
  const terms = liquityFamilyTerms(protocol);

  const lead = liquidated ? (
    <>
      This Trove life <H>ended in liquidation</H>. No balances remain on it.
    </>
  ) : (
    <>
      This Trove life <H>was closed by its owner</H>. No balances remain on it.
    </>
  );

  const bullets: React.ReactNode[] = [];
  if (liquidated) {
    bullets.push(
      <span key="seized">
        {seizure ? (
          <>
            The liquidation cleared the <AmountText value={seizure.debt} /> {debtSymbol} it still owed and took{" "}
            {forkCollAmount(seizure.coll - (seizure.surplus ?? 0))} {collateralSymbol} of its collateral
            {/* With the head read, the surplus bullet below states the
                leftover and where it went. */}
            {seizure.surplus && !surplus ? (
              <>
                {" "}
                (the other {forkCollAmount(seizure.surplus)} {collateralSymbol} went to the surplus pool for the owner)
              </>
            ) : null}{" "}
            —{" "}
          </>
        ) : (
          <>The liquidation seized the Trove&rsquo;s remaining collateral and cleared its remaining debt, </>
        )}
        {terms.ltv
          ? `the branch liquidates a Trove whose LTV rises above its ${terms.limitText}`
          : `the branch liquidates a Trove whose ${terms.ratioText} falls below its ${terms.limitText}`}
        , in one whole-Trove seizure.
      </span>,
    );
    if (surplus) bullets.push(<SurplusBullet key="surplus" surplus={surplus} symbol={collateralSymbol} />);
  } else {
    bullets.push(
      <span key="owner">
        The owner repaid the {debtSymbol} debt and withdrew the {collateralSymbol} collateral, ending the life by their
        own transaction; the Trove&rsquo;s NFT was burned at close.
      </span>,
    );
  }
  const redistBullet = redistTallyBullet(redist, collateralSymbol, debtSymbol);
  if (redistBullet) bullets.push(redistBullet);
  if (peakCollateral > 0 || peakDebt > 0) {
    bullets.push(
      <span key="peaks">
        At its height it held{" "}
        <H>
          <AmountText value={peakCollateral} /> {collateralSymbol}
        </H>{" "}
        against{" "}
        <H>
          <AmountText value={peakDebt} /> {debtSymbol}
        </H>{" "}
        of debt: the peak balances in its record.
      </span>,
    );
  }
  bullets.push(
    <span key="record">
      The timeline below is the life&rsquo;s complete record: every balance the branch&rsquo;s TroveManager emitted for
      this Trove, from its opening to this ending.
    </span>,
  );

  return <ProseExplainer paragraph={lead} items={bullets} />;
}

/** Redistributions a Trove received from liquidated Troves on its branch. */
export interface ForkRedistTally {
  count: number;
  debt: number;
  coll: number;
}

function redistTallyBullet(
  t: ForkRedistTally | null | undefined,
  collateralSymbol: string,
  debtSymbol: string,
): React.ReactNode {
  if (!t || t.count === 0) return null;
  return (
    <span key="redist-received">
      Received redistributions: <H>{printCount(t.count)}</H>. Liquidations on the branch passed it {forkAmount(t.debt)}{" "}
      {debtSymbol} of debt and {forkCollAmount(t.coll)} {collateralSymbol} of collateral in all, each added at the
      Trove&rsquo;s next event after the liquidation (marked &ldquo;From a liquidation&rdquo; on those rows below).
    </span>
  );
}

export function LiquityForkPositionExplanation({
  chain,
  isBatched = false,
  redist,
  shutdown = null,
}: {
  /** The branch's shutdown (ui-jobs 612): its bullet leads, and the bullets on
   *  borrowing, liquidation, the queue, the branch ratio and accrual go. */
  shutdown?: BranchShutdownState | null;
  /** Redistributions received over the whole history, where it is loaded. */
  redist?: ForkRedistTally | null;
  chain: LiquityForkTroveChainResponse;
  /** The Trove is delegated to an interest-batch manager (the indexed flag —
   *  membership only changes via the Trove's own operations, so it is exact).
   *  getLatestTroveData serves the BATCH's rate for a member, so the rate
   *  bullet must attribute it to the manager, not the owner. */
  isBatched?: boolean;
}) {
  if (chain.chainStale || (chain.status !== "active" && chain.status !== "zombie")) return null;
  const debtSymbol = FORK_DEBT_SYMBOL[chain.protocol] ?? "debt";
  const terms = liquityFamilyTerms(chain.protocol);
  // The card's receipts, one per figure (the shared fork vocabulary).
  const vocab = forkLiveVocab(chain.protocol, forkReadBy(chain));
  const sym = chain.symbol;
  const rateProv = vocab.liveRateProv(sym, isBatched, forkLiveScaling(chain, sym, debtSymbol).rate);
  const hasDebt = chain.entireDebt > 0;
  const fall = chain.liqPriceUsd != null ? priceFallText(chain.priceUsd, chain.liqPriceUsd) : null;

  // The status lead — composition, subject-first, one sentence, two figures,
  // ending in a period (charter §4); the live-vs-recorded caveat (the entire
  // figures carry pending gains and interest, so a reader comparing them to a
  // last-emitted number needs the warning) rides as the first bullet.
  const shut = shutdown;
  // The pool emptied under the Trove: its collateral's worth is not stated.
  const poolEmptied =
    shut != null && (shut.record?.withdrawal != null || (chain.branchColl ?? Infinity) < chain.entireColl);
  // A record's bullet states the Trove's two figures, so it stands in for the lead.
  const lead = shut?.record ? null : hasDebt ? (
    <>
      This Trove holds{" "}
      <H>
        <AmountText value={chain.entireColl} /> {chain.symbol}
      </H>{" "}
      against{" "}
      <H>
        <AmountText value={chain.entireDebt} /> {debtSymbol}
      </H>{" "}
      of debt.
    </>
  ) : (
    <>
      This Trove holds{" "}
      <H>
        <AmountText value={chain.entireColl} /> {chain.symbol}
      </H>{" "}
      and carries no debt.
    </>
  );

  const bullets: React.ReactNode[] = [];

  if (shut) {
    bullets.push(
      <ShutdownBullet
        key="shutdown"
        protocol={chain.protocol}
        state={shut}
        symbol={sym}
        debtSymbol={debtSymbol}
        coll={chain.entireColl}
        debt={chain.entireDebt}
      />,
    );
  }

  if (chain.priceUsd != null && !poolEmptied) {
    bullets.push(
      <span key="worth">
        At the branch&rsquo;s price, that collateral is worth{" "}
        <Prov
          info={vocab.forkUsdProv("Collateral", sym, {
            amount: chain.entireColl,
            price: chain.priceUsd,
            stale: chain.priceStale,
          })}
        >
          <H>
            {formatUsdValue(printedUsd(heldUsd(chain.entireColl, chain.priceUsd), chain.entireColl * chain.priceUsd))}
          </H>
        </Prov>
        .
      </span>,
    );
  }
  // Interest stops at a shutdown, so the live-accrual caveat goes with it.
  if (!shut)
    bullets.push(
      <span key="pending-caveat">
        {hasDebt
          ? "The figures above include pending redistribution gains and interest built up since the Trove's last change, up to the latest block. The debt keeps growing at the Trove's rate while it is open."
          : "That collateral figure includes any pending redistribution gains."}
      </span>,
    );

  if (hasDebt && chain.accruedInterest > 0.01) {
    // A zombie sits outside the redemption queue — its own bullet below narrates
    // that; asserting queue placement here would contradict it on the same pane.
    // A batched Trove accrues at the rate its manager sets for every member.
    bullets.push(
      isBatched ? (
        <span key="interest">
          Of that debt, <AmountText value={chain.accruedInterest} /> {debtSymbol} is interest built up at its
          batch&rsquo;s{" "}
          <Prov info={rateProv}>
            <H>{chain.annualInterestRatePct.toFixed(2)}%</H>
          </Prov>{" "}
          annual rate: the rate its {terms.delegate} sets for every member.
          {chain.accruedBatchManagementFee > 0 && (
            <>
              {" "}
              Another <AmountText value={chain.accruedBatchManagementFee} /> {debtSymbol} is the {terms.delegate}
              &rsquo;s management fee built up over the same time, also part of the debt.
            </>
          )}
          {chain.status !== "zombie" && !shut && (
            <> The {terms.delegate}&rsquo;s rate also sets the batch&rsquo;s place in the redemption queue.</>
          )}
        </span>
      ) : (
        <span key="interest">
          Of that debt, <AmountText value={chain.accruedInterest} /> {debtSymbol} is interest built up at the
          Trove&rsquo;s own{" "}
          <Prov info={rateProv}>
            <H>{chain.annualInterestRatePct.toFixed(2)}%</H>
          </Prov>{" "}
          annual rate.
          {chain.status !== "zombie" && !shut && <> A higher rate also buys a later place in the redemption queue.</>}
        </span>
      ),
    );
  }
  const redistBullet = redistTallyBullet(redist, chain.symbol, debtSymbol);
  if (redistBullet) bullets.push(redistBullet);
  if (chain.redistCollGain > 0 || chain.redistDebtGain > 0.01) {
    bullets.push(
      <span key="redist">
        It has picked up redistribution from liquidated neighbours: <AmountText value={chain.redistCollGain} />{" "}
        {chain.symbol} of collateral and <AmountText value={chain.redistDebtGain} /> {debtSymbol} of debt, pending until
        the next change.
      </span>,
    );
  }

  // A shut-down branch: no borrowing room, queue place or branch ratio, and no
  // liquidation line where the pools were emptied.
  if (shut && !liquidatesAfterShutdown(shut)) return <ProseExplainer paragraph={lead} items={bullets} />;

  if (hasDebt && chain.icr != null) {
    bullets.push(
      terms.ltv ? (
        <span key="icr">
          LTV{" "}
          <Prov info={vocab.contractIcrProv(sym, chain.icr * 100)}>
            <H>{(100 / chain.icr).toFixed(1)}%</H>
          </Prov>
          , against the branch&rsquo;s <H>{fmtLtv(100 / chain.mcr, 2)}</H> Max LTV. Above it, anyone can liquidate the
          Trove.
        </span>
      ) : (
        <span key="icr">
          {terms.ratio}{" "}
          <Prov info={vocab.contractIcrProv(sym, chain.icr * 100)}>
            <H>{(chain.icr * 100).toFixed(1)}%</H>
          </Prov>
          , against the branch&rsquo;s <H>{(chain.mcr * 100).toFixed(0)}%</H> {terms.limitText}. Below it, anyone can
          liquidate the Trove.
        </span>
      ),
    );
    if (fall != null && chain.liqPriceUsd != null) {
      bullets.push(
        <span key="drop">
          {chain.symbol} can fall <H>{fall}</H> (to{" "}
          <Prov
            info={vocab.liqPriceProv(sym, { debt: chain.entireDebt, coll: chain.entireColl, mcrPct: chain.mcr * 100 })}
          >
            <H>{formatLiquidationPrice(chain.liqPriceUsd)}</H>
          </Prov>
          ) before liquidation begins.
        </span>,
      );
    }
    if (chain.priceUsd != null && !shut) {
      // Borrowing headroom to the branch minimum — the risk row's own formula
      // (coll × price ÷ MCR − debt), so the figures twin.
      const headroom = Math.max(0, (chain.entireColl * chain.priceUsd) / chain.mcr - chain.entireDebt);
      if (headroom > 0) {
        bullets.push(
          <span key="headroom">
            About{" "}
            <H>
              <AmountText value={headroom} format="compact" />
            </H>{" "}
            {debtSymbol} more could be borrowed before the Trove reaches the{" "}
            {terms.ltv ? fmtLtv(100 / chain.mcr, 2) : `${(chain.mcr * 100).toFixed(0)}%`} {terms.limitText}.
          </span>,
        );
      }
    }
  }

  if (shut) return <ProseExplainer paragraph={lead} items={bullets} />;

  if (chain.status === "zombie") {
    bullets.push(forkDormantStatement(chain));
  } else if (hasDebt && chain.debtInFront != null && chain.debtInFront < 0.01 && !chain.trovesAhead) {
    bullets.push(
      <span key="queue">
        No other debt on the branch sits at the same or a lower interest rate: this Trove has the lowest rate on the
        branch now, so it is next in line when {debtSymbol} holders redeem at $1 face.
      </span>,
    );
  } else if (hasDebt && chain.debtInFront != null) {
    bullets.push(
      <span key="queue">
        <Prov {...figureReceipt(vocab.debtInFrontProv(sym), chain.debtInFront)}>
          <AmountText value={chain.debtInFront} />
        </Prov>{" "}
        {debtSymbol} of this branch&rsquo;s debt sits at the same or lower interest rate, redeemed before this Trove
        when {debtSymbol} holders redeem at $1 face.
      </span>,
    );
  } else if (hasDebt && chain.status === "active") {
    bullets.push(<span key="queue">The debt redeemed before this Trove was not read.</span>);
  }

  if (chain.branchTcr != null) {
    bullets.push(forkBranchRatioStatement(chain));
  } else if (chain.branchDebt != null && chain.branchDebt < 1) {
    // A wound-down branch keeps dust in its aggregate interest bookkeeping, so
    // a ratio over it would read in the quintillions — the lane declines to
    // state one; the fact worth stating is the emptiness itself.
    bullets.push(
      <span key="branch">
        The {chain.symbol} branch as a whole carries no {debtSymbol} debt at present, so it has no{" "}
        {terms.ltv ? "TCR" : "branch-level collateral ratio"} to state.
      </span>,
    );
  }

  const stale = forkStalePriceStatement(chain);
  if (stale) bullets.push(stale);

  return <ProseExplainer paragraph={lead} items={bullets} />;
}
