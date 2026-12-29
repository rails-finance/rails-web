// An event's Figures as Markdown where its card draws cells and no sheet
// (components/shared/event-cells.tsx), as sheet-markdown.ts does for a sheet.

import { isValidElement, type ReactNode } from "react";
import type { EventCells, EventCellSpec, EventFigure } from "@/components/shared/event-cells";
import { exactText } from "@/lib/shared/overview-markdown";
import { sentenceWords, tidyLine } from "@/lib/shared/sentence-words";
import { formatExactDecimal, formatUsdValue } from "@/lib/utils/format";

const NUMBER = /^[+\-−]?[\d,]+(\.\d+)?$/;

interface Drawn {
  children?: ReactNode;
  /** `Prov` and `ExactTip` hold the figure with every digit. */
  value?: unknown;
  exact?: unknown;
  text?: unknown;
  /** A stat's, where it is no number ("#5302"). */
  shown?: unknown;
  /** A dollar chip's. */
  usd?: { value?: unknown };
  /** A link to an explorer, its label shortened. */
  explorer?: { value?: unknown };
}

/** What a node says, its figures with every digit held; null where a part of
 *  it draws words this cannot know. */
function said(node: ReactNode): string | null {
  if (Array.isArray(node)) {
    const parts = node.map(said);
    return parts.includes(null) ? null : parts.join("");
  }
  if (!isValidElement<Drawn>(node)) return sentenceWords(node) === null ? null : plain(node);
  const { children, value, exact, shown, text = shown, usd, explorer } = node.props;
  if (typeof explorer?.value === "string") return explorer.value;
  const held = [exact, value].find((x): x is string => typeof x === "string" && NUMBER.test(x.trim()));
  if (held != null) {
    const drawn = typeof text === "string" ? text : children != null ? said(children) : null;
    return drawn == null ? formatExactDecimal(held.replace(/,/g, "")) : exactText(drawn, { exact: held, symbol: null });
  }
  if (typeof usd?.value === "number") return formatUsdValue(usd.value);
  if (children != null) return said(children);
  return typeof text === "string" ? text : sentenceWords(node);
}
/** A text node, its spaces kept: the words beside it follow on. */
const plain = (node: ReactNode): string => (typeof node === "string" || typeof node === "number" ? String(node) : "");

/** The node's words; what cannot be read says so. */
const words = (node: ReactNode): string => {
  const line = said(node);
  return line == null ? "not copied" : tidyLine(line);
};

function figure(f: EventFigure, unit: string | undefined): string {
  const symbol = f.symbol ?? unit ?? null;
  const held = f.value ?? (f.n != null ? String(Math.abs(f.n)) : null);
  const drawn = words(f.text);
  const text = held == null ? drawn : exactText(drawn, { exact: held, symbol });
  // Words ("None") take no token; a number does.
  const named = symbol && /\d$/.test(text) && !text.includes(symbol) ? `${text} ${symbol}` : text;
  return `${f.sign ?? ""}${named}`;
}

function cell(c: EventCellSpec): string {
  const v = c.value;
  const stated = v.unread
    ? `not read (${v.unread})`
    : v.none
      ? v.none
      : [
          v.before && figure(v.before, v.icon),
          v.lead != null && words(v.lead),
          v.closed ?? (v.after && figure(v.after, v.icon)),
        ]
          .filter(Boolean)
          .join(" → ");
  const lines = v.lines?.map(words).join("; ");
  const usd =
    c.kind === "ledger" && c.usd
      ? [c.usd.before, c.usd.after]
          .filter((x) => x != null && x !== false && x !== "")
          .map(words)
          .join(" → ")
      : // A chip is the amount's dollars or its token's icon, which has no words.
        tidyLine((v.chip && said(v.chip)) || "");
  const under = (c.sub ?? []).map((s) => words(s.content)).filter(Boolean);
  return `- **${c.label}:** ${[stated, lines].filter(Boolean).join("; ") || "no figure"}${usd && ` (${usd})`}${under.map((u) => `; ${u}`).join("")}`;
}

export function cellsMarkdown(cells: EventCells): string[] {
  if ("pending" in cells) return cells.pending.map((c) => `- **${c.label}:** not loaded`);
  if ("none" in cells) return [`${cells.none.replace(/\.$/, "")}.`];
  return cells.map(cell);
}
