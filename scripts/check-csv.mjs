/**
 * Static gate: every CSV is written by lib/shared/csv.ts (ui-jobs 1312).
 *
 * A token's symbol is whatever its contract answers, and a spreadsheet runs one
 * that opens like a formula. `csvFile` guards each cell, header included, and
 * the menus take only what it makes (`CsvFile`), so the typecheck refuses a
 * page's hand-joined text. Refused here, outside that file: a cast to
 * `CsvFile`, a "text/csv" writer, the doubling of quotes, and a function named
 * as a CSV serialiser.
 *
 *   node scripts/check-csv.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOME = "lib/shared/csv.ts";
/** Where a finished file is handed over: the two menus and the queued file. */
const WRITERS = new Set([
  "components/shared/export-menu.tsx",
  "components/shared/section-menu.tsx",
  "app/api/exports/[id]/download/route.ts",
]);

const RULES = [
  { what: "a cast to CsvFile", re: /\bas\s+(?:[\w.]+\.)?CsvFile\b|<CsvFile>\s*[(`"'\w]/g },
  { what: 'a "text/csv" writer', re: /text\/(?:csv|tab-separated-values)/g, except: WRITERS },
  { what: "quotes doubled by hand", re: /replace(?:All)?\(\s*(?:\/"\/g?|'"'|"\\""|`"`)\s*,\s*(?:'""'|"\\"\\""|`""`)/g },
  {
    what: "a second CSV serialiser",
    re: /\b(?:const|let|function)\s+(?:csvCell|csvEscape|csvQuote|escapeCsv\w*|quoteCsv\w*|toCsv\w*|textCell)\b/g,
  },
];

/** What `file`'s text writes of a CSV itself, by line. */
export function csvFaults(text, file = "") {
  if (file === HOME) return [];
  // Comments go, with their line breaks kept so the lines still count.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/^(\s*)\/\/.*$/gm, "$1");
  return RULES.flatMap(({ what, re, except }) =>
    except?.has(file)
      ? []
      : [...code.matchAll(re)].map((m) => ({ line: code.slice(0, m.index).split("\n").length, what })),
  );
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && !e.name.startsWith(".")) yield* walk(p);
    } else if (/\.tsx?$/.test(e.name)) yield p;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const failures = [];
  for (const d of ["app", "components", "lib"])
    for (const p of walk(path.join(ROOT, d))) {
      const file = path.relative(ROOT, p);
      for (const f of csvFaults(fs.readFileSync(p, "utf8"), file)) failures.push(`${file}:${f.line}  ${f.what}`);
    }
  if (failures.length) {
    console.error(`check:csv — ${failures.length} outside ${HOME} (use its csvFile):\n`);
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log(`check:csv — every CSV is written by ${HOME}`);
}
