// A position card and its copied text print "< $0.01" for a holding worth
// under a cent, half a cent and up included, and so does a MakerDAO sheet's
// liquidation price (ui-jobs 1382). Sums and ranks keep the rounded cent.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/small-dollar-cards.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

const CARDS = ["aaveV3", "compoundV2", "compoundV3", "compoundV3Copy", "liquityV1", "liquityV2"];
const each = (cards, text) => {
  assert.deepEqual(Object.keys(cards), CARDS);
  for (const [name, drawn] of Object.entries(cards))
    assert.deepEqual(drawn, [name === "compoundV3Copy" ? `(${text})` : text], name);
};

test("a card prints under a cent as such, from half a cent too, and a cent as a cent", () => {
  each(read.half, "< $0.01");
  each(read.under, "< $0.01");
  each(read.cent, "$0.01");
});

test("what sums and ranks add up stays the rounded cent", () => {
  assert.deepEqual(read.figure, { held: 0.01, printed: 0.007, zero: 0 });
});

test("each receipt says how its card prints a figure under a cent, and nothing of a cent", () => {
  const all = (row, words, figure) => ({
    aaveV3: row,
    compoundV2: row,
    compoundV3: row,
    liquityV1: words,
    liquityV2: words,
    fork: words,
    figure,
  });
  const shown = "to the cent, shown as < $0.01";
  assert.deepEqual(read.receipts.half, all(["$0.01", shown], shown, [0.01, 0.007]));
  assert.deepEqual(read.receipts.under, all(["< $0.01", null], shown, [0.003, 0.003]));
  assert.deepEqual(read.receipts.cent, all(["$0.01", null], "to the cent", [0.01, 0.01]));
});

test("MakerDAO's Liquidates at under a cent, and its change", () => {
  assert.deepEqual(read.maker.sample, ["$1,817.37", "No change"]);
  assert.deepEqual(read.maker.under, ["< $0.01", "No change"]);
  assert.deepEqual(read.maker.moved, ["< $0.01", "▲ < $0.01"]);
});
