// check:operands — every operand a receipt's formula names has a row under it
// (ui-jobs 1319). The rule is lib/shared/prov-untraced.ts, the one the receipt
// runs in development; this reads the source, so a receipt no page has opened is
// held to it too.
//
// Read: each object with a `formula`, and each call to a helper of the same file
// that puts one of its parameters there. Words behind a ${…} are left out on both
// sides. A receipt whose formula or rows are built elsewhere cannot be read here;
// the count of those is printed. One whose rows are built when it opens (`lazyProv`,
// `summedProv`) is made for real from saved positions (scripts/lib/built-receipts.mjs)
// and its own rows are read; a formula there that no saved position makes fails.
//
// scripts/receipt-operands-pending.mjs holds how many each file is allowed, and why.
// A file may not exceed its number, and one below it lowers it.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { untracedInputs } from "../lib/shared/prov-untraced.ts";
import { PENDING } from "./receipt-operands-pending.mjs";

const nameOf = (p) => (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null);
const propOf = (o, key) => o.properties.find((p) => nameOf(p) === key);
const valueOf = (p) => (p && ts.isShorthandPropertyAssignment(p) ? p.name : p?.initializer);
const each = (node, visit) => {
  visit(node);
  ts.forEachChild(node, (n) => each(n, visit));
};
const literal = (n) =>
  ts.isStringLiteralLike(n)
    ? n.text
    : ts.isTemplateExpression(n)
      ? n.head.text + n.templateSpans.map((s) => ` ${s.literal.text}`).join("")
      : null;

/** The helpers that build a receipt's rows when it opens. */
const BUILT = new Set(["lazyProv", "summedProv"]);
/** The function of the file's top level a node is in. */
const inFunction = (n) => {
  let name = "";
  for (let p = n.parent; p; p = p.parent)
    if (ts.isFunctionDeclaration(p) && p.name) name = p.name.text;
    else if (
      ts.isVariableDeclaration(p) &&
      ts.isIdentifier(p.name) &&
      p.initializer &&
      ts.isArrowFunction(p.initializer)
    )
      name = p.name.text;
  return name;
};

const paramAt = (fn, id) => fn.parameters.findIndex((p) => ts.isIdentifier(p.name) && p.name.text === id.text);

/** Every receipt a file writes: `{ line, formula, untraced }`, how many could not be read,
 *  and those whose rows are built when they open: `{ line, from, formula }`. */
