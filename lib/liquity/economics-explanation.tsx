// What a Liquity V2 Trove's redemptions came to, a line of the text under its
// summary, from the replay's figures (lib/liquity/economics.ts).

import { FAMILY_NOTES } from "@/lib/liquity/family-notes";
import type { ReactNode } from "react";
import type { TroveEconomics as TroveEconomicsType } from "@/types/api/trove";
import { formatUsdValue } from "@/components/shared/economics-chart-primitives";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { DecimalSum } from "@/lib/utils/format";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { priceOperand } from "@/lib/shared/price-operand";
import type { TroveLifeDigits } from "@/lib/liquity-v2/life-digits";

/** Liquity V2's refundable gas deposit, held apart from the collateral. */
export const LIQUIDATION_RESERVE_ETH = 0.0375;

/** The redemption net outcome, a bullet of the Lifetime flows Explanation's
 *  Totals: realised P/L at each redemption's price and, when a live price is
 *  known, the same debt cleared against the lost collateral repriced today.
 *  Both figures carry their receipts. */
export function liquityRedemptionOutcome(
  economics: TroveEconomicsType & { digits?: TroveLifeDigits },
  currentPrice?: number,
  /** The branch is shut down: `currentPrice` is the price its contracts take. */
  shutDown = false,
): ReactNode {
  const { redemption } = economics;
  if (!redemption) return undefined;
  const { digits } = economics;
  /** A sum as an input: the logs' digits, else the number, its note saying so. */
  const sum = (n: number, held: DecimalSum | undefined, note: string) => priceOperand(n, held?.digits, { note });
  const realizedPLProv: Provenance = {
    kind: "derived",
    words: FAMILY_NOTES.redemptionsNet,
    summary:
      "Redemption net outcome — the BOLD debt that redemptions cleared, counted at $1 each, minus the dollar value of the collateral taken from the Trove at Liquity's price for the block of each redemption.",
    via: "added up across the trove's redemptions",
    formula: "debt cleared − collateral value at redemption",
    inputs: [
      {
        label: "debt cleared",
        ...sum(redemption.totalDebtCleared, digits?.redeemed, "Σ redemption debt changes"),
        kind: "derived",
      },
      {
        label: "collateral value at redemption",
        ...sum(redemption.totalCollateralValueAtRedemption, undefined, "Σ collateral lost × price at each redemption"),
        kind: "derived",
        pclass: "oracle",
      },
    ],
  };
  const opportunityPL = currentPrice
    ? redemption.totalDebtCleared - redemption.totalCollateralLost * currentPrice
    : null;
  const opportunityPLProv: Provenance | null = currentPrice
    ? {
        kind: "derived",
        words: FAMILY_NOTES.redemptionsNetNow,
        summary: `Redemption net outcome at ${shutDown ? "the contract's price now" : "the latest block's price"} — the BOLD debt that redemptions cleared, counted at $1 each, minus the collateral taken from the Trove valued at ${shutDown ? "the price the shut-down branch's contracts take, which can differ from the market's" : "Liquity's price at the latest block"}.`,
        via: "added up across the trove's redemptions",
        formula: "debt cleared − collateral lost × current price",
        inputs: [
          {
            label: "debt cleared",
            ...sum(redemption.totalDebtCleared, digits?.redeemed, "Σ redemption debt changes"),
            kind: "derived",
          },
          {
            label: "collateral lost",
            ...sum(redemption.totalCollateralLost, digits?.redeemedColl, "Σ collateral sent to redeemers"),
            kind: "derived",
          },
          {
            label: "current price",
            ...priceOperand(currentPrice, null, {
              note: shutDown
                ? "the price the shut-down branch's PriceFeed gives a liquidation, read with this page"
                : "Chainlink's on-chain price feeds (and, for staked ETH, the token's exchange rate) at the latest block, combined by the rules in Liquity's PriceFeed contract",
            }),
            kind: "chain-derived",
            pclass: "oracle",
          },
        ],
      }
    : null;
  const signed = (n: number) => `${n >= 0 ? "+" : "−"}${formatUsdValue(Math.abs(n))}`;
  return (
    // A bullet of the Lifetime flows Explanation's Totals.
    <li className="flex items-start gap-2" data-anatomy="F13·liquity" data-flows-outcome="">
      <span aria-hidden className="select-none">
        •
      </span>
      <span className="min-w-0">
        Redemptions, net to the borrower:{" "}
        <Prov {...figureReceipt(realizedPLProv, redemption.realizedPL)}>
          <span className="font-medium tabular-nums">{signed(redemption.realizedPL)}</span>
        </Prov>{" "}
        at the time
        {opportunityPL !== null && opportunityPLProv && (
          <>
            ,{" "}
            <Prov {...figureReceipt(opportunityPLProv, opportunityPL)}>
              <span className="font-medium tabular-nums">{signed(opportunityPL)}</span>
            </Prov>{" "}
            at {shutDown ? "the contract's price now" : "the latest block's price"}
          </>
        )}
        .
      </span>
    </li>
  );
}
