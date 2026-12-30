// A sheet whose figures are its whole block's (ui-jobs 1356): read just before
// the block and just after it, where the block holds more than one of the
// position's events. Its labels, tips and receipts name the block; the families
// write theirs for an event alone in its block.

import { isValidElement } from "react";
import type { ReceiptNote } from "@/components/shared/provenance";
import { BLOCK_SHEET_WORDS, type EventSheet } from "@/components/shared/event-sheet";

const EVENT = "(?:event|transaction)";
// "Once this event was done" has no block form a swap can give: a note states
// its sentence for the block (`ofBlock`).
const DONE = "(?<!\\bonce )";
const THIS: readonly (readonly [RegExp, string])[] = [
  [new RegExp(`\\b(t)his ${EVENT}['’]s block\\b`, "gi"), "$1his block"],
  [new RegExp(`\\b(before|after|at) this ${EVENT}\\b(?!['’])`, "gi"), "$1 this block"],
  [new RegExp(`\\b(t)his ${EVENT}['’]s\\b`, "gi"), "$1his block's"],
  [new RegExp(`${DONE}\\b(t)his ${EVENT} (?:was|has)\\b`, "gi"), "$1his block's events have"],
  [new RegExp(`${DONE}\\b(t)his ${EVENT}\\b`, "gi"), "$1his block's events"],
  [/\b(before|after|where) the transaction\b/gi, "$1 the block"],
  [/\bin the same transaction\b/gi, "in the same block"],
];

export const blockWords = (text: string): string => THIS.reduce((t, [from, to]) => t.replace(from, to), text);

function named<T>(x: T): T {
  if (typeof x === "string") return blockWords(x) as T;
  if (x == null || typeof x !== "object" || isValidElement(x)) return x;
  if (Array.isArray(x)) return x.map(named) as T;
  if (Object.getPrototypeOf(x) !== Object.prototype) return x;
  if ("says" in x && "ofBlock" in x) {
    const { ofBlock, ...note } = x as unknown as ReceiptNote;
    return { ...note, says: ofBlock } as T;
  }
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, named(v)])) as T;
}

/** `sheet` named for its block, where that holds `events` of the position's.
 *  `rowsOwn`: its rows are its event's logs, and keep their words. */
export function wholeBlock(sheet: EventSheet, block: number | string, events = 1, rowsOwn = false): EventSheet {
  if (events < 2) return sheet;
  const { sides, ...rest } = named(sheet);
  return {
    ...rest,
    levelsOf: "block",
    sides: sides.map((s, i) => ({
      ...s,
      ...(rowsOwn ? { rows: sheet.sides[i].rows, assets: sheet.sides[i].assets } : {}),
      after: BLOCK_SHEET_WORDS.after,
      untouched: BLOCK_SHEET_WORDS.untouched,
      ofBlock: { block: String(block), whole: true, ...(rowsOwn ? { rowsOwn } : {}) },
    })),
  };
}
