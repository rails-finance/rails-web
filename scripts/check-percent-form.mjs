/**
 * Static gate: every percent on the site stands with its sign ("145%").
 *
 * It reads the text the source can print, in lib/, components/, app/ and
 * hooks/ and in the share image generator: string literals, template strings
 * and JSX text. Comments and the modulo operator are not text, so neither is
 * read. It refuses:
 *
 *   "145 %", `${n} %`, <>{n} %</>        a space of any kind before the sign,
 *                                        a non-breaking or thin one included
 *   {n}{" "}%                            a space put in on its own
 *   {n}<span className="ml-0.5">%</span> a sign alone in a tag set off by a
 *                                        margin or padding
 *
 * The written content (content/, .yaml, .json and .md) is read for a digit,
 * a space and the sign.
 *
 * A text quoted from a protocol keeps its own form, with
 * `percent-quoted: <source>` in a comment on its line or the line above.
 *
 *   node scripts/check-percent-form.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SPACE = "(?:\\s|&nbsp;|&thinsp;|&#8239;|&#160;|&#xa0;)+";
/** After a figure, or at the head of a text that follows one. "%s" and "%20" are no percent. */
const APART = new RegExp(`(?:^|[\\d)…—–?])${SPACE}%(?!\\w)`, "i");
const SET_OFF = /(?:^|[\s"'`:])-?(?:m|ms|ml|mx|p|ps|pl|px)-/;

/** The places in one source file where a percent's sign stands apart: `[line, text]`. */
export function percentsApart(name, source) {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = source.split("\n");
  const found = [];
  const add = (node) => {
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line;
    if ([lines[line], lines[line - 1]].some((l) => l?.includes("percent-quoted:"))) return;
    found.push([line + 1, node.getText(file).trim().replace(/\s+/g, " ").slice(0, 100)]);
  };
  const isBlank = (n) =>
    n && ts.isJsxExpression(n) && n.expression && ts.isStringLiteralLike(n.expression) && !n.expression.text.trim();
  /** JSX drops the space round a line break, so only a space on the sign's own line prints. */
  const jsxText = (n) => n.text.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/^\n+/, "");
  const signAlone = (n) =>
    n.children.length === 1 &&
    (ts.isJsxText(n.children[0])
      ? n.children[0].text.trim() === "%"
      : ts.isJsxExpression(n.children[0]) &&
        n.children[0].expression &&
        ts.isStringLiteralLike(n.children[0].expression) &&
        n.children[0].expression.text.trim() === "%");
  const visit = (n) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isTemplateHead(n)) {
      if (APART.test(n.text)) add(n);
    } else if (ts.isJsxText(n)) {
      const text = jsxText(n);
      const kin = n.parent.children;
      if (APART.test(text) || (/^%(?!\w)/.test(text) && isBlank(kin[kin.indexOf(n) - 1]))) add(n);
    } else if (ts.isJsxElement(n) && signAlone(n)) {
      const cls = n.openingElement.attributes.properties.find((a) => a.name?.getText(file) === "className");
      if (cls && SET_OFF.test(cls.getText(file).replace(/^className=/, ""))) add(n);
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return found;
}

function* walk(dir, kinds) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && !e.name.startsWith(".")) yield* walk(p, kinds);
    } else if (kinds.test(e.name)) yield p;
  }
}

function main() {
  const failures = [];
  const code = ["lib", "components", "app", "hooks"].flatMap((d) => [
    ...walk(path.join(ROOT, d), /\.(ts|tsx|mjs|js)$/),
  ]);
  for (const file of [...code, path.join(ROOT, "scripts/generate-og.mjs")]) {
    const source = fs.readFileSync(file, "utf8");
    if (!source.includes("%")) continue;
    for (const [line, text] of percentsApart(file, source))
      failures.push(`${path.relative(ROOT, file)}:${line}  ${text}`);
  }
  for (const file of walk(path.join(ROOT, "content"), /\.(ya?ml|json|mdx?)$/)) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((l, i) => {
      if (/\d\s+%(?!\w)/.test(l) && ![l, lines[i - 1]].some((x) => x?.includes("percent-quoted:")))
        failures.push(`${path.relative(ROOT, file)}:${i + 1}  ${l.trim().slice(0, 100)}`);
    });
  }
  if (failures.length) {
    console.error(`check:percent — ${failures.length} percent(s) stand apart from their sign:\n`);
    for (const f of failures) console.error(`  ${f}`);
    console.error(
      '\nWrite "145%". A text quoted from a protocol keeps its form with `percent-quoted: <source>` on its line' +
        "\nor the line above.",
    );
    process.exit(1);
  }
  console.log("check:percent — every percent stands with its sign.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
