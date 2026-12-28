// An event's Figures as Markdown, from the sheet its card draws
// (components/shared/event-sheet.tsx): the same rows, words and reasons, each
// amount with every digit its receipt holds (ui-jobs 1244).

import type { ReactNode } from "react";
import type { EventSheet, SheetFigure, SheetRow, SheetStat } from "@/components/shared/event-sheet";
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

const row = (r: SheetRow): string =>
  `- **${words(r.label)}:** ${amounts(r) || "no figure"}${r.note ? `, ${words(r.note).replace(/^· /, "")}` : ""}`;

const stat = ({ label, value }: SheetStat): string =>
  `- **${words(label)}:** ${
    "pending" in value
      ? "not loaded"
      : "none" in value
        ? `${value.none || "no figure"}${value.why ? ` (${value.why})` : ""}`
        : figure(value)
  }`;

const PANEL = { risk: "Risk", limits: "Limits", "to-date": "To date" } as const;

/** The sheet's sides, then its panels, each under its name. */
export function sheetMarkdown(sheet: EventSheet): string[] {
  const out: string[] = [];
  const block = (name: string, lines: string[]) => lines.length > 0 && out.push(`### ${name}`, "", ...lines, "");
  for (const s of sheet.sides) {
    const total = "none" in s.total ? null : s.total;
    const after = amounts({ amount: s.totalAmount, usd: total ?? undefined });
    const held = s.assets && s.assets.length > 1 ? s.assets.map(row) : [];
    block(s.name ?? (s.side === "debt" ? "Debt" : "Collateral"), [
      ...s.carry.flatMap((r) => [row(r), ...(r.sub ?? []).map((x) => `  ${row(x)}`)]),
      ...(s.before ? [row(s.before)] : []),
      ...s.rows.map(row),
      ...(after || "none" in s.total
        ? [
            `- **${s.after ?? "After this event"}:** ${after || ("none" in s.total && s.total.none) || "no figure"}${after && "none" in s.total && s.total.none ? ` (${s.total.none})` : ""}`,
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
