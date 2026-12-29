"use client";

// Who can liquidate a position past its line, how much and for what, behind
// "Learn more" after the sentence that warns of it (ui-jobs 1288), its figures
// with their receipts. The copy takes the same words from `data-past-line`
// (lib/shared/page-text.ts).

import { isValidElement, type ReactNode } from "react";
import { PAST_LINE_TITLE } from "@/lib/aave-family/past-line";
import { LearnMoreWords, type LearnMoreContent } from "@/components/shared/learn-more-modal";

/** The words of a node made of text, fragments and receipted figures (`Prov`);
 *  a component that draws its words from other props reads as nothing. */
function wordsOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(wordsOf).join("");
  return isValidElement<{ children?: ReactNode }>(node) ? wordsOf(node.props.children) : "";
}

export function PastLineMore({
  text,
  title = PAST_LINE_TITLE,
  also,
}: {
  text: ReactNode;
  title?: string;
  /** Steps, terms and links under the text; the copy takes the steps and terms. */
  also?: Pick<LearnMoreContent, "stepsHeading" | "steps" | "detailsHeading" | "details" | "links">;
}) {
  const words = wordsOf(text);
  const copied = [
    words,
    also?.stepsHeading,
    ...(also?.steps ?? []),
    ...(also?.details ?? []).map((d) => `${d.bold}: ${d.text}`),
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span data-past-line={copied} data-past-line-title={title}>
      <LearnMoreWords content={{ title, intro: words, ...also }} intro={text} inNotice />
    </span>
  );
}

/** The same words for the copy alone, where the page's own Learn more holds them. */
export const PastLineCopied = ({ title, text }: { title: string; text: string }) => (
  <span hidden data-past-line={text} data-past-line-title={title} />
);
