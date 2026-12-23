/* MakerDAO: an ended vault takes the api's word, which rails-server migration
 * 558 words by its latest life; without one, any seizure makes it Liquidated. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    path.join(REPO, "node_modules/.bin/tsx"),
    ["--tsconfig", "tsconfig.json", "scripts/test/makerdao-ended-status.render.mjs"],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const LIQUIDATED = {
  table: "Liquidated",
  past: true,
  wallet: "liquidated",
  result: "liquidated by auction",
  share: "Liquidated",
};
const CLOSED = { table: "Closed", past: true, wallet: "closed", result: null, share: "Closed" };

test("before migration 558 the served word is the whole record's", () => {
  assert.deepEqual(got.before558, LIQUIDATED);
});

test("after it, a vault its owner emptied since reads Closed on every surface", () => {
  assert.deepEqual(got.after558, CLOSED);
});

test("with no served word, any seizure makes an ended vault Liquidated", () => {
  assert.deepEqual(got.absent, LIQUIDATED);
  assert.deepEqual(got.absentNever, { ...CLOSED, past: false });
  assert.deepEqual(got.behind, LIQUIDATED);
});

test("a vault that holds something is open whatever the served word", () => {
  assert.equal(got.held.table, "Open");
  assert.equal(got.held.wallet, "open");
  assert.equal(got.held.share, "Open");
});
