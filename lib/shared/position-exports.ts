// A position page's Copy as Markdown and Download CSV (ui-jobs 1238), one
// builder for the pages whose family has no serializer of its own. The figures
// are the overview's, as the page draws them (overview-markdown.ts); the rows
// are the timeline's, numbered as the timeline numbers them. A history the page
// holds only the newest part of says so in both files, and what the page did
// not read is "not read".

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { CHAINS } from "@/lib/shared/chains";
import { exportActionLabel } from "@/lib/shared/event-filter-helpers";
import { csvCell, isoDate } from "@/lib/shared/events-to-csv";
import { MARKDOWN_EVENT_ROWS } from "@/lib/shared/markdown-history";
import { movedByFlows, type MovedAmount } from "@/lib/shared/moved-amount";
import { NOT_READ, overviewMarkdown } from "@/lib/shared/overview-markdown";
import { actionCell, fmtUtc, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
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
  /** The end of the history the page does not hold and nothing counts, or the
   *  sentence for a cut that is at neither end. */
  uncounted?: "older" | "newer" | { said: string } | null;
  /** Why the page holds no event of a history it could not read. */
  historyNotRead?: string | null;
  /** What the list of events leaves out beside a cut. */
  listNote?: string | null;
  /** The page's tables, after the overview. */
  tables?: () => string[];
}

/** The page's own menu row takes these (`ExportMenuProps`). */
export interface PositionExports {
  buildMarkdown: () => string;
  buildCsv: () => string;
  events: BaseActivityEvent[];
  csvFilename: string;
  scopeNote?: string;
}

const n = (v: number) => v.toLocaleString("en-US");
const events = (v: number) => `${n(v)} event${v === 1 ? "" : "s"}`;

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

/** What the history the page holds leaves out, and what its numbers count
 *  from; null where it holds all of it. */
export function cutSentence({ tl, uncounted }: Pick<PositionExportsInput, "tl" | "uncounted">): string | null {
  const held = tl.sortedEvents.length;
  if (uncounted && typeof uncounted === "object") return uncounted.said;
  if (uncounted === "newer")
    return (
      `This list is cut short: it holds the oldest ${events(held)}. The newer ones were not read. ` +
      `The numbers are places in the whole history.`
    );
  if (uncounted === "older")
    return (
      `This list is cut short: it holds the newest ${events(held)}. The older ones were not read. ` +
      `The numbers count from the oldest event listed and are not places in the whole history.`
    );
  if (tl.olderCount <= 0) return null;
  const least = tl.olderCountIsFloor;
  return (
    `This list is cut short: it holds the newest ${n(held)} of ${least ? "at least " : ""}${events(tl.olderCount + held)}. ` +
    (least
      ? "The numbers count from that least total, so an event can stand later in the whole history than its number."
      : "The numbers are places in the whole history.")
  );
}

function markdown(p: PositionExportsInput): string {
  const { tl, moved = (e) => movedByFlows(e.flows) } = p;
  const held = tl.sortedEvents;
  const { origin, pathname, search } = window.location;
  const block = document.querySelector("[data-first-view-block]")?.getAttribute("data-first-view-block");
  const chain = Object.values(CHAINS).find((c) => c.slug === pathname.split("/")[1]);
  const rows = held.slice(-MARKDOWN_EVENT_ROWS);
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
  const out = [
    `# ${p.title}`,
    "",
    `> Snapshot of [this Rails page](${origin}${pathname}${search}) taken ${fmtUtc(Date.now() / 1000)}` +
      `${block ? `, its figures read at block ${n(Number(block))}` : ""}. ` +
      `"${NOT_READ}" marks a figure the page has no answer for. Not financial advice.`,
    "",
    ...(chain ? [`- **Network:** ${chain.name}`] : []),
    `- **Status:** ${p.status}`,
    ...(p.wallet ? [`- **Wallet:** ${p.wallet}`] : []),
    "",
    "## Overview",
    "",
    ...(overviewMarkdown(document.querySelector("[data-first-view-stack]")) ?? [
      "This page does not draw an overview.",
    ]),
    ...(p.tables?.() ?? []),
    "",
  ];
  if (p.historyNotRead) return [...out, `## Events (${NOT_READ})`, "", p.historyNotRead, ""].join("\n");
  out.push(`## Events (${heading})`, "");
  if (cut) out.push(cut, "");
  if (rows.length < held.length) out.push(`The CSV lists all ${n(held.length)} events the page holds.`, "");
  if (p.listNote) out.push(p.listNote, "");
  if (rows.length > 0) {
    out.push(`| # | Date | Action | Amounts |${txHead()}`, `|---|------|--------|---------|${txRule()}`);
    for (const e of rows)
      out.push(
        `| ${tl.eventNumberOf(e)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, cell(exportActionLabel(e)))} | ` +
          `${cell(moved(e).map(amountWords).join("; ")) || "none moved"} |${txTail(e)}`,
      );
    out.push("");
  }
  return out.join("\n");
}

const CSV_HEAD = ["#", "Date (UTC)", "Block", "Action", "Wallet", "Amounts", "Tx Hash", "Explorer"];

function csv(p: PositionExportsInput): string {
  const { tl, moved = (e) => movedByFlows(e.flows) } = p;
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
  return [CSV_HEAD, ...lead, ...rows]
    .map((r) => r.map((v) => csvCell(typeof v === "string" ? textCell(v) : v)).join(","))
    .join("\r\n");
}

/** The ⋮'s export rows for the page. Both files are built at the press. */
export function positionExports(p: PositionExportsInput): PositionExports {
  const scopeNote = [cutSentence(p), p.historyNotRead].filter(Boolean).join(" ");
  return {
    buildMarkdown: () => markdown(p),
    buildCsv: () => csv(p),
    events: p.tl.sortedEvents,
    csvFilename: p.csvFilename,
    ...(scopeNote ? { scopeNote } : {}),
  };
}
