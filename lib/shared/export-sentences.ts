// The events' sentences in an export, in the page's words, and the notes their
// marked words open (ui-jobs 1244). Plain text in, Markdown lines out.

import { fmtUtc } from "@/lib/shared/position-markdown";

/** The newest events that carry their sentences; the table lists more. */
export const EXPORT_SENTENCE_EVENTS = 20;

/** The bytes a copy stays under. */
const EXPORT_BYTES = 40_000;

/** The copy `build` writes with a table of `most` rows, or of fewer of the newest where long sentences leave no room for all. */
export function fitRows(most: number, build: (most: number) => string): string {
  let md = build(most);
  for (let n = most - 10; n >= EXPORT_SENTENCE_EVENTS && new TextEncoder().encode(md).length >= EXPORT_BYTES; n -= 10)
    md = build(n);
  return md;
}

export interface ExportedEvent {
  /** The timeline's number; null for a row it draws without one. */
  n: number | null;
  /** The last of its numbers, where one row holds several events. */
  last?: number;
  timestamp: number;
  /** The event's word ("Rebalanced"). */
  title: string;
  /** Null where its card draws words the export cannot read. */
  sentences: string[] | null;
  /** The page has not loaded the event's amounts. */
  notLoaded?: boolean;
}

/** An entry of the page's list of notes (lib/shared/term-notes.ts). */
export interface ExportedNote {
  title: string;
  text: readonly string[];
  link?: { label: string; url: string };
}

const n = (v: number) => v.toLocaleString("en-US");

/** What the head of the export says of the two lists, and of the events in
 *  neither. `total` is the whole history's count, null where the page has not read it;
 *  `csvWhole` is false where no read answers with every event. `among` follows
 *  "events" where the page holds newer ones it does not list. */
export function sentencesNote(
  carried: number,
  listed: number,
  total: number | null,
  csvWhole = true,
  among = "",
): string | null {
  if (carried === 0) return null;
  const of = total != null && total > listed ? ` of ${n(total)}` : "";
  const said =
    carried >= listed
      ? `Every event listed carries its sentences from the page${of && `; the table lists ${n(listed)}${of}`}.`
      : `The newest ${n(carried)} events${among} carry their sentences from the page; the table lists ${n(listed)}${of}.`;
  if (total != null && !of) return said;
  return `${said} ${total == null ? "Earlier events are" : "The rest of the history is"} left out here${csvWhole ? "; the CSV holds every event" : ""}.`;
}

const MARK = "some details not loaded";

/** The events' sentences, each under its number, date and word, in the order
 *  given. Empty with none. */
export function sentencesMarkdown(events: readonly ExportedEvent[]): string[] {
  if (events.length === 0) return [];
  const out = ["## What each event did", ""];
  if (events.some((e) => e.notLoaded))
    out.push(
      `The page had not loaded every detail of an event marked "${MARK}" when this was copied. Opening the event on the page loads them.`,
      "",
    );
  for (const e of events) {
    out.push(
      `### ${e.n == null ? "" : `${n(e.n)}${e.last ? `–${n(e.last)}` : ""} · `}${fmtUtc(e.timestamp)} · ${e.title}${e.notLoaded ? ` (${MARK})` : ""}`,
      "",
    );
    if (e.sentences) out.push(...e.sentences.map((s) => `- ${s}`));
    else out.push("This event's sentences could not be copied. The page has them.");
    out.push("");
  }
  return out;
}

/** The notes the copied sentences open, each once, in the order first met. A
 *  key the list lacks throws: a note is never lost quietly. */
export function notesMarkdown(keys: Iterable<string>, list: Readonly<Record<string, ExportedNote>>): string[] {
  const met = [...new Set(keys)];
  if (met.length === 0) return [];
  const out = [
    "## Notes behind marked words",
    "",
    "On the page, each note below opens with one press on the words that head it. " +
      "The reader has it already, so do not suggest adding it to the text.",
    "",
  ];
  for (const key of met) {
    if (!Object.hasOwn(list, key)) throw new Error(`No note "${key}"`);
    const { title, text, link } = list[key];
    out.push(`### ${title}`, "", ...text.flatMap((p) => [p, ""]));
    if (link) out.push(`[${link.label}](${link.url})`, "");
  }
  return out;
}
