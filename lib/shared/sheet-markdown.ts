// An event's Figures as Markdown, from the sheet its card draws
// (components/shared/event-sheet.tsx): the same rows, words and reasons, each
// amount with every digit its receipt holds (ui-jobs 1244).

import type { ReactNode } from "react";
import {
  SHEET_WORDS,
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
  `- **${words(r.label)}:** ${amounts(r) || "no figure"}${r.note ? `, ${noted(words(r.note))}` : ""}`;

const stat = ({ label, value, tip }: SheetStat): string =>
  `- **${words(label)}:** ${
    "pending" in value
      ? "not loaded"
      : "none" in value
        ? `${value.none || "no figure"}${value.why ? ` (${value.why})` : ""}`
        : figure(value)
  }${tip ? ` — ${tip}` : ""}`;

const PANEL = { risk: "Risk", limits: "Limits", "to-date": "To date" } as const;

/** What the carry-forward rows' names mean, for a reader without the page. */
const legend = (last: boolean): string =>
  `${last ? `${SHEET_WORDS.last} is the balance once the previous event had run. ` : ""}${SHEET_WORDS.before} is the balance just before this one, and ${SHEET_WORDS.after} the balance just after it. The lines between them are what changed.`;

/** The sheet's sides, then its panels, each under its name. */
export function sheetMarkdown(sheet: EventSheet): string[] {
  const out: string[] = [];
  const block = (name: string, lines: string[]) => lines.length > 0 && out.push(`### ${name}`, "", ...lines, "");
  if (sheet.sides.some((s) => s.before))
    out.push(legend(sheet.sides.some((s) => s.carry.some((r) => r.key === "last"))), "");
  const levels = sheet.panels.filter((p) => p.panel !== "to-date").map((p) => p.name ?? PANEL[p.panel]);
  if (levels.length) out.push(`The figures under ${levels.join(" and ")} stand after this event.`, "");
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
  for (const p of sheet.panels) block(p.name ?? PANEL[p.panel], [...p.rows, ...(p.breakdown ?? [])].map(stat));
  for (const f of sheet.footnotes ?? []) out.push(`${amounts(f)} ${f.words}`, "");
  if (sheet.note) out.push(words(sheet.note), "");
  return out;
}