export function receiptsOf(file, text) {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  /** A name's value where the file gives it one; null where it gives it more. */
  const consts = new Map();
  const helpers = new Map();
  each(src, (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      consts.set(n.name.text, consts.has(n.name.text) ? null : n.initializer);
      if (ts.isArrowFunction(n.initializer)) helpers.set(n.name.text, n.initializer);
    }
    if (ts.isFunctionDeclaration(n) && n.name) helpers.set(n.name.text, n);
  });
  /** helper → which of its parameters it writes as a row's label. */
  const labelAt = new Map();
  for (const [name, fn] of helpers)
    each(fn, (n) => {
      const label = ts.isObjectLiteralExpression(n) ? valueOf(propOf(n, "label")) : null;
      const at = label && ts.isIdentifier(label) ? paramAt(fn, label) : -1;
      if (at >= 0) labelAt.set(name, at);
    });
  /** The texts an expression can be, both arms of a ternary; null where it cannot be read. */
  const texts = (n, depth = 0) => {
    if (!n || depth > 5) return null;
    const lit = literal(n);
    if (lit != null) return [lit];
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) return texts(n.expression, depth + 1);
    if (ts.isConditionalExpression(n)) {
      const [a, b] = [texts(n.whenTrue, depth + 1), texts(n.whenFalse, depth + 1)];
      return a && b ? [...a, ...b] : null;
    }
    if (!ts.isIdentifier(n)) return null;
    return n.text === "undefined" ? [] : consts.get(n.text) ? texts(consts.get(n.text), depth + 1) : null;
  };
  /** A row's labels: written in it, or handed to a helper of this file that writes it; null where neither. */
  const rowLabels = (n, depth) => {
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) return rowLabels(n.expression, depth);
    if (ts.isObjectLiteralExpression(n)) return texts(valueOf(propOf(n, "label")));
    if (ts.isIdentifier(n) && consts.get(n.text) && depth < 5) return rowLabels(consts.get(n.text), depth + 1);
    if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return null;
    const at = labelAt.get(n.expression.text);
    return at == null ? null : texts(n.arguments[at]);
  };
  /** The labels a list of rows carries, both arms of a ternary; null where a row cannot be read. */
  const labels = (n, depth = 0) => {
    if (!n) return [];
    if (depth > 5) return null;
    if (ts.isIdentifier(n)) {
      if (n.text === "undefined") return [];
      return consts.get(n.text) ? labels(consts.get(n.text), depth + 1) : null;
    }
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) return labels(n.expression, depth + 1);
    if (ts.isConditionalExpression(n)) {
      const [a, b] = [labels(n.whenTrue, depth + 1), labels(n.whenFalse, depth + 1)];
      return a && b ? [...a, ...b] : null;
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "map") {
      const body = n.arguments[0] && ts.isArrowFunction(n.arguments[0]) ? n.arguments[0].body : null;
      return body && !ts.isBlock(body) ? rowLabels(body, depth + 1) : null;
    }
    if (!ts.isArrayLiteralExpression(n)) return null;
    const out = [];
    for (const e of n.elements) {
      const got = ts.isSpreadElement(e) ? labels(e.expression, depth + 1) : rowLabels(e, depth + 1);
      if (!got) return null;
      out.push(...got);
    }
    return out;
  };

  const found = [];
  const built = [];
  let unread = 0;
  const judge = (node, formula, inputs, open) => {
    const said = texts(formula);
    const rows = labels(inputs);
    if (!said || !rows || (open && !inputs)) return void unread++;
    // A path of calls ("stakeToken.asset() → wrapper.asset()") is no sum.
    if (said.some((f) => f.includes("→"))) return;
    // A row's call written with a ${…} in its brackets answers for the formula's word there.
    const filled = rows.some((label) => label.includes("( )"));
    for (const f of said) {
      const untraced = untracedInputs(
        filled ? f.replace(/(?:\w+\.)?(\w+)\(\w+\)/g, "$1") : f,
        rows.map((label) => ({ label })),
      );
      if (untraced.length === 0) continue;
      const line = src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1;
      return void found.push({ line, formula: f, untraced });
    }
  };

  /** helper → where its call gives the formula, and the rows. */
  const giving = new Map();
  const inHelper = new Set();
  for (const [name, fn] of helpers) {
    const at = (e) => (e && ts.isIdentifier(e) ? paramAt(fn, e) : -1);
    each(fn, (n) => {
      if (!ts.isObjectLiteralExpression(n)) return;
      const formula = at(valueOf(propOf(n, "formula")));
      if (formula < 0 || !propOf(n, "kind")) return;
      const inputs = valueOf(propOf(n, "inputs"));
      giving.set(name, { formula, inputs, inputsAt: at(inputs), open: n.properties.some(ts.isSpreadAssignment) });
      inHelper.add(n);
    });
  }
  each(src, (n) => {
    if (ts.isObjectLiteralExpression(n) && !inHelper.has(n)) {
      const p = propOf(n, "formula");
      const call = n.parent;
      const opens = ts.isCallExpression(call) && ts.isIdentifier(call.expression) && BUILT.has(call.expression.text);
      if (p && opens && call.arguments[0] === n && texts(valueOf(p))) {
        const line = src.getLineAndCharacterOfPosition(p.getStart(src)).line + 1;
        for (const formula of texts(valueOf(p))) built.push({ line, from: inFunction(n), formula });
      } else if (p && (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p))) {
        // Without a `kind` it is a part of a receipt put together elsewhere.
        if (propOf(n, "kind"))
          judge(p, valueOf(p), valueOf(propOf(n, "inputs")), n.properties.some(ts.isSpreadAssignment));
        else unread++;
      }
    }
    const g = ts.isCallExpression(n) && ts.isIdentifier(n.expression) ? giving.get(n.expression.text) : null;
    if (g && n.arguments[g.formula])
      judge(n, n.arguments[g.formula], g.inputsAt >= 0 ? n.arguments[g.inputsAt] : g.inputs, g.open);
  });
  return { found, built, unread };
}

