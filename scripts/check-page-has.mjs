/**
 * Static gate: no `:has()` on html, body or :root (ui-jobs 1249).
 *
 * There the browser re-checks the page's root at every change to the page,
 * which on a phone cost a position page a tenth or more of its opening. Set a
 * mark on the root from the component instead (lib/shared/page-marks.ts) and
 * write `html[data-<mark>] …`. A selector that starts with `:has()` is on every
 * element, the root among them, so it is refused too.
 *
 *   node scripts/check-page-has.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Every page-wide `:has(` in a stylesheet's or a component's text, by line. A
 *  component can hold part of a selector, so there one that starts with `:has()`
 *  passes (`sheet` false). */
export function pageHas(text, sheet = true) {
  // Comments go, with their line breaks kept so the lines still count.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const out = [];
  for (const m of code.matchAll(/:has\(/g)) {
    // Back to where the compound selector starts, over any brackets in it.
    let i = m.index - 1;
    let deep = 0;
    for (; i >= 0; i--) {
      const c = code[i];
      if (c === ")" || c === "]") deep++;
      else if (c === "(" || c === "[") {
        if (deep) deep--;
        // `x:not(:has(…))` is on x.
        else if (!/:(not|is|where)$/.test(code.slice(0, i))) break;
      } else if (!deep && /[\s,>+~{};"'`]/.test(c)) break;
    }
    const compound = code.slice(i + 1, m.index);
    // With nothing before it, it is on the root only where the selector starts:
    // `a :has(…)` is on what a holds, and a template's `${a}:has(…)` is on a.
    const bare = sheet && compound === "" && code[i] !== "}" && /(^|[,{};])$/.test(code.slice(0, i + 1).trimEnd());
    if (bare || /^(html|body|:root|\*)(?![\w-])/.test(compound))
      out.push({ line: code.slice(0, m.index).split("\n").length, selector: `${compound}:has(` });
  }
  return out;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && !e.name.startsWith(".")) yield* walk(p);
    } else if (/\.(css|tsx)$/.test(e.name)) yield p;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const failures = [];
  for (const d of ["app", "components", "lib"])
    for (const file of walk(path.join(ROOT, d)))
      for (const f of pageHas(fs.readFileSync(file, "utf8"), file.endsWith(".css")))
        failures.push(`${path.relative(ROOT, file)}:${f.line}  ${f.selector}…)`);
  if (failures.length) {
    console.error(`check:page-has — ${failures.length} page-wide :has() (use lib/shared/page-marks.ts):\n`);
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log("check:page-has — no :has() on html, body or :root");
}
