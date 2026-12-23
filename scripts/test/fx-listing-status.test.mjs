/* f(x)'s listing table: a closed position is Liquidated where its last loan
 * was, as its card and page say; an api without the word counts any. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    path.join(REPO, "node_modules/.bin/tsx"),
    ["--tsconfig", "tsconfig.json", "scripts/test/fx-listing-status.render.mjs"],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("a closed position's word is its last loan's", () => {
  assert.equal(got.earlier, "Closed");
  assert.equal(got.last, "Liquidated");
});

test("an api without the word: any liquidation counts", () => {
  assert.equal(got.absent, "Liquidated");
  assert.equal(got.never, "Closed");
});

test("an open position is open", () => assert.equal(got.open, "Open"));
