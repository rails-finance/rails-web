// A Uniswap position's 404 (ui-jobs 1230): a number with no NFT now may have
// been burned; an address whose id is no number names no position. Drawn in
// scripts/test/uniswap-not-found.render.mjs.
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
      "scripts/test/uniswap-not-found.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("a number with no NFT is said to be closed or never to have existed", () => {
  assert.equal(got.v4, "This Uniswap V4 position is closed or never existed");
  assert.equal(got.v3, "This Uniswap V3 position is closed or never existed");
});

test("an id that is no number gets the general 404", () => {
  assert.equal(got.word, "Page not found");
});
