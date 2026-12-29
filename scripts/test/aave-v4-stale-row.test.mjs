// A listed Aave V4 balance that leaves interest out says so beside the debt,
// on the card and in the table (ui-jobs 1269). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/aave-v4-stale-row.render.mjs"],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const times = (s) => s.split("interest left out").length - 1;

test("the card marks both balances and the health factor", () => {
  assert.equal(times(got.card.stale), 2, got.card.stale);
  assert.match(got.card.stale, /~ ?1\.60/);
  assert.equal(times(got.card.read), 0);
});

test("the table marks both sides of an open row alone", () => {
  // Each side twice: under the amount below xl, by the value from xl.
  assert.equal(times(got.table.stale), 4, got.table.stale);
  assert.equal(times(got.table.read), 0);
  assert.equal(times(got.table.ended), 0);
});

test("the balances after the last event stand with their date where the server sends them", () => {
  assert.match(got.card.dated, /1,050\.00/);
  assert.doesNotMatch(got.card.dated, /1,000\.00|interest left out/);
  assert.equal(got.card.dated.split("as of 6 Dec 2026").length - 1, 2, got.card.dated);
  assert.match(got.table.dated, /1,050|1\.05K|1\.1K/, got.table.dated);
  assert.match(got.table.dated, /as of 6 Dec 2026/);
});

test("the wallet's stored row has no health factor: it is worked out where it can be, never unlimited", () => {
  assert.match(got.card.wallet, /Not read/);
  assert.doesNotMatch(got.card.wallet, /∞/);
  // 2,100 × 0.8 ÷ 1,050.
  assert.match(got.card.walletDated, /~ ?1\.60/, got.card.walletDated);
  assert.match(got.card.walletDated, /1,050\.00/);
});

test("the wallet's table words a stale row by its chain", () => {
  assert.deepEqual(got.walletTable.ethereum, ["interest left out", "interest left out"]);
  assert.deepEqual(got.walletTable.base, ["as of block 38,000,000", "as of block 38,000,000"]);
});
