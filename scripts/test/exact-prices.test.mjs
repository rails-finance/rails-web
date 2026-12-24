// A price that is a receipt's input states every digit its row holds, and one
// known as a number alone says its last digits are approximate.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { fluidScale, operand, lidoChips, v1Read, trovePanel, ...families } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/exact-prices.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  ),
);

/** Each family's saved events with a price, and how many draw a receipt that takes it. */
const HELD = {
  ebisu: [33, 33],
  liquityV1: [5, 5],
  liquityV1Number: [5, 5],
  makerdao: [9, 9],
  makerdaoNumber: [9, 9],
  makerdaoRead: [20, 20],
  fluid: [318, 264],
  lidoLend: [3, 3],
};

test("every family's priced events are drawn", () => {
  const held = Object.fromEntries(
    Object.entries(families).map(([k, events]) => [k, [events.length, events.filter((e) => e.prices.length).length]]),
  );
  assert.deepEqual(held, HELD);
});

for (const [family, events] of Object.entries(families))
  test(`${family}: a receipt's price is the row's`, () => {
    for (const { event, exact, prices } of events)
      for (const p of prices) {
        if (exact != null) assert.equal(p.value, exact.replace(/\.?0+$/, ""), `${event} ${p.label}`);
        (exact != null ? assert.doesNotMatch : assert.match)(p.note, /approximate/, `${event} ${p.label}`);
      }
  });

test("Fluid's price is the vault's integer at its scale", () => {
  assert.ok(fluidScale.length > 0);
  for (const { exact, want, number } of fluidScale) {
    assert.equal(exact, want);
    assert.ok(Math.abs(Number(exact) / number - 1) < 1e-14);
  }
});

test("a price known as a number says so, and another block's digits do not stand for it", () => {
  assert.deepEqual(operand, {
    exact: { value: "2,641.6518652864827144 USDC", note: "at block" },
    number: { value: "2,641.65186528648", note: "at block; last digits approximate" },
    other: { value: "2,700.5", note: "last digits approximate" },
    short: { value: "12.5", note: "at block; last digits approximate" },
    zero: { value: "0" },
  });
});

test("Lido Lend's price chip has the oracle read's digits", () => {
  assert.ok(lidoChips.length > 0);
  for (const [chip, exact] of lidoChips) assert.equal(chip, exact);
});

test("a Liquity V1 row without a price takes its read's digits, and a kept read without them has none", () => {
  assert.deepEqual(v1Read, { read: "2641.6518652864827144", row: "2700.5", rowNumber: null, kept: null });
});

test("a Trove panel's inputs have every digit of the integers read", () => {
  const read = "TroveManager.getLatestTroveData()";
  assert.deepEqual(trovePanel["debt"], ["1,234.567890123450000123 ebUSD", ""]);
  assert.deepEqual(trovePanel["collateral"], ["2,000.000000000000000001 sUSDe", ""]);
  assert.deepEqual(trovePanel["rate"], ["4.1000000000000001%", read]);
  assert.deepEqual(trovePanel["recorded debt"], ["1,230.000000000000000001 ebUSD", read]);
  assert.deepEqual(trovePanel["price"], ["$1.218500000000000001", ""]);
});
