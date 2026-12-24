// A Dolomite event's dollars at an old price say so, as the chart does
// (lib/dolomite/flows.ts). Run: npm test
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
      "scripts/test/dolomite-old-price.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("Dolomite: a market priced 60 days before the event is on an old price, unless the daily prices land", () => {
  assert.deepEqual(got.refused, {
    collateral: { word: "Old price", lines: ["No newer price recorded: WETH from 14 Nov '23."] },
    debt: null,
  });
  assert.deepEqual(got.read, { collateral: null, debt: null });
});
