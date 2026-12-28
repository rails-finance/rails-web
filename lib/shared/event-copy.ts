// One event's Copy for LLM, for a family whose card is the only place its
// sentences are made (ui-jobs 1244): the page's sentences and figures, the "?"
// panel's text and the notes behind marked words. Built at the press from what
// the card holds, with no request.

import type { EventSheet } from "@/components/shared/event-sheet";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { learnMoreMarkdown } from "@/lib/shared/event-prose/markdown";
import { notesMarkdown, type ExportedNote } from "@/lib/shared/export-sentences";
import { fmtUtc } from "@/lib/shared/position-markdown";
import { sheetMarkdown } from "@/lib/shared/sheet-markdown";
import { TERM_NOTES } from "@/lib/shared/term-notes";

export interface EventCopyInput {
  /** The event's word, and its position's name. */
  title: string;
  position: string;
  n?: number;
  timestamp: number;
  txHash: string;
  block: number;
  url: string;
  /** Null where the card draws words that cannot be read. */
  sentences: string[] | null;
  notes: Iterable<string>;
  /** Null while its read is out; undefined where the event has no figures. */
  sheet: EventSheet | null | undefined;
  learnMore: LearnMoreContent | null;
}

export function eventCopyMarkdown(
  e: EventCopyInput,
  list: Readonly<Record<string, ExportedNote>> = TERM_NOTES,
): string {
  const figures =
    e.sheet === undefined
      ? ["The page states no figures for this event."]
      : e.sheet === null
        ? ["The page had not loaded this event's figures when this was copied."]
        : sheetMarkdown(e.sheet);
  const out = [
    `# ${e.title}, ${e.position}`,
    "",
    ...(e.n != null ? [`- **Event:** ${e.n.toLocaleString("en-US")}`] : []),
    `- **Date:** ${fmtUtc(e.timestamp)}`,
    `- **Block:** ${e.block.toLocaleString("en-US")}`,
    `- **Transaction:** ${e.txHash}`,
    `- **Rails page:** ${e.url}`,
    "",
    "## What happened",
    "",
    ...(e.sentences?.map((s) => `- ${s}`) ?? ["This event's sentences could not be copied. The page has them."]),
    "",
    "## Figures",
    "",
    ...figures,
    ...(figures.at(-1) === "" ? [] : [""]),
    ...(e.learnMore ? [`## ${e.learnMore.title}`, "", ...learnMoreMarkdown(e.learnMore, "Links:"), ""] : []),
    ...notesMarkdown(e.notes, list),
  ];
  return out.join("\n");
}
