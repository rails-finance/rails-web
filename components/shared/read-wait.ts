// A step that waits for a read of the events in a gap. The list draws rows for
// other reasons meanwhile (the reader's scroll, an idle page): the step goes on
// only once that gap has changed, or the read ended and left it as it was.

import type { PlaceGap } from "@/lib/shared/timeline-place";

/** How long a list may take to draw what a read brought. */
const DRAW_MS = 500;

export const gapName = (g: { lo: number; hi: number }): string => `${g.lo}-${g.hi}`;

type Step = () => void;

export function readWait(gaps: () => readonly PlaceGap[] | undefined) {
  let out: { step: Step; gap: string } | null = null;
  /** Whether `step` has its read still to wait for. */
  const holds = (step: Step | null): boolean =>
    step != null && out?.step === step && gaps()?.some((g) => gapName(g) === out!.gap) === true;
  return {
    holds,
    /** `go` runs once the read has ended and the list has drawn its answer. */
    start: (step: Step, gap: string, got: Promise<boolean>, go: () => void) => {
      out = { step, gap };
      void got.then((ok) => {
        if (!ok) return;
        if (!holds(step)) return go();
        window.setTimeout(() => {
          if (out?.step !== step) return;
          out = null;
          go();
        }, DRAW_MS);
      });
    },
  };
}
