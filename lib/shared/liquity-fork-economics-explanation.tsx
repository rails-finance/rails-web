// The Lifetime flows' redemption outcome and Learn more for the Liquity V2 forks
// (Asymmetry, Ebisu, Basedollar), by name and debt symbol.

import { FAMILY_NOTES } from "@/lib/liquity/family-notes";
import type { ReactNode } from "react";
import type { LearnMoreContent, LearnMoreLink } from "@/components/shared/learn-more-modal";
import type { ChainTruthTowerData } from "@/lib/shared/chain-truth-economics";
import { formatExact } from "@/lib/utils/format";
import { formatUsdValue } from "@/components/shared/economics-chart-primitives";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { forkLiquidationReserve } from "@/lib/shared/liquity-fork-ops";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { liquityShutdownConcept } from "@/lib/shared/learn-more-content";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";

export interface LiquityForkEconomicsParams {
  /** Display name ("Asymmetry" | "Ebisu" | "Base Dollar"). */
  name: string;
  /** The fork's stablecoin symbol ("USDaf" | "ebUSD" | "BD"). */
  debtSymbol: string;
  /** Live-verified docs/site link(s) for the FAQ — question-level where the
   *  fork's docs were read (Ebisu, Asymmetry, 2026-09-28), else the single
   *  general link. */
  docsLinks?: LearnMoreLink[];
  /** The branch's shutdown (ui-jobs 612): interest stopped and standard
   *  redemptions skip the branch, so the panel's present-tense lines change. */
  shutdown?: BranchShutdownState | null;
}

/** The trove's redemptions as Liquity V2 states them: the debt they cleared at
 *  $1 face against the collateral taken from the trove, valued at the price each
 *  Redemption log emitted, and again at today's branch price. Set by each
 *  fork's economics only when the lifetime flows reconcile. */
export interface LiquityForkRedemptionOutcome {
  debtCleared: number;
  collTaken: number;
  /** Σ collateral taken × the price its redemption emitted; null when a
   *  redemption's price did not load, so no partial sum poses as the total. */
  collValueAtRedemption: number | null;
  /** The branch's price on this load; null when unpriced. */
  currentPrice: number | null;
}

export type LiquityForkTowerData = ChainTruthTowerData & { redemptionOutcome?: LiquityForkRedemptionOutcome };

const signedUsd = (n: number): string => `${n >= 0 ? "+" : "−"}${formatUsdValue(Math.abs(n))}`;

/** The redemption net outcome, a bullet of the Lifetime flows Explanation's
 *  Totals — the fork mirror of Liquity V2's `liquityRedemptionOutcome`: the net at each
 *  redemption's own price and, with a price on this load, at today's. */
