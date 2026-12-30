"use client";

// What a reader of a Liquity V1 Trove is warned of: a Trove the chain has
// closed and the index has open, Recovery Mode, a Trove that can be liquidated
// now or once the system's ratio rises over its own, redistribution not yet
// recorded, and ETH an ending left waiting for its owner, or may have where
// that is not read. The words are content/liquity-v1/event-prose.yaml's
// `position_words`.

import { RevealTip } from "@/components/shared/reveal-tip";
import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { LearnMoreWords } from "@/components/shared/learn-more-modal";
import { Prov } from "@/components/shared/provenance";
import { redistributionWaiting } from "@/components/protocol/liquity-family/redistribution-waiting";
import { PastLineMore } from "@/components/shared/position-page/past-line-more";
import { PositionNoticeBox } from "@/components/protocol/liquity-family/position-notice-box";
import { pct } from "@/components/shared/ratio-bar";
import type { LiquityV1PositionChainResponse } from "@/lib/api/fetch-liquity-v1-position";
import { LIQUITY_V1_COLL_COMPENSATION, LIQUITY_V1_RESERVE } from "@/lib/liquity-v1/event-figures";
import { recoveryRatioProv, surplusClaimableProv, surplusUsdProv } from "@/lib/liquity-v1/event-provenance";
import { liquityV1Modal, positionText, positionWords } from "@/lib/liquity-v1/event-templates";
import { positionNodes } from "@/lib/liquity-v1/position-nodes";
import { entireCollateralProv, entireDebtProv, icrProv, totalRatioProv } from "@/lib/liquity-v1/position-provenance";
import type { LiquityV1SurplusUnread } from "@/lib/liquity-v1/surplus-unread";
import type { LiquityV1Surplus } from "@/lib/liquity-v1/use-event-read";
import { H } from "@/lib/shared/explainer-prose";
import { shownUsd } from "@/lib/shared/holder-usd-receipt";
import { formatUsdValue } from "@/lib/utils/format";
import { liquidationNext, liquidationPct, sayKey } from "@/lib/shared/liquidation-next";
import { serverReadOf, stampServerRead } from "@/lib/shared/server-head-read";

type Chain = LiquityV1PositionChainResponse;

/** The index has the Trove open and the chain does not. */
function supersededStatements(chain: Chain): ReactNode[] {
  const said =
    chain.troveStatus === "closedByOwner"
      ? positionNodes("superseded_owner")
      : chain.troveStatus === "closedByRedemption"
        ? positionNodes("superseded_redeemed")
        : chain.troveStatus === "closedByLiquidation"
          ? positionNodes("superseded_liquidated")
          : positionNodes("superseded_none");
  return [
    <>
      {said} {positionNodes("superseded_lag")} {positionNodes("superseded_joins")}
    </>,
  ];
}

/** An active Trove's: Recovery Mode while it is on, and what opens the Trove
 *  to liquidation. Under the 110% minimum anyone can liquidate it. In Recovery
 *  Mode so can a Trove at or over the minimum and under the total ratio, where
 *  the Stability Pool covers its debt (TroveManager `_liquidateRecoveryMode`);
 *  a Trove from the total ratio up to 150% joins it if other Troves' activity
 *  lifts the total over its own. */
