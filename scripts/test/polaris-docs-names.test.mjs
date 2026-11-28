// Polaris's pools and loans take the docs' names (ui-jobs 876, 879; rails-ops
// decision 0065): every Polaris reader string says "Earn Pool" and "Floor
// Loan", never "Stability Pool" or "Reserve loan". The scan reads the Polaris
// sources as text, comments left out. Allowed: the routes (`/stability-pool`,
// `/reserve-loans`, and the api paths and their keys), the contracts' on-chain
// names (StabilityPool, ReserveLoansManager), and "Stability gain", which names
// the yield. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const walk = (dir) =>
  readdirSync(path.join(REPO, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(REPO, rel)).isDirectory()) return walk(rel);
    return /\.(tsx?|ya?ml)$/.test(name) ? [rel] : [];
  });

const FILES = [
  ...walk("app/(app)/sepolia/polaris"),
  ...walk("components/protocol/polaris"),
  ...walk("lib/polaris"),
  ...walk("content/polaris"),
  "lib/sources/chain/polaris-sp-loans.ts",
  "app/api/share/polaris-wallet/route.tsx",
  ...readdirSync(path.join(REPO, "lib/sources/api"))
    .filter((n) => /^polaris-.*\.ts$/.test(n))
    .map((n) => `lib/sources/api/${n}`),
  "lib/wallet/families/polaris.ts",
];

/** A line's code, a comment line left out. */
const code = (file, line) => {
  const t = line.trim();
  if (/^(\/\/|\/\*|\*|\{\/\*)/.test(t)) return "";
  if (/\.ya?ml$/.test(file) && t.startsWith("#")) return "";
  return line;
};

/** The routes: a path through either segment, or a bare segment as a key. */
const ROUTE =
  /[\w./\-[\]]*\/(stability-pool|reserve-loans?)\b[\w./\-[\]?=]*|["'`](stability-pool|reserve-loans?)(\/[\w/]+)?["'`]/g;
const OLD = /stability[ -]pool|reserve[ -]loan/i;

const hits = (file, lines) =>
  lines.flatMap((line, i) => {
    const c = code(file, line).replace(ROUTE, "");
    return OLD.test(c) ? [`${file}:${i + 1}: ${line.trim().slice(0, 120)}`] : [];
  });

test("no Polaris source string says Stability Pool or Reserve loan", () => {
  const found = FILES.flatMap((f) => hits(f, readFileSync(path.join(REPO, f), "utf8").split("\n")));
  assert.deepEqual(found, []);
});

test("Polaris's roster entry and its coverage notes take the docs' names", () => {
  const roster = readFileSync(path.join(REPO, "lib/shared/protocols.ts"), "utf8");
  const start = roster.indexOf('session: "polaris"');
  const entry = roster.slice(start, roster.indexOf("session:", start + 1)).split("\n");
  assert.ok(start > 0);
  assert.deepEqual(hits("lib/shared/protocols.ts", entry), []);
  assert.match(entry.join("\n"), /label: "Earn Pool deposits", tab: "Earn Pool"/);
  assert.match(entry.join("\n"), /label: "Floor Loans", tab: "Floor Loans"/);

  const coverage = readFileSync(path.join(REPO, "lib/shared/coverage.ts"), "utf8").split("\n");
  const notes = coverage.flatMap((l, i) => (/^\s+polaris:\s*$/.test(l) ? [coverage[i + 1]] : []));
  assert.ok(notes.length >= 2, "the view note and the explorer note");
  assert.deepEqual(hits("lib/shared/coverage.ts", notes), []);
});

test("the allowed words stay: contract names, routes and the yield", () => {
  const clean = (s) => !OLD.test(code("x.ts", s).replace(ROUTE, ""));
  assert.ok(clean('contract: { name: "Polaris ReserveLoansManager" }'));
  assert.ok(clean("name: `Polaris ${s} StabilityPool`"));
  assert.ok(clean('href="/sepolia/polaris/reserve-loans/28"'));
  assert.ok(clean('readPolarisSpLoans("stability-pool/timeline", {})'));
  assert.ok(clean('label: "Stability gain · debt"'));
  assert.ok(!clean('label: "Stability Pool deposits"'));
  assert.ok(!clean("`Went to reserve loan #28`"));
});
