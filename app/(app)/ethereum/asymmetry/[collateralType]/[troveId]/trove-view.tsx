"use client";

// Asymmetry's Trove page: the fork's names and reads for the page Ebisu and
// Asymmetry share (components/protocol/liquity-fork/position-page.tsx).

import { LiquityForkPositionPage, type LiquityForkPage } from "@/components/protocol/liquity-fork/position-page";
import {
  ASYMMETRY_DEPLOYMENT,
  ASYMMETRY_FORK,
  AsymmetryEventCard,
} from "@/components/protocol/asymmetry/asymmetry-event-card";
import type { LiquityForkTroveSeed } from "@/hooks/useLiquityForkTrove";
import { fetchAsymmetryGroupedTimeline, fetchAsymmetryTimeline } from "@/lib/api/fetch-asymmetry-timeline";
import { fetchAsymmetryTroves } from "@/lib/api/fetch-asymmetry-troves";
import { DEBT_SYMBOL, resolveBranch } from "@/lib/asymmetry/asset-catalog";
import { computeAsymmetryEconomics, asymmetryLifetimeWithOpening } from "@/lib/asymmetry/economics";
import { atBlockPriceProv } from "@/lib/asymmetry/event-provenance";
import { liquityForkTimelineRuns } from "@/lib/shared/liquity-fork-timeline-runs";
import { isAsymmetryEvent } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT = "an entry to the forks' Trove page (LiquityForkPositionPage), whose parts hold the receipts scopes";

const ASYMMETRY: LiquityForkPage = {
  protocol: "asymmetry",
  is: isAsymmetryEvent,
  words: ASYMMETRY_FORK,
  deployment: ASYMMETRY_DEPLOYMENT,
  branch: (collateralType) => {
    const b = resolveBranch(collateralType);
    return (
      b && {
        symbol: b.symbol,
        level: { name: "Asymmetry", mcr: b.mcr, stepsRead: false },
      }
    );
  },
  fetchTroves: fetchAsymmetryTroves,
  fetchTimeline: fetchAsymmetryTimeline,
  fetchGrouped: fetchAsymmetryGroupedTimeline,
  runs: liquityForkTimelineRuns({ is: isAsymmetryEvent, debtSymbol: DEBT_SYMBOL }),
  economics: (v, { events, known, opening, folders }) =>
    computeAsymmetryEconomics(v, known ? events : undefined, asymmetryLifetimeWithOpening(events, opening, folders)),
  atBlockPriceProv,
  card: (event, meta) =>
    isAsymmetryEvent(event) ? (
      <AsymmetryEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
    ) : null,
};

export default function AsymmetryTroveDetail(seed: LiquityForkTroveSeed) {
  return <LiquityForkPositionPage fork={ASYMMETRY} seed={seed} />;
}
