// A Liquity V2 Trove's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in liquity-v2-export-words.render.mjs.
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
      "scripts/test/liquity-v2-export-words.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

test("the copied sentences equal the page's, for every fixture event, with the replay and without", () => {
  assert.ok(got.count > 800, `${got.count} rows`);
  for (const k of [
    "openTrove",
    "adjustTrove",
    "redeemCollateral",
    "liquidate",
    "closeTrove",
    "setInterestBatchManager",
  ])
    assert.ok(got.kinds.includes(k), k);
  assert.deepEqual(got.empty, []);
  assert.deepEqual(got.differ, []);
});

test("a claimed surplus says what its card says, alone and with another Trove's", () => {
  assert.deepEqual(
    got.claims.map((c) => c.words.length),
    [3, 4],
  );
  for (const { page, words } of got.claims) assert.deepEqual(words, page);
});
