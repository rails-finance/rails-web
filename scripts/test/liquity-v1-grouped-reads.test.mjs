/* Liquity V1: the page asks for its transactions' event reads twelve a request,
 * and for none it holds. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    path.join(REPO, "node_modules/.bin/tsx"),
    ["--tsconfig", "tsconfig.json", "scripts/test/liquity-v1-grouped-reads.render.mjs"],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("thirty transactions are three requests, without the one a card has read", () => {
  assert.deepEqual(got.first, { requests: [12, 12, 5], read: 30, price: 1530 });
});

test("a read the page holds is not asked for again, by the page or by a card", () => {
  assert.deepEqual(got.again, []);
});

test("the flows and the outcome share what either has read", () => {
  assert.deepEqual(got.together, [12, 8]);
});

test("a failed read is absent, and asked for once more", () => {
  assert.deepEqual(got.missed, { requests: [3, 1], read: [71, 73] });
});

test("a sample page asks for nothing", () => {
  assert.deepEqual(got.sample, { requests: [], read: 1 });
});
