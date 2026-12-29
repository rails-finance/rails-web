"use client";

// Who can liquidate a position past its line, how much and for what, behind
// "Learn more" after the sentence that warns of it (ui-jobs 1288). The copy
// takes the same words from `data-past-line` (lib/shared/page-text.ts).

import { PAST_LINE_TITLE } from "@/lib/aave-family/past-line";
import { LearnMoreWords } from "@/components/shared/learn-more-modal";

export const PastLineMore = ({ text, title = PAST_LINE_TITLE }: { text: string; title?: string }) => (
  <span data-past-line={text} data-past-line-title={title}>
    <LearnMoreWords content={{ title, intro: text }} />
  </span>
);
