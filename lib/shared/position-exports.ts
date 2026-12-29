// A position page's Copy as Markdown and Download CSV (ui-jobs 1238), one
// builder for the pages whose family has no serializer of its own. The figures
// are the overview's, as the page draws them (overview-markdown.ts); the rows
// are the timeline's, numbered as the timeline numbers them. A history the page
// holds only the newest part of says so in both files, and what the page did
// not read is "not read".

import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import { heldSentence } from "@/lib/shared/csv-cover";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { CHAINS } from "@/lib/shared/chains";
import { exportActionLabel } from "@/lib/shared/event-filter-helpers";
import { csvCell, isoDate } from "@/lib/shared/events-to-csv";
import {
  fitRows,
  notesMarkdown,
  sentencesMarkdown,
  sentencesNote,
  type ExportedEvent,
} from "@/lib/shared/export-sentences";
import { MARKDOWN_EVENT_ROWS } from "@/lib/shared/markdown-history";
import { movedByEvent, type MovedAmount } from "@/lib/shared/moved-amount";
import { moreMarkdown, NOT_READ, overviewMarkdown, overviewNotes } from "@/lib/shared/overview-markdown";
import { actionCell, fmtUtc, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import { formatExactDecimal } from "@/lib/utils/format";

export interface PositionExportsInput {
  /** The position's name with its protocol (`positionTitle`). */
  title: string;
  /** "Open", "Closed": the menu's status word. */
  status: string;
  wallet: string | null;
  tl: {
    /** Every event the page holds, oldest first. */
    sortedEvents: BaseActivityEvent[];
    eventNumberOf: (e: BaseActivityEvent) => number;
    /** Events older than these that the page does not hold. */
    olderCount: number;
    /** `olderCount` is the least there are. */
    olderCountIsFloor: boolean;
  };
  csvFilename: string;
  /** An event's amounts; empty where it moves none. Absent, its token flows. */
  moved?: (e: BaseActivityEvent) => MovedAmount[];
  /** The same in the Markdown's table, where it says more than the CSV. */
  listed?: (e: BaseActivityEvent) => MovedAmount[];
  /** Whether an event adds to the position or takes from it, null for neither.
   *  With it the Markdown signs every amount from the position's side; the CSV
   *  keeps the wallet's. */
  adds?: (e: BaseActivityEvent) => boolean | null;
  /** The end of the history the page does not hold and nothing counts, or the
   *  sentence for a cut that is at neither end. */
  uncounted?: "older" | "newer" | { said: string } | null;
  /** Why the page holds no event of a history it could not read. */
  historyNotRead?: string | null;
  /** What the list of events leaves out beside a cut. */
  listNote?: string | null;
  /** The page's tables, after the overview. */
  tables?: () => string[];
  /** The newest events in the page's sentences, and into `notes` the key of each note their marked words open. */
  told?: (notes: Set<string>) => ExportedEvent[];
  /** The page keeps nothing under its overview's More. */
  noMore?: boolean;
  /** The whole history for the CSV, where the page holds part of it and has a
   *  read that answers with all of it; rejects where that read fails. */
  whole?: () => Promise<WholeHistory>;
}

export interface WholeHistory {
  /** Oldest first. */
  events: BaseActivityEvent[];
  /** Events the read still left out. */
  missing: number;
  moved?: PositionExportsInput["moved"];
}

/** The page's own menu row takes these (`ExportMenuProps`). */
export interface PositionExports {
  buildMarkdown: () => string;
  buildCsv: () => string;
  /** Read before `buildCsv`, which then writes what it answered. */
  fetchAllEvents?: () => Promise<WholeHistoryFetch>;
  events: BaseActivityEvent[];
  csvFilename: string;
  scopeNote?: string;
}

const n = (v: number) => v.toLocaleString("en-US");

const cell = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").replace(/\|/g, "\\|");

/** Text for a CSV cell. A token's symbol is whatever its contract answers, so a
 *  cell a spreadsheet would run as a formula is marked as text. */
const textCell = (s: string) => (/^(\s*[=+\-@]|[\t\r])/.test(s) ? `'${s}` : s);

function amountWords(a: MovedAmount): string {
  const what = `${a.symbol}${a.as ? ` ${a.as}` : ""}`;
  if (a.exact == null) return `${what}: ${a.missing ?? NOT_READ}`;
  return `${a.sign === "-" ? "−" : (a.sign ?? "")}${formatExactDecimal(a.exact)} ${what}`;
}

/** The symbol first, so a spreadsheet does not read a signed cell as a formula. */
const amountCsv = (a: MovedAmount): string =>
  a.exact == null ? amountWords(a) : `${a.symbol} ${a.sign ?? ""}${a.exact}${a.as ? ` ${a.as}` : ""}`;

/** The amounts column's name, with the side its signs are counted from. */
const amountsHead = (amounts: MovedAmount[], side: "position" | "wallet", minus: string): string =>
  amounts.some((a) => a.sign) ? `Amounts (+ into the ${side}; ${minus} out of it)` : "Amounts";

/** What the history the page holds leaves out, and what its numbers count
 *  from; null where it holds all of it. */
export function cutSentence({ tl, uncounted }: Pick<PositionExportsInput, "tl" | "uncounted">): string | null {
  const held = tl.sortedEvents;
  if (uncounted && typeof uncounted === "object") return `${uncounted.said} ${heldSentence(held)}`;
  if (uncounted === "newer")
    return `${heldSentence(held)} Later events may be missing. The numbers are places in the whole history.`;
  if (uncounted === "older")
    return (
      `${heldSentence(held)} Earlier events may be missing. ` +
      `The numbers count from the oldest event listed and are not places in the whole history.`
    );
  if (tl.olderCount <= 0) return null;
  const least = tl.olderCountIsFloor;
  return (
    `${heldSentence(held, tl.olderCount + held.length, least)} Earlier events are left out. ` +
    (least
      ? "The numbers count from that least total, so an event can stand later in the whole history than its number."
      : "The numbers are places in the whole history.")
  );
}

const CSV_WHOLE = "The CSV holds every event.";

/** A history held whole, each event at its place in it. */
function wholeList(sortedEvents: BaseActivityEvent[]): Pick<PositionExportsInput, "tl" | "uncounted"> {
  const at = new Map(sortedEvents.map((e, i) => [e.id, i + 1]));
  return {
    tl: { sortedEvents, eventNumberOf: (e) => at.get(e.id) ?? 0, olderCount: 0, olderCountIsFloor: false },
    uncounted: null,
  };
}

function markdown(p: PositionExportsInput, most: number): string {
  const { tl, adds } = p;
  const moved = p.listed ?? p.moved ?? movedByEvent;
  const held = tl.sortedEvents;
  const { origin, pathname, search } = window.location;
  const block = document.querySelector("[data-first-view-block]")?.getAttribute("data-first-view-block");
  const chain = Object.values(CHAINS).find((c) => c.slug === pathname.split("/")[1]);
  const rows = held.slice(-most);
  const cut = cutSentence(p);
  const total = `${tl.olderCountIsFloor ? "at least " : ""}${n(tl.olderCount + held.length)}`;
  const listed = n(rows.length);
  const heading =
    held.length === 0
      ? "none"
      : p.uncounted
        ? `${listed} listed, the whole count not known, oldest first`
        : rows.length < held.length || cut
          ? `the newest ${listed} of ${total}, oldest first`
          : `all ${listed}, oldest first`;
  const drawn = document.querySelector("[data-first-view-stack]");
  const notes = new Set(p.told ? overviewNotes(drawn) : []);
  const told = p.told?.(notes) ?? [];
  const carried = told.reduce((sum, e) => sum + (e.last && e.n ? e.last - e.n + 1 : 1), 0);
  const counted = p.uncounted || tl.olderCountIsFloor ? null : tl.olderCount + held.length;
  const said = sentencesNote(carried, rows.length, counted, cut == null || p.whole != null);
  const out = [
    `# ${p.title}`,
    "",
    `> Snapshot of [this Rails page](${origin}${pathname}${search}) taken ${fmtUtc(Date.now() / 1000)}` +
      `${block ? `, its figures read at block ${n(Number(block))}` : ""}. ` +
      `"${NOT_READ}" marks a figure the page has no answer for. ${said ? `${said} ` : ""}Not financial advice.`,
    "",
    ...(chain ? [`- **Network:** ${chain.name}`] : []),
    `- **Status:** ${p.status}`,
    ...(p.wallet ? [`- **Wallet:** ${p.wallet}`] : []),
    "",
    "## Overview",
    "",
    ...(overviewMarkdown(drawn, p.told != null) ?? ["This page does not draw an overview."]),
    ...(p.told && !p.noMore ? ["", ...moreMarkdown(drawn)] : []),
    ...(p.tables?.() ?? []),
    "",
    ...sentencesMarkdown(told),
    ...notesMarkdown(notes, TERM_NOTES),
  ];
  if (p.historyNotRead) return [...out, `## Events (${NOT_READ})`, "", p.historyNotRead, ""].join("\n");
  out.push(`## Events (${heading})`, "");
  if (cut) out.push(cut, "");
  if (rows.length < held.length)
    out.push(p.whole ? CSV_WHOLE : `The CSV has all ${n(held.length)} events the page holds.`, "");
  if (p.listNote) out.push(p.listNote, "");
  if (rows.length > 0) {
    const amounts = (e: BaseActivityEvent): MovedAmount[] => {
      if (!adds) return moved(e);
      const into = adds(e);
      return moved(e).map((a) => (a.sign ? { ...a, sign: into == null ? undefined : into ? "+" : "-" } : a));
    };
    const head = amountsHead(rows.flatMap(amounts), adds ? "position" : "wallet", "−");
    out.push(`| # | Date | Action | ${head} |${txHead()}`, `|---|------|--------|---------|${txRule()}`);
    for (const e of rows)
      out.push(
        `| ${tl.eventNumberOf(e) || "—"} | ${fmtUtc(e.timestamp)} | ${actionCell(e, cell(exportActionLabel(e)))} | ` +
          `${cell(amounts(e).map(amountWords).join("; ")) || "none moved"} |${txTail(e)}`,
      );
    out.push("");
  }
  return out.join("\n");
}

function csv(p: PositionExportsInput): string {
  const { tl, moved = movedByEvent } = p;
  const said = [cutSentence(p), p.listNote].filter(Boolean).join(" ");
  // What is missing stands where the older rows would.
  const lead = said ? [["", "", "", said, "", "", "", ""]] : [];
  const rows = tl.sortedEvents.map((e) => [
    tl.eventNumberOf(e),
    isoDate(e.timestamp),
    e.blockNumber,
    exportActionLabel(e),
    e.wallet,
    moved(e).map(amountCsv).join("; "),
    e.txHash,
    e.etherscanUrl,
  ]);
  const amounts = amountsHead(tl.sortedEvents.flatMap(moved), "wallet", "-");
  const head = ["#", "Date (UTC)", "Block", "Action", "Wallet", amounts, "Tx Hash", "Explorer"];
  return [head, ...lead, ...rows]
    .map((r) => r.map((v) => csvCell(typeof v === "string" ? textCell(v) : v)).join(","))
    .join("\r\n");
}

/** The ⋮'s export rows for the page. Both files are built at the press. */
export function positionExports(p: PositionExportsInput): PositionExports {
  const { whole } = p;
  const scopeNote = [cutSentence(p), whole && CSV_WHOLE, p.historyNotRead].filter(Boolean).join(" ");
  let got: WholeHistory | null = null;
  return {
    buildMarkdown: () => fitRows(MARKDOWN_EVENT_ROWS, (most) => markdown(p, most)),
    buildCsv: () => csv(got ? { ...p, ...wholeList(got.events), moved: got.moved ?? p.moved } : p),
    ...(whole
      ? {
          fetchAllEvents: async () => {
            got = await whole();
            return { events: got.events, missing: got.missing };
          },
        }
      : {}),
    events: p.tl.sortedEvents,
    csvFilename: p.csvFilename,
    ...(scopeNote ? { scopeNote } : {}),
  };
}
