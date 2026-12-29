// What a position's copy carries of its page, for the families with a
// serializer of their own (lib/<family>/position-to-markdown.ts; ui-jobs 1244):
// read from the drawn page at the press, and the parts every such serializer
// writes from it. A family's lib/<family>/export-events.ts words its events.

import {
  EXPORT_SENTENCE_EVENTS,
  fitRows,
  notesMarkdown,
  sentencesMarkdown,
  sentencesNote,
  type ExportedEvent,
} from "@/lib/shared/export-sentences";
import { MARKDOWN_EVENT_ROWS, markdownTotalEvents, type MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import { overviewMarkdown, overviewNotes } from "@/lib/shared/overview-markdown";
import { underOverview } from "@/lib/shared/page-text";
import { explanationNotLoaded, NOT_LOADED_CELL } from "@/lib/shared/decimals-unread";
import { amt } from "@/lib/shared/position-markdown";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The timeline as the page holds it (`useTimelineEvents`'s result). */
export interface HeldTimeline {
  /** Oldest first. */
  sortedEvents: BaseActivityEvent[];
  /** 0 for an event it has no number for. */
  eventNumberOf: (e: BaseActivityEvent) => number;
  /** The events with the rows the page adds among them, which no count takes
   *  in (an account's e-mode changes), and those it draws without a number. */
  drawn?: { rows: BaseActivityEvent[]; unnumbered?: ReadonlySet<string> };
  /** What the page says of rows it adds and does not hold. */
  missing?: string | null;
}

/** The overview as the page draws it. */
export interface DrawnOverview {
  /** Its lines, empty where the page draws none. */
  overview: string[];
  /** Its notice and the text under its "More" (`underOverview`). */
  more: string[];
}

export interface ExportPage extends DrawnOverview {
  url: string;
  /** The key of each note a marked word opens, the events' after the overview's. */
  notes: string[];
  /** The timeline's events, oldest first. */
  rows: BaseActivityEvent[];
  numberOf: (e: BaseActivityEvent) => number;
  /** The newest events in the page's sentences. */
  told: ExportedEvent[];
  /** How many of its events `told` carries, and the newest one's number among
   *  them alone; null where they do not follow on from one another. */
  carried: { events: number; last: number | null };
  /** A sentence for rows the page adds and does not hold. */
  missing: string | null;
  /** The most rows its table lists. */
  most: number;
}

/** One event's word on the timeline and its sentences; null for an event the family cannot word, which keeps its place.
 *  `legs`: every event its card draws, where one card draws a transaction's (`CopiedRun`). */
export type TellEvent = (
  e: BaseActivityEvent,
  notes: Set<string>,
  legs?: readonly BaseActivityEvent[],
) => Omit<ExportedEvent, "n" | "timestamp"> | null;

const firstView = () => document.querySelector("[data-first-view-stack]");

/** The page's overview and what is under it, read at the press. */
export function readOverview(drawn: Element | null = firstView()): DrawnOverview {
  return { overview: overviewMarkdown(drawn) ?? [], more: underOverview(drawn) };
}

/** What the page says and holds, read at the press. */
export function readExportPage(tl: HeldTimeline, tell: TellEvent): ExportPage {
  const drawn = firstView();
  const { origin, pathname } = window.location;
  const notes = new Set(overviewNotes(drawn));
  const newest = tl.sortedEvents.slice(-EXPORT_SENTENCE_EVENTS);
  const events = new Set(newest.map((e) => e.id));
  const own = new Set(tl.sortedEvents.map((e) => e.id));
  const added = (e: BaseActivityEvent) => !own.has(e.id) && !tl.drawn?.unnumbered?.has(e.id);
  const numbers: number[] = [];
  const counted: number[] = [];
  const rows = tl.drawn?.rows ?? newest;
  const from = tl.sortedEvents.length > newest.length ? rows.findIndex((e) => e.id === newest[0].id) : 0;
  const told = rows.slice(from).map((e): ExportedEvent => {
    const said = tell(e, notes) ?? { title: e.actionLabel, sentences: null };
    const n = tl.eventNumberOf(e);
    if (events.has(e.id)) counted.push(n);
    if (events.has(e.id) || added(e)) numbers.push(n);
    // Its card says this in place of sentences that state amounts.
    const unread = e.decimalsUnread?.length ? { sentences: [explanationNotLoaded(e.decimalsUnread)] } : null;
    return { n: tl.drawn?.unnumbered?.has(e.id) || n === 0 ? null : n, timestamp: e.timestamp, ...said, ...unread };
  });
  const before = rows
    .slice(
      0,
      rows.findIndex((e) => e.id === newest[newest.length - 1]?.id),
    )
    .filter(added);
  const together = counted.length > 0 && numbers.every((n, i) => n === numbers[0] + i);
  const last = together ? counted[counted.length - 1] - before.length : null;
  return {
    url: `${origin}${pathname}`,
    ...readOverview(drawn),
    notes: [...notes],
    rows: tl.sortedEvents,
    numberOf: tl.eventNumberOf,
    told,
    carried: { events: counted.length, last },
    missing: tl.missing ?? null,
    most: MARKDOWN_EVENT_ROWS,
  };
}

/** The events a page of groups holds outside them, oldest first, each at its
 *  place in the whole history: what its copy lists, whatever stretch or filter
 *  its timeline stands on. */
export function heldTimeline(events: BaseActivityEvent[], history: MarkdownHistoryScope | undefined): HeldTimeline {
  const at = history?.numbers ?? new Map(events.map((e, i) => [e.id, i + 1]));
  return { sortedEvents: events, eventNumberOf: (e) => at.get(e.id) ?? 0 };
}

/** The copy `build` writes, its table fitted (`fitRows`). */
export function fitExportPage(page: ExportPage, build: (page: ExportPage) => string): string {
  return fitRows(page.most, (most) => build({ ...page, most }));
}

/** The page draws its overview, which then states the position. */
export const drawsOverview = <P extends DrawnOverview>(page: P | undefined): page is P =>
  page != null && page.overview.length > 0;

/** The head's words on the page, for after "snapshot ", and on its events. */
export function exportPageHead(
  page: ExportPage | undefined,
  history: MarkdownHistoryScope | undefined,
  /** `whole` false where the CSV holds the same part of the history; `among`
   *  names the events the page holds where newer ones are left out. */
  held: { whole?: boolean; among?: string } = {},
): { of: string; events: string } {
  if (!page) return { of: "", events: "" };
  const listed = Math.min(page.rows.length, page.most);
  const total = markdownTotalEvents(page.rows, history);
  // A group's events are not among them, and can be newer.
  const { events: carried, last } = page.carried;
  const newest = last === total;
  const among = history?.folderMembers && !newest ? " outside collapsed groups" : "";
  const said = sentencesNote(carried, listed, total, held.whole, held.among ?? among);
  return {
    of: `of [this Rails page](${page.url}) `,
    events: [said, page.missing].flatMap((s) => (s ? [`${s} `] : [])).join(""),
  };
}

/** An event's number in the table: the timeline's ("—" where it has none), or its place in the list. */
export const eventNumber = (page: ExportPage | undefined, e: BaseActivityEvent, at: number): string => {
  if (!page) return String(at);
  const n = page.numberOf(e);
  return n === 0 ? "—" : n.toLocaleString("en-US");
};

/** The overview and the text under it. */
export const exportPageOverview = (page: DrawnOverview): string[] => [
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
export const statesAmount = (page: DrawnOverview, { symbol, amount }: Peak): boolean =>
  page.overview.some((line) =>
    [...line.matchAll(/([\d,]+(?:\.\d+)?) (\S+?)(?=[\s,;.]|$)/g)].some(
      ([, n, of]) => of === symbol && Math.abs(Number(n.replace(/,/g, "")) - amount) <= Math.abs(amount) * 1e-6,
    ),
  );

/** A closed position's largest balances over its whole history that the
 *  overview, whose peaks are the last life's, does not state. */
export function peaksNotDrawn(
  page: DrawnOverview,
  supplies: readonly Peak[],
  borrows: readonly Peak[],
  over = "over the whole history",
): string[] {
  const left = (peaks: readonly Peak[], what: string) =>
    peaks
      .filter((p) => p.decimalsUnread || !statesAmount(page, p))
      .map((p) => `- **${what} (${p.symbol}):** ${p.decimalsUnread ? NOT_LOADED_CELL : amt(p.amount)} ${p.symbol}`);
  const lines = [...left(supplies, "Peak supplied"), ...left(borrows, "Peak debt")];
  return lines.length ? [`## Largest balances ${over}`, "", ...lines, ""] : [];
}

/** The overview states a dollar figure under this label. */
export const statesDollars = (page: ExportPage, label: string): boolean =>
  page.overview.some((line) => line.startsWith(`- **${label}:** `) && /^[−-]?\$\d/.test(line.slice(label.length + 8)));
