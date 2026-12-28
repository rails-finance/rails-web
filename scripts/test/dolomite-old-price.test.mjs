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

test("Dolomite: a row takes the nearest price within 7 days, and one with none is left out", () => {
  const { seven } = got;
  assert.deepEqual(seven.rows, [
    ["block", 2000],
    ["nearest", 2000],
    ["none", 0],
    ["latest", 5000],
  ]);
  assert.deepEqual(seven.legs, [[[2, 4000, 0]], [[1, 2000, 0]], [[4, null, 1]], [[5, 25000, 0]]]);
  assert.match(seven.note, /^no price: the nearest one read for WETH is from \d+ \w+ \d{4}, more than 7 days/);
  assert.equal(seven.held, null);
  assert.match(seven.why.far, /^from /);
  assert.equal(seven.sums["dl-deposited"], 31000);
});

test("Dolomite: a balance keeps the price its event took, over an older close, dated by its own day", () => {
  const { later, ...moved } = got.moved;
  assert.deepEqual(
    later.map(([price]) => price),
    [3000, 3000],
  );
  assert.equal(later[0][1], null);
  assert.match(later[1][1], /^No newer price recorded: WETH from \d+ \w+ '24\.$/);
  assert.deepEqual(moved, { row: ["nearest", 3000], held: 6000, price: 3000, old: null });
});
