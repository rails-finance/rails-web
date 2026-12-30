"use client";

// What an Aave V4 position has earned, paid and reached at its highest, as
// content/aave-v4/event-prose.yaml's `position_words` say it, each figure with
// its receipt. Base's Explanation and the Ethereum page say these.

import type { ReactNode } from "react";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { V4_WORDS } from "@/lib/aave-v4/event-templates";
import { fmtTokenAmount, fmtUsd } from "@/lib/aave-v4/format";
import { positionNodes } from "@/lib/aave-v4/position-nodes";
import {
  BORROW_INTEREST_PROV,
  INTEREST_TOKENS_PROVS,
  PEAK_COLL_PROV,
  PEAK_DEBT_PROV,
  SUPPLY_INTEREST_PROV,
} from "@/lib/aave-v4/position-provenance";
import { AAVE_V4_PEAK_WHAT } from "@/lib/aave-v4/price-notes";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import type { AaveSpokeCardInfo, AaveV4InterestPnl } from "@/lib/aave-v4/spoke-cards";
import { aaveV4PeakReceipt } from "@/lib/aave-v4/usd-receipt";
import { H } from "@/lib/shared/explainer-prose";

const usd = (n: number) => fmtUsd(n).display;

function joined(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${V4_WORDS.and} ${names[names.length - 1]}`;
}

/** Asset symbols joined for a sentence ("wstETH, WBTC and USDC"). */
export function joinSymbols(syms: string[]): string {
  return joined(syms.map(aaveV4DisplaySymbol));
}

/** The interest bullet: the card's two interest aggregates (its stat
 *  footnotes, bold) where each is a cent or more, in tokens on a side with a
 *  part of no dollars, with the caveat when part
 *  of the position came through a swap aggregator. */
export function interestBullet(
  pnl: AaveV4InterestPnl | null | undefined,
  receipts: { supply: Provenance; debt: Provenance } = { supply: SUPPLY_INTEREST_PROV, debt: BORROW_INTEREST_PROV },
): ReactNode | null {
  if (!pnl) return null;
  if (pnl.olderLeftOut) return positionNodes("interest_older");
  if (!pnl.assets.length) return pnl.unattributed ? positionNodes("interest_unknown") : null;
  const side = (key: "supply" | "debt"): ReactNode | null => {
    const held = pnl.assets
      .map((a) => ({
        symbol: a.symbol,
        amount: key === "supply" ? a.supplyInterest : a.borrowInterest,
        usd: key === "supply" ? a.supplyInterestUsd : a.borrowInterestUsd,
      }))
      .filter((a) => a.amount > 0);
    const total = held.reduce<number | null>((sum, a) => (sum == null || a.usd == null ? null : sum + a.usd), 0);
    if (total != null && total < 0.01) return null;
    return (
      <H>
        {total != null ? (
          <Prov info={receipts[key]}>{usd(total)}</Prov>
        ) : (
          <Prov info={INTEREST_TOKENS_PROVS[key]}>
            {joined(held.map((a) => `${fmtTokenAmount(a.amount)} ${aaveV4DisplaySymbol(a.symbol)}`))}
          </Prov>
        )}
      </H>
    );
  };
  const earned_usd = side("supply");
  const paid_usd = side("debt");
  const part = pnl.unattributed;
  if (earned_usd && paid_usd)
    return positionNodes(part ? "interest_both_part" : "interest_both", { earned_usd, paid_usd });
  if (paid_usd) return positionNodes(part ? "interest_paid_part" : "interest_paid", { paid_usd });
  if (earned_usd) return positionNodes(part ? "interest_earned_part" : "interest_earned", { earned_usd });
  return null;
}

/** The peaks, where a peak stands above today's figure. */
export function peaksBullet(spoke: AaveSpokeCardInfo, open: boolean): ReactNode | null {
  const supplyAbove = spoke.peakSupplyUsd > 1 && (!open || spoke.peakSupplyUsd > spoke.totalSupplyUsd * 1.01);
  const debtAbove = spoke.peakDebtUsd > 1 && (!open || spoke.peakDebtUsd > spoke.totalDebtUsd * 1.01);
  const peak_supply = (
    <H>
      <Prov
        info={
          (spoke.peakSupply && aaveV4PeakReceipt(AAVE_V4_PEAK_WHAT.supply, "supply", spoke.peakSupply)?.prov) ||
          PEAK_COLL_PROV
        }
      >
        {usd(spoke.peakSupplyUsd)}
      </Prov>
    </H>
  );
  const peak_debt = (
    <H>
      <Prov
        info={
          (spoke.peakDebt && aaveV4PeakReceipt(AAVE_V4_PEAK_WHAT.debt, "debt", spoke.peakDebt)?.prov) || PEAK_DEBT_PROV
        }
      >
        {usd(spoke.peakDebtUsd)}
      </Prov>
    </H>
  );
  if (supplyAbove && debtAbove) return positionNodes("peaks_both", { peak_supply, peak_debt });
  if (supplyAbove) return positionNodes("peaks_supply", { peak_supply });
  if (debtAbove) return positionNodes("peaks_debt", { peak_debt });
  return null;
}
