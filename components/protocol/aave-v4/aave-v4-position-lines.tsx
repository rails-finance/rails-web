"use client";

// What an Aave V4 position has earned, paid and reached at its highest, as
// content/aave-v4/event-prose.yaml's `position_words` say it, each figure with
// its receipt. Base's Explanation and the Ethereum page say these.

import type { ReactNode } from "react";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { V4_WORDS } from "@/lib/aave-v4/event-templates";
import { fmtUsd } from "@/lib/aave-v4/format";
import { positionNodes } from "@/lib/aave-v4/position-nodes";
import {
  BORROW_INTEREST_PROV,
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

/** Asset symbols joined for a sentence ("wstETH, WBTC and USDC"). */
export function joinSymbols(syms: string[]): string {
  const names = syms.map(aaveV4DisplaySymbol);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${V4_WORDS.and} ${names[names.length - 1]}`;
}

/** The interest bullet: the card's two interest aggregates (its stat
 *  footnotes, bold) where each is a cent or more, with the caveat when part
 *  of the position came through a swap aggregator. */
export function interestBullet(
  pnl: AaveV4InterestPnl | null | undefined,
  receipts: { supply: Provenance; debt: Provenance } = { supply: SUPPLY_INTEREST_PROV, debt: BORROW_INTEREST_PROV },
): ReactNode | null {
  if (!pnl) return null;
  if (!pnl.hasData) return pnl.unattributed ? positionNodes("interest_unknown") : null;
  const earned = pnl.assets.reduce((sum, a) => sum + (a.supplyInterestUsd ?? 0), 0);
  const paid = pnl.assets.reduce((sum, a) => sum + (a.borrowInterestUsd ?? 0), 0);
  const earned_usd = (
    <H>
      <Prov info={receipts.supply}>{usd(earned)}</Prov>
    </H>
  );
  const paid_usd = (
    <H>
      <Prov info={receipts.debt}>{usd(paid)}</Prov>
    </H>
  );
  const part = pnl.unattributed;
  if (earned >= 0.01 && paid >= 0.01)
    return positionNodes(part ? "interest_both_part" : "interest_both", { earned_usd, paid_usd });
  if (paid >= 0.01) return positionNodes(part ? "interest_paid_part" : "interest_paid", { paid_usd });
  if (earned >= 0.01) return positionNodes(part ? "interest_earned_part" : "interest_earned", { earned_usd });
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
          (spoke.peakSupply && aaveV4PeakReceipt(AAVE_V4_PEAK_WHAT.supply, spoke.peakSupply)?.prov) || PEAK_COLL_PROV
        }
      >
        {usd(spoke.peakSupplyUsd)}
      </Prov>
    </H>
  );
  const peak_debt = (
    <H>
      <Prov
        info={(spoke.peakDebt && aaveV4PeakReceipt(AAVE_V4_PEAK_WHAT.debt, spoke.peakDebt)?.prov) || PEAK_DEBT_PROV}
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
