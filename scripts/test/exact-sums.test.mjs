// A timeline group's sums and Alchemix's lifetime figures state every digit the
// amounts they add up hold. Each family's saved histories
// (scripts/verify/fixtures) are drawn as groups, and the card's receipts are
// read against the sums of the events' integers.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { lists, rule, price, noDecimal, withFee, withFeeAndOther, ...families } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/exact-sums.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  ),
);

/** The sums each family's saved groups hold. */
const HELD = {
  morpho: 3,
  compoundV2: 4,
  fluid: 6,
  dolomite: 4,
  llamalend: 4,
  makerdao: 1,
  aaveV4: 5,
  liquityV2: 2,
  maple: 8,
  aaveV3: 14,
  sparkLend: 12,
  frankencoin: 4,
  compoundV3: 8,
  liquityV1: 2,
  liquityForks: 2,
  moonwell: 14,
  fx: 14,
  vaults: 2,
  served: 1,
};

test("every family's saved groups are drawn", () => {
  const held = Object.fromEntries(
    Object.entries(families).map(([k, groups]) => [k, groups.reduce((n, g) => n + g.sums.length, 0)]),
  );
  assert.deepEqual(held, HELD);
});

for (const [family, groups] of Object.entries(families))
  test(`${family}: a group's receipts hold its sums in full`, () => {
    for (const { receipts, sums } of groups)
      for (const sum of sums) {
        const r = receipts.find((x) => x.value === sum);
        assert.ok(r, `no receipt states ${sum}: ${receipts.map((x) => x.value).join(", ")}`);
        assert.equal(r.approximate, false, sum);
      }
  });

test("a figure that is worked out says its last digits are approximate", () => {
  for (const { receipts } of Object.values(families).flat())
    for (const r of receipts) if (r.formula.includes("÷")) assert.equal(r.approximate, true, r.formula);
  // Maker's cleared debt is the row's art × rate, in every digit.
  const [maker] = families.makerdao;
  assert.equal(maker.receipts.find((r) => r.formula === "Σ debt written down").approximate, false);
});

test("a sum is exact while every amount in it is", () => {
  assert.equal(rule.one.digits, "9007199254740993.000000000000000001");
  assert.equal(rule.one.approx, undefined);
  assert.equal(rule.one.unread, undefined);
  assert.equal(rule.plain, "number");
  // One member held as a number leaves the sum at the places it holds.
  assert.equal(rule.mixed.approx, 14);
  assert.equal(rule.after.approx, 14);
});

test("an amount that does not read is counted as left out of its sum", () => {
  assert.equal(rule.unread.unread, 2);
  assert.equal(rule.unread.digits, rule.one.digits);
  assert.match(rule.said, /incomplete: it leaves out 2 events whose amounts could not be read/);
  assert.equal(rule.noRaw, 1.5, "an origin with no integer is no zero");
});

test("a sum over transfers and a liquidation's fee says how many of each", () => {
  assert.match(withFee.summary, /The total over the 5 transfers and 1 liquidation fee in this row\./);
  assert.match(withFee.inputs[0].value, /^5 transfers and 1 liquidation fee, /);
  assert.match(withFeeAndOther.inputs[0].value, /^5 transfers and 1 liquidation fee \+ 2 other, /);
});

test("a group with an event's amount not read states no effective price", () => {
  const priced = (formulas) => formulas.filter((f) => f.includes("÷")).length;
  assert.equal(priced(price.whole), 1);
  assert.equal(priced(price.short), 0);
  assert.equal(price.short.length, price.whole.length - 1, "the sums of the rest are still drawn");
});

test("digits that are no plain decimal leave the receipt to the number", () => {
  assert.deepEqual(
    noDecimal.map((r) => [r.value, r.approximate]),
    [["2.5", true]],
  );
});

test("Alchemix V2's and the Transmuter's lifetime figures state the integers' sums", () => {
  assert.deepEqual(lists.alchemixV2, [
    ["in", "2469.135780246913578024"],
    ["DAI", "2469.135780246913578024"],
    ["in", "4000.000000000000000008"],
    ["Burned", "2000.000000000000000004"],
    ["Repaid", "1000.000000000000000001"],
    ["alUSD", "1000.000000000000000003"],
  ]);
  assert.deepEqual(lists.transmuter, [
    ["in", "5000.000000000000000009"],
    ["Vested", "4000.000000000000000007"],
    ["Returned", "1000.000000000000000002"],
    ["myt", "4000.000000000000000005"],
  ]);
});