export function liquityForkRedemptionOutcome(
  data: LiquityForkTowerData,
  { name, debtSymbol }: LiquityForkEconomicsParams,
): ReactNode {
  const o = data.redemptionOutcome;
  if (!o || o.collValueAtRedemption == null) return undefined;
  const atRedemption = o.debtCleared - o.collValueAtRedemption;
  const realizedProv: Provenance = {
    kind: "derived",
    words: FAMILY_NOTES.redemptionsNet,
    summary: `Redemption net outcome. The ${debtSymbol} debt that redemptions cleared, counted at $1 each, minus the dollar value of the collateral taken from the trove at the price ${name}'s branch emitted in each Redemption log.`,
    via: "added up across the trove's redemptions",
    formula: "debt cleared − collateral value at redemption",
    inputs: [
      { label: "debt cleared", value: formatExact(o.debtCleared), kind: "derived", note: "Σ redemption debt changes" },
      {
        label: "collateral value at redemption",
        value: formatExact(o.collValueAtRedemption),
        kind: "derived",
        note: "Σ collateral taken × price at each redemption",
        pclass: "oracle",
      },
    ],
  };
  const today = o.currentPrice != null ? o.debtCleared - o.collTaken * o.currentPrice : null;
  const todayProv: Provenance | null =
    o.currentPrice != null
      ? {
          kind: "derived",
          words: FAMILY_NOTES.redemptionsNetNow,
          summary: `Redemption net outcome at the latest block's price. The ${debtSymbol} debt that redemptions cleared, counted at $1 each, minus the collateral taken from the trove valued at the branch's price at the latest block.`,
          via: "added up across the trove's redemptions",
          formula: "debt cleared − collateral taken × current price",
          inputs: [
            {
              label: "debt cleared",
              value: formatExact(o.debtCleared),
              kind: "derived",
              note: "Σ redemption debt changes",
            },
            {
              label: "collateral taken",
              value: formatExact(o.collTaken),
              kind: "derived",
              note: "Σ collateral sent to redeemers",
            },
            {
              label: "current price",
              value: formatExact(o.currentPrice),
              kind: "chain-derived",
              pclass: "oracle",
              note: "the branch's own PriceFeed on this load",
            },
          ],
        }
      : null;
  return (
    // A bullet of the Lifetime flows Explanation's Totals.
    <li className="flex items-start gap-2" data-anatomy="F13·liquity" data-flows-outcome="">
      <span aria-hidden className="select-none">
        •
      </span>
      <span className="min-w-0">
        Redemptions:{" "}
        <Prov info={realizedProv} value={formatExact(atRedemption)}>
          <span className="font-medium tabular-nums">{signedUsd(atRedemption)}</span>
        </Prov>{" "}
        at the time
        {today != null && todayProv && (
          <>
            ,{" "}
            <Prov info={todayProv} value={formatExact(today)}>
              <span className="font-medium tabular-nums">{signedUsd(today)}</span>
            </Prov>{" "}
            at the latest block&apos;s price
          </>
        )}
        .
      </span>
    </li>
  );
}

/** The Lifetime flows' Learn more for a Liquity V2 fork. */
export function liquityForkEconomicsContent({
  name,
  debtSymbol,
  docsLinks,
}: LiquityForkEconomicsParams): LearnMoreContent {
  const terms = liquityFamilyTerms(name);
  const reserve = forkLiquidationReserve(name);
  return {
    title: "About the lifetime flows",
    intro: `The bars add up every event ${name} has recorded for this Trove, in dollars, and the line under them draws what it held and owed at the end of each day.`,
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, plus what it took in from liquidated Troves, less withdrawn, taken by redemptions and liquidated, each at the branch's price when it happened, plus the change in that price since (Market move), is what the Trove holds.",
      `Debt: borrowed, plus the interest, ${terms.upfrontFeeText}, batch management fees and debt from liquidated Troves, less repaid, redeemed and liquidated, is what the Trove owes, with each ${debtSymbol} at its $1 face.`,
      "The borrower's net outcome from redemptions is the debt they cleared less the collateral taken from the Trove, at the price each redemption recorded and again at the latest block's.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Interest",
        text: `each Trove carries its own annual rate, set by the borrower or a ${terms.delegate} they delegate to, and it accrues continuously into the debt. Each event records the debt after it, so the interest to that event is exact; in a batch it is split into interest and the batch's fee by their two rates.`,
      },
      {
        bold: "Redemptions",
        text: `${debtSymbol} holders can redeem at $1 face against the branch's lowest-rate Troves first. This helps hold the peg. A Trove redeemed below the minimum debt is ${terms.dormantText}: it still holds its collateral and owes its debt.`,
      },
      {
        bold: "Prices",
        text: "no daily price is recorded for the branch, so between the Trove's events its collateral keeps the price of its latest event.",
      },
      ...(reserve
        ? [
            {
              bold: "Liquidation reserve",
              text: `${reserve} is set aside when a Trove opens and refunded when its owner closes it. It is no part of the collateral.`,
            },
          ]
        : []),
      liquityShutdownConcept(terms, "flows"),
    ],
    links: docsLinks && docsLinks.length > 0 ? docsLinks : undefined,
  };
}
