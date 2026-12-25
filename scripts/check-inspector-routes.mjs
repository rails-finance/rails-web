// Every page that draws the provenance inspector is one it switches on for.
//
// `<ProvInspectorLayer>` arms only on the routes in
// lib/shared/prov-preference-routes.ts. A page that draws it and is missing
// there shows figures whose receipts no reader can open, and nothing says so.
// Each such page is on that list or on lib/shared/prov-preference-off.ts, with
// its reason.
//
// What a page draws is read from the source: from its default export (and its
// layouts' and templates'), through every declaration that one names, to the
// layer's, under whatever name a file imports it. A page that only imports
// something else from a file that draws the layer does not count.
//
//   node --experimental-strip-types scripts/check-inspector-routes.mjs
//   PRINT=1 …   list the pages found off the list, with where each draws it

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { PROV_PREFERENCE_ROUTES } from "../lib/shared/prov-preference-routes.ts";
import { PROV_PREFERENCE_OFF } from "../lib/shared/prov-preference-off.ts";

const ROOT = process.cwd();
const LAYER = "ProvInspectorLayer";

function fileOf(from, spec) {
  const base = spec.startsWith("@/")
    ? join(ROOT, spec.slice(2))
    : spec.startsWith(".")
      ? resolve(dirname(from), spec)
      : null;
  if (!base) return null;
  for (const end of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"])
    if (existsSync(base + end) && statSync(base + end).isFile()) return base + end;
  return null;
}

/** A file's declarations: the names each one uses, and the members it takes of a
 *  name (`X.Y`), which stand for X where X is a module's namespace. */
const files = new Map();
function read(file) {
  if (files.has(file)) return files.get(file);
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const f = { decls: new Map(), imports: new Map(), exports: new Map(), stars: [] };
  files.set(file, f);
  const declare = (name, node) => {
    const d = { uses: new Set(), members: [], modules: [] };
    const visit = (n) => {
      if (ts.isTypeNode(n)) return;
      if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) {
        d.members.push([n.expression.text, n.name.text]);
        return;
      }
      if (
        ts.isCallExpression(n) &&
        n.expression.kind === ts.SyntaxKind.ImportKeyword &&
        ts.isStringLiteral(n.arguments[0])
      ) {
        const to = fileOf(file, n.arguments[0].text);
        // `import("./x").then((m) => m.Name)`, else the default export.
        const named = [...(n.parent?.parent?.getText(sf) ?? "").matchAll(/=>\s*\(?\{?[^.]*?\bm\w*\.(\w+)/g)].map(
          (m) => m[1],
        );
        if (to) d.modules.push([to, named.length ? named : ["default"]]);
      }
      if (ts.isIdentifier(n)) d.uses.add(n.text);
      ts.forEachChild(n, visit);
    };
    visit(node);
    f.decls.set(name, d);
  };
  for (const s of sf.statements) {
    const mods = ts.canHaveModifiers(s) ? (ts.getModifiers(s) ?? []) : [];
    const exported = mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const byDefault = mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (ts.isImportDeclaration(s)) {
      const to = fileOf(file, s.moduleSpecifier.text);
      const c = s.importClause;
      if (!to || !c || c.isTypeOnly) continue;
      if (c.name) f.imports.set(c.name.text, [to, "default"]);
      if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) f.imports.set(c.namedBindings.name.text, [to, "*"]);
      else
        for (const e of c.namedBindings?.elements ?? [])
          f.imports.set(e.name.text, [to, (e.propertyName ?? e.name).text]);
    } else if (ts.isExportDeclaration(s)) {
      const to = s.moduleSpecifier ? fileOf(file, s.moduleSpecifier.text) : null;
      if (s.exportClause && ts.isNamedExports(s.exportClause))
        for (const e of s.exportClause.elements) {
          const from = (e.propertyName ?? e.name).text;
          f.exports.set(e.name.text, to ? [to, from] : [file, `=${from}`]);
        }
      else if (to && s.exportClause) f.exports.set(s.exportClause.name.text, [to, "*"]);
      else if (to) f.stars.push(to);
    } else if (ts.isExportAssignment(s)) {
      declare("default", s.expression);
      f.exports.set("default", [file, "=default"]);
    } else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        const names = [];
        const bind = (n) =>
          ts.isIdentifier(n) ? names.push(n.text) : n.elements.forEach((e) => e.name && bind(e.name));
        bind(d.name);
        for (const n of names) {
          declare(n, d);
          if (exported) f.exports.set(n, [file, `=${n}`]);
        }
      }
    } else if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) {
      const n = s.name?.text ?? "default";
      declare(n, s);
      if (byDefault) f.exports.set("default", [file, `=${n}`]);
      else if (exported) f.exports.set(n, [file, `=${n}`]);
    }
  }
  return f;
}

