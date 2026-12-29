// One event's Copy for LLM (ui-jobs 1244): the page's sentences and figures,
// the "?" panel's text and the notes behind marked words. Built at the press
// from what the page and the card hold, with no request. `eventCopy` is the
// shared card's, from the words the position's copy uses; a card that words its
// events (f(x)) calls `eventCopyMarkdown`.

import type { EventCells } from "@/components/shared/event-cells";
import type { EventSheet } from "@/components/shared/event-sheet";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { cellsMarkdown } from "@/lib/shared/cells-markdown";
import { EVENT_PAGE_WORDS } from "@/lib/shared/event-page-words";
import { explanationNotLoaded } from "@/lib/shared/decimals-unread";
import { learnMoreMarkdown } from "@/lib/shared/event-prose/markdown";
import { explanationWords } from "@/lib/shared/sentence-words";
import { notesMarkdown, type ExportedEvent, type ExportedNote } from "@/lib/shared/export-sentences";
import type { TellEvent } from "@/lib/shared/export-page";
import { fmtUtc } from "@/lib/shared/position-markdown";
import { sheetMarkdown } from "@/lib/shared/sheet-markdown";
import { COPY_WAIT_SECONDS } from "@/lib/shared/whole-copy";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

export interface EventCopyInput {
  /** The event's word, and its position's name. */
  title: string;
  position: string;
  /** Its number, and how many events the position has, where the page counts them. */
  n?: number;
  /** The last one's, where its card draws a transaction's several. */
  last?: number;
  of?: number;
  timestamp: number;
  txHash: string;
  block: number;
  url: string;
  /** Null where the card draws words that cannot be read. */
  sentences: string[] | null;
  notes: Iterable<string>;
  /** Null while its read is out or where it failed; undefined where the event has no figures. */
  sheet: EventSheet | null | undefined;
  /** What the card draws where it has no sheet. */
  cells?: EventCells;
  /** What the copy is without, a sentence each. */
  missing?: string[];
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
        ? ["The page had not read this event's figures when this was copied."]
        : sheetMarkdown(e.sheet);
  const out = [
    `# ${e.title}, ${e.position}`,
    "",
    ...(e.n != null ? [`- **Event:** ${EVENT_PAGE_WORDS.event_of(e.n, e.of, e.last)}, counted from the first`] : []),
    `- **Date:** ${fmtUtc(e.timestamp)}`,
    `- **Block:** ${e.block.toLocaleString("en-US")}`,
    `- **Transaction:** ${e.txHash}`,
    `- **Event page:** ${e.url}`,
    ...(e.url.includes("/event/") ? [`- **Position page:** ${e.url.split("/event/")[0]}`] : []),
    "",
    "## What happened",
    "",
    ...(e.missing?.length ? [...e.missing, ""] : []),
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

/** A read an event's figures or sentences need: what it reads, as a noun
 *  ("the account's position at this event"), what of the copy comes from it
 *  ("its dollar totals, health factor and limits"), and how it stands. */
export interface CardRead {
  what: string;
  gives: string;
  state: "out" | "held" | "failed";
}

/** How many events the position has, where its pane counts them. */
export const eventCount = (pane: { total: number; at: { uncounted?: true } | null } | undefined): number | undefined =>
  pane && !pane.at?.uncounted && pane.total > 0 ? pane.total : undefined;

const missing = ({ what, gives, state }: CardRead): string[] =>
  state === "held"
    ? []
    : [
        `${state === "failed" ? `The read of ${what} failed` : `The read of ${what} had not answered after ${COPY_WAIT_SECONDS} seconds`}, so ${gives} are missing here.`,
      ];

type Card = Pick<EventCopyInput, "of" | "url" | "sheet" | "cells" | "learnMore"> & {
  reads: readonly CardRead[];
  /** Its body has been drawn, so its reads are started. */
  opened: boolean;
  /** The Explanation as the card draws it, read where the family tells none. */
  words: Parameters<typeof explanationWords>[0];
};

/** The copy of `event` in its family's words, with what its card draws.
 *  `whole`: no read is on its way, so waiting adds nothing. */
export function eventCopy(
  {
    event,
    n,
    last,
    legs,
    tell,
    position,
  }: {
    event: BaseActivityEvent;
    n: number;
    last?: number;
    legs?: readonly BaseActivityEvent[];
    tell?: TellEvent;
    position: () => string;
  },
  { reads, opened, words, ...card }: Card,
): { text: string; whole: boolean } {
  const notes = new Set<string>();
  const said: Pick<ExportedEvent, "title" | "sentences" | "notLoaded"> = tell
    ? (tell(event, notes, legs) ?? { title: event.actionLabel, sentences: null })
    : { title: event.actionLabel, sentences: explanationWords(words, notes) };
  // Its card says this in place of sentences that state amounts.
  const unread = event.decimalsUnread?.length ? [explanationNotLoaded(event.decimalsUnread)] : null;
  const named = reads.flatMap(missing);
  return {
    whole:
      opened &&
      reads.every((r) => r.state !== "out") &&
      card.sheet !== null &&
      !(card.cells && "pending" in card.cells),
    text: eventCopyMarkdown({
      ...card,
      title: said.title,
      position: position(),
      ...(n > 0 ? { n, ...(last != null && last > n ? { last } : {}) } : {}),
      timestamp: event.timestamp,
      txHash: event.txHash,
      block: event.blockNumber,
      sentences: unread ?? said.sentences,
      missing: named.length || !said.notLoaded ? named : ["Some details of this event could not be read."],
      notes,
    }),
  };
}