function riskStatements(chain: Chain): ReactNode[] {
  const said: ReactNode[] = [];
  const by = serverReadOf(chain);
  const { icr, mcr, ccr, tcr, recoveryMode } = chain;
  const recovery = recoveryMode && tcr > 0;
  const band = recovery && icr != null && icr >= mcr && icr < tcr;
  const past = chain.debt > 0 && icr != null && (icr < mcr || band);
  const modal = liquityV1Modal("liquidation");
  if (recovery)
    said.push(
      <>
        {positionNodes("recovery_on", {
          tcr: (
            <Prov info={stampServerRead(totalRatioProv(), by)}>
              <H>{pct(tcr)}</H>
            </Prov>
          ),
          ccr: <Prov info={recoveryRatioProv()}>{`${Math.round(ccr * 100)}%`}</Prov>,
        })}
        {/* Past the line, the next sentence's Learn more explains it. */}
        {!past && (
          <>
            {" "}
            <LearnMoreWords content={modal} inNotice />
          </>
        )}
      </>,
    );
  if (chain.debt <= 0 || icr == null) return said;
  if (past) {
    const next = liquidationNext({
      who: "anyone",
      repay: "all",
      // In the band the Trove gives up collateral worth its debt times the
      // 110% minimum; under it the liquidator's reward is the fixed one.
      bonus: band ? { kind: "figure", value: mcr - 1 } : null,
      pause: { state: "none" },
    });
    const pastLine = [
      positionWords(sayKey(next.key, ["next_anyone_all", "next_anyone_all_figure"]), {
        reserve: `${LIQUITY_V1_RESERVE.toLocaleString("en-US")} LUSD`,
        coll_comp: liquidationPct(LIQUITY_V1_COLL_COMPENSATION),
        bonus: next.vars.bonus,
      }),
      positionWords("pause_none"),
    ].join(" ");
    said.push(
      <>
        {positionNodes(band ? "liquidatable_recovery" : "liquidatable")}{" "}
        <PastLineMore
          text={pastLine}
          also={{
            stepsHeading: modal.stepsHeading,
            // The last step is the liquidator's reward, which the rules under 110% state.
            steps: band ? modal.steps : modal.steps?.slice(0, -1),
            links: modal.links,
            ...(recovery ? { detailsHeading: modal.detailsHeading, details: modal.details } : {}),
          }}
        />
      </>,
    );
  } else if (recovery && icr < ccr)
    said.push(
      positionNodes("recovery_tcr_route", {
        icr: (
          <Prov info={stampServerRead(icrProv({ ...chain, stale: chain.priceStale }), by)}>
            <H>{(icr * 100).toFixed(1)}%</H>
          </Prov>
        ),
      }),
    );
  return said;
}

/** The position page's notice; nothing where nothing is to be said. */
export function LiquityV1PositionNotice({
  chain,
  surplus,
  surplusUnread = null,
  priceUsd,
}: {
  /** The live read, on an open life. */
  chain: Chain | null;
  /** What the life's ending left in the surplus pool. */
  surplus: LiquityV1Surplus | null;
  /** What it may have left, where that read failed. */
  surplusUnread?: LiquityV1SurplusUnread | null;
  /** The PriceFeed price now, for the surplus's dollar value. */
  priceUsd: number | null;
}) {
  const said =
    surplus != null && surplus.claimable > 0
      ? [
          positionNodes("surplus_waiting", {
            surplus: (
              <>
                <Prov info={surplusClaimableProv(surplus)}>
                  <H>
                    <AmountText value={surplus.claimable} /> ETH
                  </H>
                </Prov>
                {priceUsd != null && priceUsd > 0 && (
                  <>
                    {" "}
                    (
                    <Prov info={surplusUsdProv(surplus.claimable, priceUsd, chain?.priceStale ?? false)}>
                      {formatUsdValue(shownUsd(surplus.claimable, priceUsd))}
                    </Prov>
                    )
                  </>
                )}
              </>
            ),
            // The contract's call stands in the tip (ui-jobs 1199).
            claim_it: (
              <RevealTip
                tip={positionText("surplus_claim_tip")}
                wrap
                focusable
                label={positionText("surplus_claim_name")}
              >
                {positionText("surplus_claim")}
              </RevealTip>
            ),
          }),
        ]
      : surplusUnread
        ? [positionNodes(surplusUnread === "left" ? "surplus_unchecked" : "surplus_unknown")]
        : chain == null || chain.chainStale
          ? []
          : chain.troveStatus === "active"
            ? [
                ...riskStatements(chain),
                ...redistributionWaiting(
                  {
                    amount: chain.pendingEthReward,
                    symbol: "ETH",
                    read: entireCollateralProv(chain.blockNumber, serverReadOf(chain)),
                  },
                  {
                    amount: chain.pendingLusdReward,
                    symbol: "LUSD",
                    read: entireDebtProv(chain.blockNumber, serverReadOf(chain)),
                  },
                ),
              ]
            : supersededStatements(chain);
  return <PositionNoticeBox said={said} />;
}
