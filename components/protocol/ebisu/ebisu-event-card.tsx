"use client";

// The Ebisu event card: the shared Liquity V2 fork card
// (components/protocol/liquity-fork/liquity-fork-event-card.tsx) with this
// deployment's words, stable and provenance vocabulary.

import { LIQUITY_FAMILY_TERMS } from "@/lib/liquity/ltv";
import type { BaseActivityEvent, EbisuContext } from "@/lib/shared/types/event-shape";
import {
  LiquityForkEventCard,
  type LiquityForkDeployment,
} from "@/components/protocol/liquity-fork/liquity-fork-event-card";
import * as provs from "@/lib/ebisu/event-provenance";
import { DEBT_SYMBOL, EBISU_DOCS, MIN_DEBT, resolveBranch } from "@/lib/ebisu/asset-catalog";

// The general Ebisu link (docs.ebisu.money doesn't answer) plus the
// question-level docs links per card topic (EBISU_DOCS — read and verified
// against ebisu.gitbook.io/ebisu-money, 2026-09-28, Miles's OK).
export const EBISU_FORK = {
  terms: LIQUITY_FAMILY_TERMS.ebisu,
  protocolName: "Ebisu",
  stablecoin: DEBT_SYMBOL,
  minDebt: MIN_DEBT,
  docsLink: { label: "Ebisu", url: "https://ebisu.money" },
  docsByTopic: EBISU_DOCS,
};

// The ratios live on the branch's EbisuBranchManager.
const branchOf: LiquityForkDeployment["branch"] = (symbol) => {
  const b = resolveBranch(symbol);
  return (
    b && {
      collateralAddr: b.collateralAddr,
      mcr: b.mcr,
      mcrBefore: b.mcrBefore,
      ccr: b.ccr,
      constants: { name: `Ebisu ${b.symbol} BranchManager`, address: b.branchManager },
    }
  );
};

export const EBISU_DEPLOYMENT: LiquityForkDeployment = {
  family: "ebisu",
  words: EBISU_FORK,
  debtSymbol: DEBT_SYMBOL,
  minDebt: MIN_DEBT,
  provs,
  escrow: { constant: provs.EBISU_GAS_ESCROW, prov: provs.gasEscrowProv },
  gas: true,
  branch: branchOf,
};

export interface EbisuEventCardProps {
  event: BaseActivityEvent & { context: { protocol: "ebisu"; data: EbisuContext } };
  isLast?: boolean;
  eventNumber?: number;
}

export function EbisuEventCard({ event, isLast, eventNumber }: EbisuEventCardProps) {
  return <LiquityForkEventCard event={event} isLast={isLast} eventNumber={eventNumber} fork={EBISU_DEPLOYMENT} />;
}
