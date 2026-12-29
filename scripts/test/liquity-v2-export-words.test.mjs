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

test("with the surplus not read, the sentences on it are left out and the head says so", () => {
  assert.ok(got.unread.length > 0);
  for (const { left, head } of got.unread) {
    assert.match(left[0], /^The borrower can claim the .* of collateral left/);
    assert.equal(head.length, 1);
    assert.match(head[0], /^Whether the collateral left after the liquidation was claimed wasn't read/);
  }
});

test("before the page's running totals are ready, the head says so", () => {
  const [ready, before] = got.heads;
  assert.deepEqual(ready, []);
  assert.match(before[0], /^The Trove's running totals weren't ready when this was copied/);
});

test("a row of another family keeps its place, and says its sentences could not be copied", () => {
  assert.deepEqual(got.other, [{ n: 1, timestamp: 1, title: "Vote", sentences: null }]);
});

test("a liquidation's surplus is claimable only where its claim was read", () => {
  assert.ok(got.surplus.length > 0);
  for (const [claimed, open, unread] of got.surplus) {
    for (const s of [claimed, open, unread]) assert.ok(s.headed, s.caption);
    assert.match(claimed.caption, / claimed$/);
    assert.match(open.caption, / claimable$/);
    assert.match(unread.caption, / surplus$/);
    assert.deepEqual([claimed.chip, open.chip, unread.chip], ["claimable, claimed", "claimable", "surplus"]);
    assert.match(claimed.said, /The borrower claimed the /);
    assert.match(open.said, /The borrower can claim the /);
    assert.match(unread.said, /This page hasn’t read whether it was claimed\./);
  }
});