/** What is off in the receipts of a file that are built when they open, given
 *  `made`, one of each made for real: `{ from, prov }`. */
export function builtOff(built, made) {
  const off = built
    .filter((b) => !made.some((m) => m.from === b.from && m.prov.formula === b.formula))
    .map((b) => `line ${b.line}: no saved position makes "${b.formula}" in ${b.from}, so its rows are not read`);
  for (const { from, prov } of made) {
    const untraced = untracedInputs(prov.formula, prov.inputs ?? []);
    if (untraced.length > 0) off.push(`${from}: "${prov.formula}" lacks ${untraced.join(", ")}`);
  }
  return [...new Set(off)];
}

/** The family a file belongs to: its folder under lib/ or components/protocol/. */
export const familyOf = (file) => file.replace(/^(components\/protocol|components|lib)\//, "").split("/")[0];

if (process.argv[1]?.endsWith("check-receipt-operands.mjs")) {
  const list = process.argv.includes("--list");
  const files = execFileSync("git", ["ls-files", "--", "lib", "components", "app"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f));
  const failures = [];
  const families = new Map();
  let unread = 0;
  let pending = 0;
  let made = 0;
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const got = text.includes("formula") ? receiptsOf(file, text) : { found: [], built: [], unread: 0 };
    unread += got.unread;
    pending += got.found.length;
    if (got.built.length) {
      const { builtReceipts } = await import("./lib/built-receipts.mjs");
      const off = builtOff(got.built, (await builtReceipts())[file] ?? []);
      made += got.built.length;
      if (off.length) failures.push(`${file}: receipts whose rows are built when they open\n    ${off.join("\n    ")}`);
    }
    const allowed = PENDING[file]?.n ?? 0;
    if (got.found.length) families.set(familyOf(file), (families.get(familyOf(file)) ?? 0) + got.found.length);
    if (list) for (const r of got.found) console.log(`${file}:${r.line} [${r.untraced.join(", ")}] ${r.formula}`);
    if (got.found.length > allowed)
      failures.push(
        `${file}: ${got.found.length} receipts name an operand with no row, ${allowed} allowed\n` +
          got.found.map((r) => `    line ${r.line}: "${r.formula}" lacks ${r.untraced.join(", ")}`).join("\n"),
      );
    if (got.found.length < allowed)
      failures.push(
        `${file}: ${got.found.length} left, so lower its ${allowed} in scripts/receipt-operands-pending.mjs`,
      );
  }
  for (const file of Object.keys(PENDING))
    if (!files.includes(file)) failures.push(`${file}: gone, so take it out of scripts/receipt-operands-pending.mjs`);
  if (list)
    console.log(
      [...families]
        .sort((a, b) => b[1] - a[1])
        .map(([f, n]) => `${f} ${n}`)
        .join("\n"),
    );
  if (failures.length) {
    console.error(`check:operands — ${failures.length} file(s) off:\n${failures.join("\n")}`);
    process.exit(1);
  }
  console.log(
    `check:operands — every operand a formula names has a row, but for ${pending} receipts in ${families.size} families listed as pending; ${made} built when they open, read from saved positions; ${unread} built elsewhere, not read here.`,
  );
}
