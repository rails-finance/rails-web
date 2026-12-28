"use client";

import type { ReactNode } from "react";

import { TimelineRunCard } from "@/components/shared/timeline-run-card";
import type { RunSum } from "@/lib/shared/run-aggregates";

/**
 * Redemption run card — one row standing in for a stretch of consecutive
 * redemption touches. The mechanics (the summed legs as nodes, their Σ
 * receipts, the date range, in-place expansion to the member cards) live in
 * the shared `TimelineRunCard`; this is the redemption vocabulary for it:
 * caution tone (color-grammar.md §5), "redemption" as the member noun the Σ
 * receipt and the aria label pluralise, and the two pairs a redemption moves,
 * "Cleared" the debt and "Reduced" the collateral, drawn collateral first on
 * the spine. Every redemption run draws in the folder register
 * (TimelineRunCard's `folder`), one folder per run via `renderRunFolders`.
 *
 * Shared: Liquity V2 (the origin grammar, hand-wired in the trove page) and
 * Liquity V1 / the forks (via ChainTruthTimeline's `runs` seam) render the same
 * card — V1 redemptions deliberately borrow the V2 grammar, so the run row does
 * too.
 */
export interface RedemptionRunCardProps {
  count: number;
  /** Σ |per-event collateral delta| across the run — collateral sent to redeemers. */
  totalColl: RunSum;
  /** Σ |debtChangeFromOperation| across the run — debt cleared. */
  totalDebt: RunSum;
  /** A sentence for the debt-cleared receipt: what each member counts. */
  debtNote?: string;
  collateralSymbol: string;
  /** The collateral's address, for its icon; native ETH's sentinel on Liquity V1. */
  collateralAddress?: string;
  debtSymbol: string;
  /** Chronological bounds of the run (either display order). */
  firstTimestamp: number;
  lastTimestamp: number;
  isLast?: boolean;
  /** The run's member cards, rendered when expanded. */
  children: ReactNode;
  /** The Trove's debt before the first redemption and after the last, for
   *  the summary card's sentence. */
  debtSpan?: [number, number];
}

export function RedemptionRunCard({
  count,
  totalColl,
  totalDebt,
  debtNote,
  collateralSymbol,
  collateralAddress,
  debtSymbol,
  firstTimestamp,
  lastTimestamp,
  isLast,
  children,
  debtSpan,
}: RedemptionRunCardProps) {
  return (
    <TimelineRunCard
      count={count}
      memberNoun="redemption"
      tone="caution"
      kindWord="Redemptions"
      folder
      aggregates={[
        { verb: "Cleared", ...totalDebt, symbol: debtSymbol, provWhat: "Debt cleared", provNote: debtNote },
        {
          verb: "Reduced",
          ...totalColl,
          symbol: collateralSymbol,
          address: collateralAddress,
          provWhat: "Collateral sent to redeemers",
        },
      ]}
      firstTimestamp={firstTimestamp}
      lastTimestamp={lastTimestamp}
      isLast={isLast}
      stateSpan={debtSpan ? [{ label: "the debt", from: debtSpan[0], to: debtSpan[1], symbol: debtSymbol }] : undefined}
    >
      {children}
    </TimelineRunCard>
  );
}
