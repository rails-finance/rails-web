import assert from "node:assert/strict";
import { test } from "node:test";
import { headNotes } from "../verify/lib/head-notes.mjs";

const side = (id, movePp, aboveFloor = true) => ({ id, movePp, aboveFloor });
const sides = [side("gho", 1.2), side("usdc", -0.3), side("weth", 0.0049), side("eurc", 0), side("wbtc", 0.4, false)];

test("from the page's live read, a move under 0.005 points owes no row and a drawn one is flat", () => {
  const ok = headNotes(sides, ["gho", "usdc"], true);
  assert.deepEqual(ok, { owed: ["gho", "usdc"], undecided: [], missing: [], flat: [], faults: [] });
  assert.deepEqual(headNotes(sides, ["gho", "usdc", "weth"], true).flat, ["weth"]);
  assert.deepEqual(headNotes([side("a", -0.005)], [], true).missing, ["a"]);
});

test("from another read, a side near the line may be drawn or not, and one well past it is owed", () => {
  for (const head of [
    ["gho", "usdc"],
    ["gho", "usdc", "weth"],
  ]) {
    const r = headNotes(sides, head, false);
    assert.deepEqual([r.missing, r.flat, r.faults], [[], [], []]);
    assert.deepEqual(r.undecided, ["weth", "eurc"]);
  }
  assert.deepEqual(headNotes(sides, ["usdc"], false).missing, ["gho"]);
});

test("a row below the floor or for a side not held is a fault whichever read is used", () => {
  for (const sameRead of [true, false])
    assert.deepEqual(headNotes(sides, ["gho", "usdc", "wbtc", "dai"], sameRead).faults, ["wbtc", "dai"]);
});
