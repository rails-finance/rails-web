// One event's Copy for LLM (ui-jobs 1244): the page's sentences and figures,
// the "?" panel's text and the notes behind marked words. Built at the press
// from what the page and the card hold, with no request. `eventCopy` is the
// shared card's, from the words the position's copy uses; a card that words its
// events itself (f(x)) calls `eventCopyMarkdown`.

import type { EventCells } from "@/components/shared/event-cells";
import type { EventSheet } from "@/components/shared/event-sheet";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { cellsMarkdown } from "@/lib/shared/cells-markdown";
import { explanationNotLoaded } from "@/lib/shared/decimals-unread";
import { learnMoreMarkdown } from "@/lib/shared/event-prose/markdown";
import { notesMarkdown, type ExportedNote } from "@/lib/shared/export-sentences";
import type { TellEvent } from "@/lib/shared/export-page";
import { fmtUtc } from "@/lib/shared/position-markdown";
import { sheetMarkdown } from "@/lib/shared/sheet-markdown";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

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
  /** What the card draws where it has no sheet. */
  cells?: EventCells;
  /** The page has not loaded every detail its sentences state. */
  notLoaded?: boolean;
  learnMore: LearnMoreContent | null;
}

export function eventCopyMarkdown(
  e: EventCopyInput,
  list: Readonly<Record<string, ExportedNote>> = TERM_NOTES,
): string {
  const figures =
    e.sheet === undefined
      ? e.cells
        ? cellsMarkdown(e.cells)
        : ["The page states no figures for this event."]
      : e.sheet === null
        ? [
            "The page had not loaded this event's figures when this was copied. Opening Figures on the event loads them.",
          ]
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
    ...(e.notLoaded
      ? [
          `The page had not loaded every detail of this event when this was copied.${e.sheet === null ? " Opening Figures on the event loads them." : ""}`,
          "",
        ]
      : []),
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

/** The copy of `event` in its family's words, with what its card draws. */
export function eventCopy(
  { event, n, tell, position }: { event: BaseActivityEvent; n: number; tell: TellEvent; position: () => string },
  card: Pick<EventCopyInput, "url" | "sheet" | "cells" | "learnMore">,
): string {
  const notes = new Set<string>();
  const said = tell(event, notes) ?? { title: event.actionLabel, sentences: null };
  // Its card says this in place of sentences that state amounts.
  const unread = event.decimalsUnread?.length ? [explanationNotLoaded(event.decimalsUnread)] : null;
  return eventCopyMarkdown({
    ...card,
    title: said.title,
    position: position(),
    ...(n > 0 ? { n } : {}),
    timestamp: event.timestamp,
    txHash: event.txHash,
    block: event.blockNumber,
    sentences: unread ?? said.sentences,
    notLoaded: said.notLoaded,
    notes,
  });
}
