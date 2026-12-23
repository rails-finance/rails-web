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
  assert.deepEqual(got.askedServed, [got.hash[1]]);
  assert.deepEqual(got.served.held, [true, false]);
});

test("the flows take the price, the fee and the gas from the row's read", () => {
  assert.deepEqual(got.served.prices, [1500, 1600]);
  assert.equal(got.served.fee, 10);
  assert.deepEqual(got.served.gas, { eth: 0.02, txs: 2, unread: 0 });
});

test("an api without the field: every transaction is asked for", () => {
  assert.deepEqual(got.askedOld, [got.hash[2], got.hash[3]]);
  assert.deepEqual(got.old.held, [false, false]);
});
