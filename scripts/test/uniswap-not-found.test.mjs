// A Uniswap position's 404 (ui-jobs 1230): a number with no NFT now and no
// history held; an address whose id is no number names no position. Drawn in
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

test("a number with no NFT and no history is named by its version", () => {
  assert.equal(got.v4.heading, "No Uniswap V4 position has this number");
  assert.equal(got.v3.heading, "No Uniswap V3 position has this number");
});

test("under it, the page allows for a burn not held yet", () => {
  for (const page of [got.v3, got.v4])
    assert.equal(
      page.body,
      "Rails found no history for this number. A position burned in the last few minutes may not show here yet.",
    );
});

test("an id that is no number gets the general 404", () => {
  assert.equal(got.word.heading, "Page not found");
});
