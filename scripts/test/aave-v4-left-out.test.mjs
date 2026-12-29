// A Liquidatable list of Aave V4 says how many positions it could not judge for
// want of a price (ui-jobs 1324). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/aave-v4-left-out.render.mjs"],
    { cwd: join(import.meta.dirname, "..", ".."), encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);

test("the count line and an empty list say how many were left out, and nothing where none was", () => {
  assert.equal(got.some, "1 open position · 3 left out: a price is missing");
  assert.equal(got.empty, "1 left out: a price is missing");
  assert.equal(got.none, "1 open position");
});

test("every page asks for the missing ones last; an api that does not count them adds no words", () => {
  assert.deepEqual(got.asked, Array(4).fill(["1", "last"]));
  assert.deepEqual(got.notes, ["3 left out: a price is missing", null, null]);
});
