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

test("a debt with no price gives a dash and its reason, whether or not the server sent a figure (ui-jobs 1324)", () => {
  for (const face of [got.unpriced.figure, got.unpriced.empty, got.unpriced.collateral]) {
    assert.match(face, /Health factor — price missing/, face);
    assert.doesNotMatch(face, /∞|liquidatable|0\.9000/);
  }
  assert.match(got.unpriced.chain, /Health factor 1\.40/, "the spoke's figure counts every asset");
  assert.match(got.unpriced.idle, /~ ?1\.60/);
  assert.match(got.unpriced.chainEmpty, /Not read/);
  for (const face of [...Object.values(got.unpriced), ...Object.values(got.card)]) assert.doesNotMatch(face, /∞/);
});

test("the wallet page says the same, with no verdict on a figure it lacks", () => {
  const { figure, chain, dated, unread, debtFree } = got.walletRisk;
  assert.equal(figure.risk.value, "—");
  assert.match(figure.risk.limit, /USDT has no price/);
  assert.deepEqual([figure.buffer, figure.liquidatable], [null, null]);
  assert.equal(chain.risk.value, "1.40");
  assert.equal(dated.risk.value, "~1.60", "as the card works it out");
  assert.equal(unread.risk.value, "—");
  assert.match(unread.risk.limit, /Not read/);
  assert.equal(debtFree.risk, null);
});

test("on Base a fresh row's figure leaves an unpriced asset out, so it is withheld too", () => {
  for (const face of [got.base.debt, got.base.collateral]) {
    assert.match(face, /Health factor — price missing/, face);
    assert.doesNotMatch(face, /∞|liquidatable|16\.00|0\.4000/);
  }
  assert.match(got.base.priced, /Health factor 1\.60/);
  const { baseDebt, baseCollateral, basePriced } = got.walletRisk;
  for (const r of [baseDebt, baseCollateral]) {
    assert.equal(r.risk.value, "—");
    assert.deepEqual([r.buffer, r.liquidatable], [null, null]);
  }
  assert.match(baseDebt.risk.limit, /USDT has no price/);
  assert.equal(basePriced.risk.value, "1.60");
});
