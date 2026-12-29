// A Sky Savings position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in sky-savings-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/sky-savings-export-words.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

test("an event's copied sentences equal the page's, for every kind of event and each previous event", () => {
  assert.ok(got.count > 400, `${got.count} rows`);
  assert.deepEqual(got.kinds, ["deposit", "received", "self", "sent", "withdrawal"]);
  assert.equal(got.empty, 0);
  assert.deepEqual(got.differ, []);
});

test("an amount has two decimals, and one that is not zero never reads 0.00 (ui-jobs 1322)", () => {
  assert.deepEqual(got.long, []);
  assert.deepEqual(got.zeros, []);
});

test("a sum adds up as printed, and one that would not is no sum (ui-jobs 1322)", () => {
  assert.ok(got.sums > 5, `${got.sums} sums`);
  assert.equal(got.wrong, 0);
  assert.ok(got.apart > 0);
});

test("a balance says where it started, unless both ends print the same (ui-jobs 1322)", () => {
  assert.deepEqual(got.still, []);
  assert.ok(got.ended > 0);
});

test("the event's copy holds in full under Figures every amount the sentences round (ui-jobs 1322)", () => {
  assert.deepEqual(got.lost, []);
});

test("the position's copy, which has no Figures, gives those amounts in full in its sentences (ui-jobs 1322)", () => {
  assert.deepEqual(got.cut, []);
});

test("the Figures tab draws the sUSDS held and the interest to six decimals (ui-jobs 1322)", () => {
  assert.ok(got.panel.length > 20, `${got.panel.length} figures`);
  assert.deepEqual(
    got.panel.filter((f) => !/^−?[\d,]+\.\d{6,18} s?USDS$/.test(f.text) || f.off > 0.000001),
    [],
  );
});
