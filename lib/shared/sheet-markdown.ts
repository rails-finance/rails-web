// An event's Figures as Markdown, from the sheet its card draws
// (components/shared/event-sheet.tsx): the same rows, words and reasons, each
// amount with every digit its receipt holds (ui-jobs 1244).

import type { ReactNode } from "react";
import {
  BLOCK_SHEET_WORDS,
  SHEET_WORDS,
  TX_SHEET_WORDS,
  type EventSheet,
  type SheetFigure,
  type SheetRow,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { exactText } from "@/lib/shared/overview-markdown";
import { sentenceWords } from "@/lib/shared/sentence-words";

/** The words of a cell; what cannot be read says so and is never left blank. */
const words = (node: ReactNode): string => sentenceWords(node) ?? "not copied";

function figure(f: Pick<SheetFigure, "text" | "value" | "symbol">): string {
  const drawn = words(f.text);
  return f.value == null ? drawn : exactText(drawn, { exact: f.value, symbol: f.symbol ?? null });
}

function amounts({ amount, usd }: Pick<SheetRow, "amount" | "usd">): string {
  const token = amount && figure(amount);
  const named = token && amount.symbol && !token.includes(amount.symbol) ? `${token} ${amount.symbol}` : token;
  const dollars = usd && words(usd.text);
  return [named, dollars && (named ? `(${dollars})` : dollars)].filter(Boolean).join(" ");
}

/** A row's muted words; a price alone says what it is. */
const noted = (note: string): string => note.replace(/^· /, "").replace(/^\$[\d.,]+$/, "at $& each");

const row = (r: SheetRow): string =>
  `- **${words(r.label)}:** ${amounts(r) || "no figure"}${r.note ? `, ${noted(words(r.note))}` : ""}${r.copied ? `, ${r.copied}` : ""}`;

const stat = ({ label, value, tip }: SheetStat): string =>
  `- **${words(label)}:** ${
    "pending" in value
      ? "not loaded"
      : "none" in value
        ? `${value.none || "no figure"}${value.why ? ` (${value.why})` : ""}`
        : figure(value)
  }${tip ? ` — ${tip}` : ""}`;

/** Why a row has no figure, in its short words and in full; null where it has one. */
const gap = ({ value, absent }: SheetStat): { short: string; why: string } | null =>
  "pending" in value
    ? { short: "Not loaded", why: "" }
    : "none" in value
      ? { short: /\w/.test(value.none) ? value.none : "No figure", why: value.why ?? absent ?? "" }
      : null;

/** A section's rows, those with no figure for one reason on one line: the
 *  reason's short words, the rows' names, and the reason in full once. What
 *  such a row would have measured goes unsaid. A row alone keeps its line. */
function stats(rows: SheetStat[]): string[] {
  const gaps = rows.map(gap);
  const together = (g: NonNullable<ReturnType<typeof gap>>) =>
    rows.filter((_, j) => gaps[j]?.short === g.short && gaps[j].why === g.why);
  return rows.flatMap((r, i) => {
    const g = gaps[i];
    const same = g ? together(g) : [];
    if (!g || same.length < 2) return [stat(r)];
    if (same[0] !== r) return [];
    const names = same.map((x) => words(x.label));
    const list = names.join(names.some((n) => n.includes(",")) ? "; " : ", ");
    return [`- **${g.short}:** ${list}.${g.why && ` ${g.why.replace(/^It needs /, "They need ")}`}`];
  });
}

const PANEL = { risk: "Risk", limits: "Limits", "to-date": "To date" } as const;

/** What the carry-forward rows' names mean, for a reader without the page. */
function legend({ sides, txEvents }: EventSheet): string {
  const shown = sides.filter((s) => s.before);
  const last = sides.some((s) => s.carry.some((r) => r.key === "last"));
  const events = shown.some((s) => !s.ofBlock?.whole);
  const block = shown.some((s) => s.ofBlock?.whole);
  const names = txEvents ? TX_SHEET_WORDS : SHEET_WORDS;
  return [
    last && `${SHEET_WORDS.last} is the balance once the previous event had run.`,
    events &&
      `${names.before} is the balance just before ${txEvents ? "the whole transaction" : "this one"}, and ${names.after} the balance just after it.`,
    events && txEvents && "The transaction holds more than one of the account's events.",
    block &&
      `${BLOCK_SHEET_WORDS.before} is the balance just before the whole block, and ${BLOCK_SHEET_WORDS.after} the balance just after it. The block holds more than one of the position's events.`,
    "The lines between them are what changed.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The sheet's sides, then its panels, each under its name. */
export function sheetMarkdown(sheet: EventSheet): string[] {
  const out: string[] = [];
  const block = (name: string, lines: string[]) => lines.length > 0 && out.push(`### ${name}`, "", ...lines, "");
  if (sheet.sides.some((s) => s.before)) out.push(legend(sheet), "");
  const levels = sheet.panels.filter((p) => p.panel !== "to-date");
  const named = (name: (p: (typeof levels)[number]) => string) => levels.map(name).join(" and ");
  if (levels.length)
    out.push(
      sheet.levelsOf
        ? `${named((p) => PANEL[p.panel])} stand after the whole block, which holds more than one of the position's events.`
        : `The figures under ${named((p) => p.name ?? PANEL[p.panel])} stand after this ${sheet.txEvents ? "transaction" : "event"}.`,
      "",
    );
  for (const s of sheet.sides) {
    const total = "none" in s.total ? null : s.total;
    const after = amounts({ amount: s.totalAmount, usd: total ?? undefined });
    const held = s.assets && s.assets.length > 1 ? s.assets.map(row) : [];
    block(s.name ?? (s.side === "debt" ? "Debt" : "Collateral"), [
      ...s.carry.flatMap((r) => [row(r), ...(r.sub ?? []).map((x) => `  ${row(x)}`)]),
      ...(s.before ? [row(s.before)] : []),
      ...s.rows.map(row),
      // A side with neither an amount nor a reason draws no total.
      ...(after || ("none" in s.total && s.total.none)
        ? [
            `- **${s.after ?? "After this event"}:** ${after || ("none" in s.total && s.total.none)}${after && "none" in s.total && s.total.none ? ` (${s.total.none})` : ""}`,
          ]
        : []),
      ...held.map((l) => `  ${l}`),
    ]);
  }
  for (const p of sheet.panels) block(p.name ?? PANEL[p.panel], stats([...p.rows, ...(p.breakdown ?? [])]));
  for (const f of sheet.footnotes ?? []) out.push(`${amounts(f)} ${f.words}`, "");
  if (sheet.note) out.push(words(sheet.note), "");
  return out;
}
