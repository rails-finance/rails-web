// Asymmetry's names for the Liquity family's Trove view, built from a listing row.

import { viewFromForkSummary } from "@/components/protocol/liquity-family/liquity-position-card";
import type { LiquityTroveView } from "@/components/protocol/liquity-family/types";
import type { AsymmetryTroveSummary } from "@/lib/sources/api/asymmetry-troves";

export type AsymmetryTroveView = LiquityTroveView;

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: AsymmetryTroveSummary): AsymmetryTroveView {
  return viewFromForkSummary("asymmetry", s);
}