/** The files and names a module's export stands for: `[file, "=local"]`. */
function resolveExport(file, name, seen = new Set()) {
  const key = `${file}|${name}`;
  if (seen.has(key)) return [];
  seen.add(key);
  const f = read(file);
  if (name === "*") return [...f.exports.keys()].flatMap((n) => resolveExport(file, n, seen));
  const at = f.exports.get(name);
  if (at?.[1].startsWith("=")) {
    // A name imported and exported again.
    const via = f.decls.has(at[1].slice(1)) ? null : f.imports.get(at[1].slice(1));
    return via ? resolveExport(...via, seen) : [at];
  }
  if (at) return resolveExport(at[0], at[1], seen);
  return f.stars.flatMap((s) => resolveExport(s, name, seen));
}

/** The file whose component draws the layer for a page, or null. */
function drawnBy(starts) {
  const queue = [];
  const reach = (from, targets) => queue.push(...targets.map((t) => [...t, from]));
  for (const s of starts) reach(s, resolveExport(s, "default"));
  const seen = new Set();
  while (queue.length) {
    const [file, local, from] = queue.shift();
    const key = `${file}|${local}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const f = read(file);
    const name = local.slice(1);
    if (name === LAYER && f.decls.has(name)) return relative(ROOT, from);
    const d = f.decls.get(name);
    if (!d) {
      const via = f.imports.get(name);
      if (via) reach(file, resolveExport(...via));
      continue;
    }
    const use = (u) => {
      if (f.decls.has(u)) reach(file, [[file, `=${u}`]]);
      else if (f.imports.has(u)) reach(file, resolveExport(...f.imports.get(u)));
    };
    for (const u of d.uses) use(u);
    for (const [x, member] of d.members) {
      const via = f.imports.get(x);
      // A namespace: `import * as X`, or an `export * as X` it was imported by.
      const ns = via && (via[1] === "*" ? via : read(via[0]).exports.get(via[1]));
      if (ns?.[1] === "*") reach(file, resolveExport(ns[0], member));
      else use(x);
    }
    for (const [to, names] of d.modules) for (const n of names) reach(file, resolveExport(to, n));
  }
  return null;
}

/** Every page under app/ as its route, with the files that draw it. */
function pages(dir = join(ROOT, "app"), at = [], layouts = []) {
  const names = readdirSync(dir);
  const over = [
    ...layouts,
    ...["layout.tsx", "template.tsx"].filter((n) => names.includes(n)).map((n) => join(dir, n)),
  ];
  return names.flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory())
      return n.startsWith("_") ? [] : pages(p, /^(\(.+\)|@.+)$/.test(n) ? at : [...at, n], over);
    return n === "page.tsx" ? [{ route: `/${at.join("/")}`, files: [p, ...over] }] : [];
  });
}

const on = new Set(PROV_PREFERENCE_ROUTES);
const off = PROV_PREFERENCE_OFF;
const problems = [];
const found = [];
const drawing = new Set();
const all = pages();
for (const { route, files: from } of all) {
  const by = drawnBy(from);
  if (!by) continue;
  drawing.add(route);
  if (on.has(route)) continue;
  found.push([route, by]);
  if (!(route in off)) problems.push(`${route} draws the inspector (${by}) and is on neither list`);
}
for (const [route, why] of Object.entries(off)) {
  if (!why.trim()) problems.push(`${route} is left off with no reason`);
  if (on.has(route)) problems.push(`${route} is on both lists`);
  if (!drawing.has(route))
    problems.push(`${route} is left off and draws no inspector: take it out of prov-preference-off.ts`);
}

if (process.env.PRINT) for (const [route, by] of found) console.log(`${route}  ${by}`);
for (const p of problems) console.log(`  ✗ ${p}`);
console.log(
  `inspector routes: ${drawing.size} of ${all.length} pages draw it; ${on.size} switch it on, ${Object.keys(off).length} are left off`,
);
process.exit(problems.length ? 1 : 0);
