/* Liquity V1: a row that brings its stored event read is not asked for again;
 * a row without one is, and so is every row of an api without the field. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    path.join(REPO, "node_modules/.bin/tsx"),
    ["--tsconfig", "tsconfig.json", "scripts/test/liquity-v1-served-reads.render.mjs"],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("only the row with no stored read is asked for", () => {
  assert.deepEqual(got.askedServed, [got.hash[2]]);
  assert.deepEqual(got.served.held, [true, false]);
});

test("the flows take the price, the fee and the gas from the row's read", () => {
  assert.deepEqual(got.served.prices, [1500, 1600]);
  assert.equal(got.served.fee, 10);
  assert.deepEqual(got.served.gas, { eth: 0.02, txs: 2, unread: 0 });
});

test("an api without the field: every transaction is asked for", () => {
  assert.deepEqual(got.askedOld, [got.hash[3], got.hash[4]]);
  assert.deepEqual(got.old.held, [false, false]);
});

test("a liquidated life's outcome comes from its rows' reads", () => {
  assert.deepEqual(got.liquidation.asked, []);
  const o = got.liquidation.outcome;
  assert.equal(o.lusdReceived, 2000);
  assert.equal(o.liquidationPrice, 260);
  assert.equal(o.ethLost, 5);
  assert.equal(o.route.liquidatorLusd, "200");
});

test("a close is priced from its row's read, and a redemption from its row", () => {
  assert.deepEqual(got.close.asked, []);
  assert.equal(got.close.read.priceUsd, 1700);
  assert.equal(got.close.read.lusdBurnedFromOwner, "1010");
  assert.deepEqual(got.close.prices, [1500, 1450, 1700]);
  assert.deepEqual(got.close.askedFlows, []);
});

test("an incomplete read, or another transaction's, is asked for", () => {
  assert.deepEqual(got.partial, [got.hash[31], got.hash[32], got.hash[33]]);
});

test("a long life counts every row that brought its read, and asks for at most 250 others", () => {
  assert.deepEqual(got.long, { read: 550, held: 300 });
});
