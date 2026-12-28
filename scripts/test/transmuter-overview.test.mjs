// A Transmuter position's overview states the blocks it counts in, and a figure
// that was not read says so (scripts/test/transmuter-overview.render.mjs
// renders it from the page's two fixtures).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const shown = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "scripts/test/transmuter-overview.render.mjs"], {
    cwd: REPO,
    encoding: "utf8",
  }),
);

test("while it vests: the date and the block it matures at, the time to go, and the block it went in at", () => {
  const { matures, since, second } = shown.vesting;
  assert.match(matures.text, /^≈ \d+ \w+ 2027 27,988,800 · about \d+ days$/);
  assert.match(since.text, /20 Sep 2026 .*26,016,000/);
  assert.match(second.text, / as of 26,\d{3},\d{3}$/);
});

test("once matured: the block, and the block the market is indexed to", () => {
  assert.doesNotMatch(shown.matured.second.text, /as of/);
  assert.equal(shown.matured.matures.label, "Matured");
  assert.match(shown.matured.matures.text, /27,988,800 .*the market is indexed to .*27,988,807/);
});

test("claimed early: the block it would have matured at, and how many blocks before", () => {
  const { matures, second } = shown.early;
  assert.equal(matures.label, "Would have matured");
  assert.match(matures.text, /27,605,425 .*claimed 1,851,222 blocks before/);
  assert.match(second.text, /2\.2K/);
});

test("a claim whose payout was not read says so", () => {
  assert.equal(shown.unread.second.unread, "not read");
});
