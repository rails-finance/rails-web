// What a position's copy carries of its page, for the families with a
// serializer of their own (lib/<family>/position-to-markdown.ts; ui-jobs 1244):
// read from the drawn page at the press, and the parts every such serializer
// writes from it. A family's lib/<family>/export-events.ts words its events.

import {
  EXPORT_SENTENCE_EVENTS,
  notesMarkdown,
  sentencesMarkdown,
  sentencesNote,
  type ExportedEvent,
} from "@/lib/shared/export-sentences";
import { MARKDOWN_EVENT_ROWS, markdownTotalEvents, type MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import { moreMarkdown, overviewMarkdown, overviewNotes } from "@/lib/shared/overview-markdown";
import { NOT_LOADED_CELL } from "@/lib/shared/decimals-unread";
import { amt } from "@/lib/shared/position-markdown";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The timeline as the page holds it (`useTimelineEvents`'s result). */
export interface HeldTimeline {
  /** Oldest first. */
  sortedEvents: BaseActivityEvent[];
  eventNumberOf: (e: BaseActivityEvent) => number;
}

export interface ExportPage {
  url: string;
  /** The overview's lines, empty where the page draws none. */
  overview: string[];
  /** The text under its "More". */
  more: string[];
  /** The key of each note a marked word opens, the events' after the overview's. */
  notes: string[];
  /** The timeline's events, oldest first. */
  rows: BaseActivityEvent[];
  numberOf: (e: BaseActivityEvent) => number;
  /** The newest events in the page's sentences. */
  told: ExportedEvent[];
}

/** One event's word on the timeline and its sentences; null for an event the family draws no card for. */
export type TellEvent = (e: BaseActivityEvent, notes: Set<string>) => Omit<ExportedEvent, "n" | "timestamp"> | null;

/** What the page says and holds, read at the press. */
export function readExportPage(tl: HeldTimeline, tell: TellEvent): ExportPage {
  const drawn = document.querySelector("[data-first-view-stack]");
  const { origin, pathname } = window.location;
  const notes = new Set(overviewNotes(drawn));
  const told = tl.sortedEvents.slice(-EXPORT_SENTENCE_EVENTS).flatMap((e) => {
    const said = tell(e, notes);
    return said ? [{ n: tl.eventNumberOf(e), timestamp: e.timestamp, ...said }] : [];
  });
  return {
    url: `${origin}${pathname}`,
    overview: overviewMarkdown(drawn) ?? [],
    more: moreMarkdown(drawn),
    notes: [...notes],
    rows: tl.sortedEvents,
    numberOf: tl.eventNumberOf,
    told,
  };
}

/** The events a page of groups holds outside them, oldest first, each at its
 *  place in the whole history: what its copy lists, whatever stretch or filter
 *  its timeline stands on. */
export function heldTimeline(events: BaseActivityEvent[], history: MarkdownHistoryScope | undefined): HeldTimeline {
  const at = history?.numbers ?? new Map(events.map((e, i) => [e.id, i + 1]));
  return { sortedEvents: events, eventNumberOf: (e) => at.get(e.id) ?? 0 };
}

/** The page draws its overview, which then states the position. */
export const drawsOverview = (page: ExportPage | undefined): page is ExportPage =>
  page != null && page.overview.length > 0;

/** The head's words on the page, for after "snapshot ", and on its events. */
export function exportPageHead(
  page: ExportPage | undefined,
  history: MarkdownHistoryScope | undefined,
): { of: string; events: string } {
  if (!page) return { of: "", events: "" };
  const listed = Math.min(page.rows.length, MARKDOWN_EVENT_ROWS);
  const total = markdownTotalEvents(page.rows, history);
  // A group's events are not among them, and can be newer.
  const newest = page.told[0]?.n + page.told.length - 1 === total;
  const among = history?.folderMembers && !newest ? " outside collapsed groups" : "";
  const said = sentencesNote(page.told.length, listed, total, true, among);
  return { of: `of [this Rails page](${page.url}) `, events: said ? `${said} ` : "" };
}

/** An event's number in the table: the timeline's, or its place in the list. */
export const eventNumber = (page: ExportPage | undefined, e: BaseActivityEvent, at: number): string =>
  page ? page.numberOf(e).toLocaleString("en-US") : String(at);

/** The overview and the text under it. */
export const exportPageOverview = (page: ExportPage): string[] => [
  "## Overview",
  "",
  ...page.overview,
  "",
  ...page.more,
];

/** The events' sentences, and the notes behind marked words. */
export const exportPageEvents = (page: ExportPage | undefined): string[] =>
  page ? [...sentencesMarkdown(page.told), ...notesMarkdown(page.notes, TERM_NOTES)] : [];

export interface Peak {
  symbol: string;
  amount: number;
  /** The token's decimals did not load, so its amount is not known. */
  decimalsUnread?: boolean;
}

/** The overview states this amount of the asset. */
export const statesAmount = (page: ExportPage, { symbol, amount }: Peak): boolean =>
  page.overview.some((line) =>
    [...line.matchAll(/([\d,]+(?:\.\d+)?) (\S+?)(?=[\s,;.]|$)/g)].some(
      ([, n, of]) => of === symbol && Math.abs(Number(n.replace(/,/g, "")) - amount) <= Math.abs(amount) * 1e-6,
    ),
  );

/** A closed position's largest balances over its whole history that the
 *  overview, whose peaks are the last life's, does not state. */
export function peaksNotDrawn(page: ExportPage, supplies: readonly Peak[], borrows: readonly Peak[]): string[] {
  const left = (peaks: readonly Peak[], what: string) =>
    peaks
      .filter((p) => p.decimalsUnread || !statesAmount(page, p))
      .map((p) => `- **${what} (${p.symbol}):** ${p.decimalsUnread ? NOT_LOADED_CELL : amt(p.amount)} ${p.symbol}`);
  const lines = [...left(supplies, "Peak supplied"), ...left(borrows, "Peak debt")];
  return lines.length ? ["## Largest balances over the whole history", "", ...lines, ""] : [];
}

/** The overview states a dollar figure under this label. */
export const statesDollars = (page: ExportPage, label: string): boolean =>
  page.overview.some((line) => line.startsWith(`- **${label}:** `) && /^[−-]?\$\d/.test(line.slice(label.length + 8)));
