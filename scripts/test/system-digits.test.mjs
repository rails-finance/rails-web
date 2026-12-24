// The system, branch and pool pages' receipts: every digit of the integers
// read, a figure worked out from them marked approximate, and an answer kept
// from before the digits were sent marked likewise.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pages = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/system-digits.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

/** What each page states in full, from the stub's integers. */
const EXACT = {
  frankencoin: ["12,345,678.901234567890123456", "8,123.456789012345678901", "1,234.567890123456789012"],
  liquityV1: ["2,641.651865286482714412", "9,876,543.210987654321098765", "1.501234567890123456"],
  makerdao: [
    "5,123,456.789012345678901234567890123456789012345678901",
    "263,526,888.643499477616064625415485455554031398766651426",
    "2,641.6518652864827144124999999995",
    "13",
    "150",
  ],
  ebisu: ["1.218500000000000001", "1,234.567890123450000123", "2,000.000000000000000001"],
  fx: ["1,234,567.890123456789012345", "50,000.000000000000000001", "2,640.651865286482714001", "88", "20"],
};
const number = (s) => Number(s.replaceAll(",", ""));

for (const [family, { held, kept }] of Object.entries(pages)) {
  test(`${family}: the integers read are stated in full`, () => {
    for (const value of EXACT[family])
      assert.ok(
        held.some(([v, approximate]) => v === value && !approximate),
        value,
      );
  });

  test(`${family}: without the digits the same figures are approximate`, () => {
    assert.equal(kept.length, held.length);
    held.forEach(([v, approximate], i) => {
      const [bare, marked] = kept[i];
      if (v !== bare || approximate) assert.ok(marked, `${v} / ${bare}`);
      if (!v.includes(" / "))
        assert.ok(Math.abs(number(v) - number(bare)) <= 1e-5 * Math.abs(number(v)), `${v} / ${bare}`);
    });
  });
}

test("a figure worked out from the reads is approximate", () => {
  const marked = Object.fromEntries(
    Object.entries(pages).map(([k, { held }]) => [k, held.filter(([, approximate]) => approximate).length]),
  );
  assert.deepEqual(marked, { frankencoin: 0, liquityV1: 1, makerdao: 6, ebisu: 3, fx: 5 });
});
