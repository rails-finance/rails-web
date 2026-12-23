"use client";

// The flows Explanation of an Aave V4 position: what its lifetime figures
// count and how each is valued, the totals per side, what liquidations took,
// and the gas. The Ethereum page draws it in its Explanation tab and the Base
// page in its Lifetime flows panel.

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import type { useAaveV4LifetimeTotals } from "@/hooks/useAaveV4LifetimeTotals";
import { fmtSignedUsd, fmtUsd } from "@/lib/aave-v4/format";

const fig = (n: number) => <span className="font-semibold text-foreground tabular-nums">{fmtUsd(n).title}</span>;
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const shown = (n: number) => n > 0.01;

/** ", then $A withdrawn and $B liquidated", without the parts that are zero. */
const then = (parts: [number, string][]): ReactNode => {
  const some = parts.filter(([n]) => shown(n));
  return some.map(([n, word], i) => (
    <span key={word}>
      {i === 0 ? ", then " : " and "}
      {fig(n)} {word}
    </span>
  ));
};

export function AaveV4FlowsNote({
  totals: t,
  figures,
  liqNet,
  gasEth,
  peaks,
}: Pick<ReturnType<typeof useAaveV4LifetimeTotals>, "totals" | "figures" | "liqNet"> & {
  /** Null where an event has no gas recorded. */
  gasEth: number | null;
  /** An open position's highest supply and debt, where the page's overview
   *  does not give them. */
  peaks?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <p className="leading-relaxed">
        These figures add up every event on this spoke. What left the position (withdrawals, repayments, liquidations)
        is valued at its price when it left, and what is still held at the latest block&apos;s price. Supplied and
        Borrowed are set so each side balances, so a price change while a token was held shows in them.
        {!figures.draw && <> {capital(figures.line)}.</>}
      </p>
      <ul className="space-y-1.5">
        {figures.draw && (
          <ExplainBullet>
            {t.depositedUsd != null && t.supplyInterestUsd != null ? (
              <>
                {fig(t.depositedUsd)} of collateral supplied over the position&apos;s life
                {shown(t.supplyInterestUsd) && <> and {fig(t.supplyInterestUsd)} earned in interest</>}
              </>
            ) : (
              <>{fig(t.suppliedGrossUsd)} supplied and earned together (the interest has no price at its own block)</>
            )}
            {then([
              [t.withdrawnUsd, "withdrawn"],
              [t.liquidatedCollUsd, "liquidated"],
            ])}
            , leaving {fig(t.inProtocolUsd)} in protocol today.
          </ExplainBullet>
        )}
        {figures.draw && t.hasDebtHistory && (
          <ExplainBullet>
            {t.borrowedUsd != null && t.debtInterestUsd != null ? (
              <>
                {fig(t.borrowedUsd)} borrowed over the position&apos;s life
                {shown(t.debtInterestUsd) && <> and {fig(t.debtInterestUsd)} of interest accrued on it</>}
              </>
            ) : (
              <>{fig(t.borrowedGrossUsd)} borrowed and accrued together (the interest has no price at its own block)</>
            )}
            {then([
              [t.repaidUsd, "repaid"],
              [t.liquidatedDebtUsd, "cleared by liquidation"],
            ])}
            , leaving {fig(t.outstandingUsd)} owed today.
          </ExplainBullet>
        )}
        {figures.draw && liqNet && (
          <ExplainBullet>
            Liquidations took {liqNet.seized} of collateral to clear {liqNet.cleared} of debt:{" "}
            {fig(t.liquidatedCollUsd)} against {fig(t.liquidatedDebtUsd)} at the prices of the day, a net{" "}
            {fmtSignedUsd(liqNet.atTimeUsd).display} to the borrower, the bonus the liquidators kept
            {liqNet.todayUsd != null && (
              <> ({fmtSignedUsd(liqNet.todayUsd).display} at the latest block&apos;s prices)</>
            )}
            .
          </ExplainBullet>
        )}
        {peaks && <ExplainBullet>{peaks}</ExplainBullet>}
        {gasEth !== 0 && (
          <ExplainBullet>
            {gasEth == null ? (
              <>Not every event has its gas recorded, so no total is drawn.</>
            ) : (
              <>A total of {gasEth.toFixed(6)} ETH has been spent on gas fees across these transactions.</>
            )}{" "}
            Each event&apos;s card gives its gas.
          </ExplainBullet>
        )}
      </ul>
    </div>
  );
}
