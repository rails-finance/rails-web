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

const ROOT_TAG = /^(html|body|:root|\*)(?![\w-])/i;

/** Whether a compound selector can be the root: `html.dark`, `:is(html, a)`. */
const onRoot = (compound) =>
  ROOT_TAG.test(compound) ||
  [...compound.matchAll(/:(?:is|where)\(([^()]*)\)/gi)].some((m) =>
    m[1].split(",").some((s) =>
      onRoot(
        s
          .trim()
          .split(/[\s>+~]+/)
          .at(-1),
      ),
    ),
  );

/** The selector of the rule around `at`, or null outside every rule. */
function ruleAround(code, at) {
  let deep = 0;
  for (let i = at - 1; i >= 0; i--) {
    if (code[i] === "}") deep++;
    else if (code[i] === "{" && deep) deep--;
    else if (code[i] === "{") {
      const from = Math.max(code.lastIndexOf("{", i - 1), code.lastIndexOf("}", i - 1), code.lastIndexOf(";", i - 1));
      const selector = code.slice(from + 1, i).trim();
      if (!selector.startsWith("@")) return { selector, at: from + 1 };
    }
  }
  return null;
}

/** Whether `&` at `at` is the root: the rule around it is on one. */
function nestedOnRoot(code, at) {
  const rule = ruleAround(code, at);
  if (!rule) return false;
  return rule.selector.split(/,(?![^(]*\))/).some((s) => {
    const last = s
      .trim()
      .split(/[\s>+~]+(?![^([]*[)\]])/)
      .at(-1);
    return onRoot(last) || (last.startsWith("&") && nestedOnRoot(code, rule.at));
  });
}

/** An `<html>` or `<body>` tag's text, up to the `>` that closes it. */
function rootTags(code) {
  return [...code.matchAll(/<(?:html|body)\b/g)].map((m) => {
    let quote = "";
    let deep = 0;
    let i = m.index;
    for (; i < code.length; i++) {
      const c = code[i];
      if (quote) quote = c === quote ? "" : quote;
      else if (/["'`]/.test(c)) quote = c;
      else if (c === "{") deep++;
      else if (c === "}") deep--;
      else if (c === ">" && !deep) break;
    }
    return { at: m.index, text: code.slice(m.index, i) };
  });
}

/** Every page-wide `:has(` in a stylesheet's or a component's text, by line. A
 *  component can hold part of a selector, so there one that starts with `:has()`
 *  passes (`sheet` false); its `<html>` and `<body>` take no `has-[…]` class. */
export function pageHas(text, sheet = true) {
  // Comments go, with their line breaks kept so the lines still count.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const out = [];
  const add = (at, selector) => out.push({ line: code.slice(0, at).split("\n").length, selector });
  for (const m of code.matchAll(/:has\(/gi)) {
    // Back to where the compound selector starts, over any brackets in it.
    let i = m.index - 1;
    let deep = 0;
    for (; i >= 0; i--) {
      const c = code[i];
      if (c === ")" || c === "]") deep++;
      else if (c === "(" || c === "[") {
        if (deep) deep--;
        // `x:not(:has(…))` is on x.
        else if (!/:(not|is|where)$/i.test(code.slice(0, i))) break;
      } else if (!deep && /[\s,>+~{};"'`]/.test(c)) break;
    }
    const compound = code.slice(i + 1, m.index);
    // With nothing before it, it is on the root only where the selector starts:
    // `a :has(…)` and `a { :has(…) }` are on what a holds.
    const bare =
      sheet && compound === "" && /(^|[,{};])$/.test(code.slice(0, i + 1).trimEnd()) && !ruleAround(code, m.index);
    if (bare || onRoot(compound) || (sheet && compound.startsWith("&") && nestedOnRoot(code, m.index)))
      add(m.index, `${compound}:has(…)`);
  }
  if (!sheet)
    for (const t of rootTags(code)) if (/has-\[|:has\(/.test(t.text)) add(t.at, `${t.text.slice(0, 5)} class has-[…]`);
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
        failures.push(`${path.relative(ROOT, file)}:${f.line}  ${f.selector}`);
  if (failures.length) {
    console.error(`check:page-has — ${failures.length} page-wide :has() (use lib/shared/page-marks.ts):\n`);
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log("check:page-has — no :has() on html, body or :root");
}
