"use client";

// Ebisu Trove card — a thin instantiation of the shared Liquity-family card
// (components/protocol/liquity-family/liquity-position-card.tsx), which
// builds the shared position card's slots. This file threads the "ebisu"
// protocol id through and re-exports the names the Trove page
// imports.

import type { ReactNode } from "react";
import {
  LiquityPositionCard,
  viewFromForkSummary,
  liveFromForkChain,
} from "@/components/protocol/liquity-family/liquity-position-card";
import type { LiquityTroveSurplus, LiquityTroveView } from "@/components/protocol/liquity-family/types";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import type { PositionCardExports, PositionPanelColumns } from "@/components/shared/position-card";
import type { LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";
import type { EbisuTroveSummary } from "@/lib/sources/api/ebisu-troves";

export type EbisuTroveView = LiquityTroveView;

export function EbisuPositionCard({
  v,
  explanation,
  live,
  surplus,
  panel,
  exports,
  shutdown,
}: {
  v: EbisuTroveView;
  /** The card's Explanation section (live narration + risk strips). */
  explanation?: ReactNode;
  /** The detail page's live branch read — see LiquityPositionCard for the
   *  live-override behaviour. */
  live?: LiquityForkTroveChainResponse | null;
  /** A liquidated Trove's collateral surplus, read at the head. */
  surplus?: LiquityTroveSurplus | null;
  /** The panel's rows from the live read (`liquityForkPanelColumns`). */
  panel?: PositionPanelColumns;
  /** The card ⋮'s export shapes (`liquityForkExports`). */
  exports?: PositionCardExports | null;
  /** The branch's shutdown (ui-jobs 612): the page's `useBranchShutdown`. */
  shutdown?: BranchShutdownState | null;
}) {
  return (
    <LiquityPositionCard
      protocol="ebisu"
      v={v}
      surface="detail"
      explanation={explanation}
      live={live ? liveFromForkChain(live) : live}
      surplus={surplus}
      panel={panel}
      exports={exports}
      status={{
        off: "The fork's Trove page states no snapshot or loading status in the card's (i) row.",
        standard: "S53",
      }}
      shutdown={shutdown}
    />
  );
}

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: EbisuTroveSummary): EbisuTroveView {
  return viewFromForkSummary("ebisu", s);
}
