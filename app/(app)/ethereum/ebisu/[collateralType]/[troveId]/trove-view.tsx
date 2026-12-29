"use client";

// Ebisu's Trove page: the fork's names and reads for the page Ebisu and
// Asymmetry share (components/protocol/liquity-fork/position-page.tsx).

import { LiquityForkPositionPage, type LiquityForkPage } from "@/components/protocol/liquity-fork/position-page";
import { EBISU_DEPLOYMENT, EBISU_FORK, EbisuEventCard } from "@/components/protocol/ebisu/ebisu-event-card";
import type { LiquityForkTroveSeed } from "@/hooks/useLiquityForkTrove";
import { fetchEbisuGroupedTimeline, fetchEbisuTimeline } from "@/lib/api/fetch-ebisu-timeline";
import { fetchEbisuTroves } from "@/lib/api/fetch-ebisu-troves";
import { DEBT_SYMBOL, resolveBranch } from "@/lib/ebisu/asset-catalog";
import { computeEbisuEconomics, ebisuLifetimeWithOpening } from "@/lib/ebisu/economics";
import { atBlockPriceProv } from "@/lib/ebisu/event-provenance";
import { liquityForkTimelineRuns } from "@/lib/shared/liquity-fork-timeline-runs";
import { isEbisuEvent } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT = "an entry to the forks' Trove page (LiquityForkPositionPage), whose parts hold the receipts scopes";

const EBISU: LiquityForkPage = {
  protocol: "ebisu",
  is: isEbisuEvent,
  words: EBISU_FORK,
  deployment: EBISU_DEPLOYMENT,
  branch: (collateralType) => {
    const b = resolveBranch(collateralType);
    return (
      b && {
        symbol: b.symbol,
        level: {
          name: "Ebisu",
          branchManager: b.branchManager,
          mcr: b.mcr,
          mcrBefore: b.mcrBefore,
          stepsRead: true,
        },
      }
    );
  },
  fetchTroves: fetchEbisuTroves,
  fetchTimeline: fetchEbisuTimeline,
  fetchGrouped: fetchEbisuGroupedTimeline,
  runs: liquityForkTimelineRuns({ is: isEbisuEvent, debtSymbol: DEBT_SYMBOL }),
  economics: (v, { events, known, opening, folders }) =>
    computeEbisuEconomics(v, known ? events : undefined, ebisuLifetimeWithOpening(events, opening, folders)),
  atBlockPriceProv,
  card: (event, meta) =>
    isEbisuEvent(event) ? <EbisuEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} /> : null,
};

export default function EbisuTroveDetail(seed: LiquityForkTroveSeed) {
  return <LiquityForkPositionPage fork={EBISU} seed={seed} />;
}
