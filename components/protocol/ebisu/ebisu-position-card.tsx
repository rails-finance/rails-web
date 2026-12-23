// Ebisu's names for the Liquity family's Trove view, built from a listing row.

import { viewFromForkSummary } from "@/components/protocol/liquity-family/liquity-position-card";
import type { LiquityTroveView } from "@/components/protocol/liquity-family/types";
import type { EbisuTroveSummary } from "@/lib/sources/api/ebisu-troves";

export type EbisuTroveView = LiquityTroveView;

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: EbisuTroveSummary): EbisuTroveView {
  return viewFromForkSummary("ebisu", s);
}
