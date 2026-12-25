// The capture scripts' reading of the liquidation button's answers
// (scripts/verify/lib/level-reads.mjs): a block named alone, a group of up to
// 12 with a missed block, and the read's path without its blocks.
import test from "node:test";
import assert from "node:assert/strict";
import { answersOf, readPathOf } from "../verify/lib/level-reads.mjs";

test("a block named alone is its answer", () => {
  assert.deepEqual(answersOf("/api/chain/compound/factors-at-block?market=usdc&block=17000000", { lt: 1 }), [
    ["17000000", { lt: 1 }],
  ]);
});

test("a group gives each answered block, a missed one left out", () => {
  const body = { reads: { 17000000: { lt: 1 }, 17000100: null, "17000200:0xab": { lt: 2 } }, refused: ["17000100"] };
  assert.deepEqual(
    answersOf("/api/chain/spark/position-state?wallet=0x1&blocks=17000000,17000100,17000200:0xab", body),
    [
      ["17000000", { lt: 1 }],
      ["17000200:0xab", { lt: 2 }],
    ],
  );
});

test("a group with no reads, or no body, gives nothing", () => {
  assert.deepEqual(answersOf("/api/x?blocks=1,2", { error: "no" }), []);
  assert.deepEqual(answersOf("/api/x?blocks=1,2", null), []);
  assert.deepEqual(answersOf("/api/x?wallet=0x1", { lt: 1 }), []);
});

test("the read's path drops its block, blocks and tx", () => {
  assert.equal(
    readPathOf("http://localhost:3000/api/chain/ctoken-liquidity-at?protocol=compound-v2&factors=a,b&blocks=1,2"),
    "/api/chain/ctoken-liquidity-at?protocol=compound-v2&factors=a%2Cb",
  );
  assert.equal(
    readPathOf("/api/chain/compound/factors-at-block?market=usdc&block=5&tx=0x1"),
    "/api/chain/compound/factors-at-block?market=usdc",
  );
});
