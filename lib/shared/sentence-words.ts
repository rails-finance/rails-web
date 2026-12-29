// A sentence's words from the node a card draws, read without drawing it: the
// exports word events that are not on screen, and an event page's browser title
// is made on the server. Server-safe. The words drawn on screen are
// drawn-words.ts's. (ui-jobs 1244)

import { Fragment, isValidElement, type ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { composeBullets, splitFirstSentence, type ClauseInput } from "@/lib/shared/explainer-prose";
import { tidyProse } from "@/lib/shared/prose-lines";
import { formatNumber, formatTinyNonZero } from "@/lib/utils/format";
import { formatCompact, formatHeadlineAmount } from "@/lib/shared/format-compact";

/** One line of prose: single spaces, none before a stop, no bullet's mark. */
export const tidyLine = (line: string): string => tidyProse(line.replace(/\s+/g, " ")).replace(/\n+/g, " ");

interface Said {
  children?: ReactNode;
  address?: unknown;
  label?: unknown;
  txHash?: unknown;
  note?: unknown;
}

const amountWords = ({ value, format, symbol }: { value: number; format?: string; symbol?: string }): string =>
  format === "compact"
    ? formatCompact(value)
    : format === "headline"
      ? formatHeadlineAmount(value, symbol)
      : format === "tiny"
        ? formatTinyNonZero(value)
        : formatNumber(value);

/** `unknown` where an element draws words this cannot know: null, or "" for a
 *  title. `notes` takes the key of each note a marked word opens
 *  (components/shared/term.tsx). */
function read(node: ReactNode, notes?: Set<string>, unknown: "" | null = null): string | null {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) {
    let out = "";
    for (const part of node) {
      const said = read(part, notes, unknown);
      if (said == null) return null;
      out += said;
    }
    return out;
  }
  if (!isValidElement<Said>(node)) return unknown;
  if (node.type === AmountText) return amountWords(node.props as Parameters<typeof amountWords>[0]);
  const { children, address, label, txHash, note } = node.props;
  if (typeof note === "string") notes?.add(note);
  if (children != null) return read(children, notes, unknown);
  if (typeof address === "string")
    return typeof label === "string" && label ? label : `${address.slice(0, 6)}…${address.slice(-4)}`;
  if (typeof txHash === "string") return `${txHash.slice(0, 8)}…${txHash.slice(-4)}`;
  return typeof node.type === "string" || typeof node.type === "symbol" ? "" : unknown;
}

/** The node's words on one line, or null where a part of it draws words of its
 *  own: a sentence is never given with a hole in it. */
export function sentenceWords(node: ReactNode, notes?: Set<string>): string | null {
  const said = read(node, notes);
  return said == null ? null : tidyLine(said);
}

/** The items a list draws, or a component given them as `items`; null where a
 *  component draws words of its own. */
function listed(node: ReactNode): ReactNode[] | null {
  if (node == null || typeof node === "boolean") return [];
  if (Array.isArray(node)) {
    const out: ReactNode[] = [];
    for (const part of node) {
      const items = listed(part);
      if (items == null) return null;
      out.push(...items);
    }
    return out;
  }
  if (!isValidElement<Said & { items?: ReactNode[] }>(node)) return [node];
  const { children, items } = node.props;
  if (items) return items;
  if (node.type === "ul" || node.type === "div" || node.type === Fragment) return listed(children);
  return typeof node.type === "string" ? [children] : null;
}

/** The sentences of an Explanation as its card draws it; null where one cannot
 *  be read. */
export function explanationWords(
  { first, body }: { first?: ReactNode; body?: ReactNode },
  notes?: Set<string>,
): string[] | null {
  const items = listed(body);
  if (items == null) return null;
  const said = [first, ...items].map((s) => sentenceWords(s, notes));
  return said.includes(null) ? null : said.filter((s): s is string => !!s);
}

/** An event's sentences as its card lists them; null where one cannot be read. */
export function clauseWords(clauses: ClauseInput[], notes?: Set<string>): string[] | null {
  const out: string[] = [];
  for (const item of composeBullets(clauses)) {
    const said = sentenceWords(item, notes);
    if (said == null) return null;
    if (said) out.push(said);
  }
  return out;
}

/** The teaser's first sentence, for the event page's browser title (rails-ops
 *  decision 0045, "Ruled since"); null where it has none. */
export const firstSentenceText = (teaser: ReactNode | null | undefined): string | null =>
  (teaser != null && tidyLine(read(splitFirstSentence(teaser).head, undefined, "") ?? "")) || null;
