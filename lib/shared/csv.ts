// The one place the site writes a CSV. Every file goes through `csvFile`: the
// menus take a `CsvFile`, which nothing else can make, and check:csv refuses a
// cast to it, a second "text/csv" writer and a page's quoting.
// Imports are relative, so a test can load this without the app's paths.

import { withoutExponent } from "../utils/format";

declare const made: unique symbol;
/** A CSV's text, made by `csvFile`. */
export type CsvFile = string & { readonly [made]: true };

export type CsvValue = string | number | boolean | undefined | null;

/** A number as a spreadsheet reads one: a sign, digits with or without
 *  thousands commas, a decimal part, an exponent, a percent sign. */
const NUMBER = /^[+-]?(?:\d{1,3}(?:,\d{3})+(?:\.\d*)?|\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%?$/i;

/** What a spreadsheet can run as a formula: = + - @ or its full-width form,
 *  after any spaces or unseen characters; or a cell opening with a tab or a
 *  line break. */
const FORMULA = /^(?:[\t\r\n]|[\s\p{Cc}\p{Cf}]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/u;

const marked = (s: string): string => (FORMULA.test(s) && !NUMBER.test(s) ? `'${s}` : s);

/** A token's symbol is whatever its contract answers, so text a spreadsheet
 *  could run as a formula takes a leading ' and is read as text. A number keeps
 *  its sign and still adds up. Each part after a semicolon, a tab or a line
 *  break is marked too: a spreadsheet set to split on semicolons, as in much of
 *  Europe, starts a cell there. */
const guarded = (s: string): string =>
  marked(s)
    .split(/([;\t\r\n] *)/)
    .map((part, i) => (i > 0 && i % 2 === 0 ? marked(part) : part))
    .join("");

/** One cell: the guard first, then RFC 4180 quoting where the text holds a
 *  comma, a quote or a line break. */
export function csvCell(value: CsvValue): string {
  if (value == null) return "";
  const s = guarded(typeof value === "number" ? withoutExponent(String(value)) : String(value));
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row, with no line end. */
export const csvLine = (cells: readonly CsvValue[]): string => cells.map(csvCell).join(",");

/** A whole file: the header row, then the rows. */
export const csvFile = (
  head: readonly string[],
  rows: readonly (readonly CsvValue[])[],
  lineEnd: "\n" | "\r\n" = "\n",
): CsvFile => [head, ...rows].map(csvLine).join(lineEnd) as CsvFile;

/** A download's name. A token's symbol can stand in it, so whatever is not a
 *  letter, a digit, a currency sign or one of . _ - becomes a dash, and the name
 *  opens with none of those three. */
export const csvFileName = (name: string): string =>
  name
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}\p{Sc}._-]+/gu, "-")
    .replace(/^[._-]+/, "");
