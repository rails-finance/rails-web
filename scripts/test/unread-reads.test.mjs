// A figure whose read did not answer is missing from the loader on: the page
// shows a dash and no receipt states a zero, and a total with a missing part is
// missing too. A zero the chain answers stays "0", in full.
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
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/unread-reads.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);

const words = (page) => page.text.replace(/\s+/g, " ");
const zeros = (page) => page.receipts.filter(([value]) => Number(value.replaceAll(",", "")) === 0);
/** Digits the shape does not carry. */
const NO_DIGITS = {
  compoundV2: ["reserves"],
  moonwell: ["reserves"],
  dolomite: ["totalSuppliedUsd", "totalBorrowedUsd"],
};

for (const family of ["compoundV2", "moonwell", "dolomite", "maple", "mapleList", "frankencoin"]) {
  const { failed, zero } = got[family];

  test(`${family}: a failed read is missing, and no receipt states a zero for it`, () => {
    for (const [field, value] of Object.entries(failed.figures)) assert.equal(value, null, field);
    for (const [field, value] of Object.entries(failed.digits)) assert.equal(value, null, field);
    for (const page of failed.pages) {
      assert.deepEqual(zeros(page), []);
      assert.match(words(page), / — /);
    }
  });

  test(`${family}: a zero read is 0 in full`, () => {
    for (const [field, value] of Object.entries(zero.figures)) assert.equal(value, 0, field);
    for (const [field, value] of Object.entries(zero.digits))
      if (!NO_DIGITS[family]?.includes(field)) assert.equal(value, "0", field);
    for (const page of zero.pages) {
      assert.ok(zeros(page).length > 0);
      assert.ok(zeros(page).every(([, approximate]) => !approximate));
    }
  });
}

test("the digits are the integer shifted by the token's decimals", () => {
  // 1234567890123456789012 at 6 decimals and at 18; supplied is that many
  // shares × the exchange rate ÷ 10^18.
  const six = "1234567890123456.789012";
  const eighteen = "1234.567890123456789012";
  for (const family of ["compoundV2", "moonwell"])
    assert.deepEqual(got[family].value.digits, {
      supplied: "262155156777930194552891.082947",
      borrowed: six,
      cash: six,
      reserves: null,
    });
  assert.deepEqual(got.frankencoin.value.digits, { reserveBalance: eighteen, fpsPrice: eighteen });
  assert.equal(got.maple.value.digits.totalAssets, six);
});

test("maple: a loan manager that did not answer leaves the loans without a total", () => {
  const { figures, digits, pages } = got.mapleLeg;
  assert.equal(digits.fixedTermAum, "300000000.000001");
  for (const field of ["openTermAum", "loansAum"]) {
    assert.equal(figures[field], null, field);
    assert.equal(digits[field], null, field);
  }
  assert.equal(figures.strategiesAum, 0);
  assert.match(words(pages[0]), /Open-term loans —/);
  assert.doesNotMatch(words(pages[0]), /the split above/);
});

test("maple: a claim falls back to the exit rate where a pool total was not read", () => {
  assert.equal(got.maple.failed.million, 1_099_999);
  assert.equal(got.maple.failed.queue, null);
});

test("aave-v4: a failed read is missing, and so is every total it feeds", () => {
  const { figures, digits, hub, hubDigits, usd } = got.aaveV4.failed;
  for (const part of [figures, digits, hub, hubDigits])
    for (const [field, value] of Object.entries(part)) assert.equal(value, null, field);
  assert.equal(usd, null);
});

test("aave-v4: a zero read is 0 and counts in the totals", () => {
  const { figures, digits, hub, hubDigits, usd } = got.aaveV4.zero;
  for (const [field, value] of Object.entries(figures)) assert.equal(value, 0, field);
  assert.deepEqual(digits, { spokeSupplied: "0", hubSupplied: "0" });
  assert.equal(hub.supplied, 1);
  assert.equal(hubDigits.supplied, "1.000000000000000001");
  assert.equal(usd, 2);
});

test("aave deficit: digits where the decimals are read, the raw amount where not", () => {
  const { read, noDecimals, zero } = got.deficit;
  assert.deepEqual(read.receipts, [
    ["3.250000000000000001", false],
    ["5.210987654321098767", false],
    ["1.960987654321098766", false],
    ["3.250000000000000001", false],
    ["5.210987654321098767", false],
  ]);
  assert.deepEqual(noDecimals.receipts, [
    ["3.25", true],
    ["5,210,987,654,321,098,767", false],
    ["3.25", true],
    ["5,210,987,654,321,098,767", false],
  ]);
  assert.deepEqual(zeros(noDecimals), []);
  assert.deepEqual(zeros(zero), [
    ["0", false],
    ["0", false],
  ]);
});

test("aave deficit: a failed read is a dash and claims no cover", () => {
  const { failed, covered, noDecimals } = got.deficit;
  assert.match(failed.text, /The outstanding deficit was not read\./);
  assert.doesNotMatch(failed.text, /has been covered/);
  assert.match(failed.text, /Outstanding\s+—/);
  assert.deepEqual(zeros(failed), []);
  assert.ok(failed.receipts.every(([value]) => value === "5.210987654321098767"));
  assert.match(covered.text, /Every write-off on this reserve has been covered\./);
  assert.match(noDecimals.text, /5210987654321098767\s+base units/);
});

test("aave-v4: a curve or liquidation terms with one value unread are missing, a zero read stands", () => {
  const { read, failed } = got.v4Terms;
  assert.deepEqual(read.curve, { optimal: 0.9, base: 0, slope1: 0.04, slope2: 0.6 });
  assert.deepEqual(read.liquidation, { targetHealthFactor: 1.05, healthFactorForMaxBonus: 0, bonusFactor: 0 });
  assert.ok(read.supply > 0);
  assert.deepEqual(failed, { curve: null, liquidation: null, supply: null });
});

test("an oracle's 0 and a price that was not read are told apart", () => {
  for (const family of ["compoundV2", "moonwell", "dolomite", "aave"]) {
    assert.deepEqual(got.noPrice.failed[family], [null, "unread"], family);
    assert.deepEqual(got.noPrice.zero[family], [null, "zero"], family);
    const [price, why] = got.noPrice.priced[family];
    assert.ok(price > 0 && why === null, family);
  }
});
