"use client";

// A debt's health factor as a card's figure, which the first view also says in
// its sentence (first-view.tsx, `FirstViewSummary`).

import { useInSentence } from "@/components/shared/in-sentence";
import { healthFactorProse, healthFactorText } from "@/lib/shared/health-factor-text";

/** ">100" as a figure, "over 100" in a sentence. */
export function HealthFactorFigure({ hf }: { hf: number }) {
  return <>{useInSentence() ? healthFactorProse(hf) : healthFactorText(hf)}</>;
}
