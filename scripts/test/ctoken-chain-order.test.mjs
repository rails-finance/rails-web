// lib/shared/ctoken-ledger.ts `inChainOrder`: the order the Compound V2 and
// Moonwell replays read an account's events in. The number an event id ends
// with restarts in each transaction, so it cannot order two transactions of
// one block. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { inChainOrder } from "../../lib/shared/ctoken-ledger.ts";

/** An event at log `log` of transaction `tx`, `txIndex`th in `block`. */
const ev = (block, tx, txIndex, log) => ({
  id: `mint:${tx}:${log}`,
  blockNumber: block,
  txHash: `0x${tx}`,
  ...(txIndex == null ? {} : { txIndex }),
});
const ids = (list) => list.map((e) => e.id);
const without = (list) => list.map(({ txIndex, ...e }) => e);

// Two transactions of one block whose log numbers interleave (0 and 5, then 2
// and 3), between two other blocks.
const chain = [
  ev(9, "z", 7, 40),
  ev(10, "b", 4, 0),
  ev(10, "b", 4, 5),
  ev(10, "a", 6, 2),
  ev(10, "a", 6, 3),
  ev(11, "c", 0, 1),
];

test("two transactions in a block stay apart, whatever their log numbers", () => {
  assert.deepEqual(ids(inChainOrder(chain)), ids(chain));
  assert.deepEqual(ids(inChainOrder([chain[3], chain[1], chain[5], chain[4], chain[0], chain[2]])), ids(chain));
});

test("one transaction's events go by their log", () => {
  const one = [ev(10, "a", 3, 2), ev(10, "a", 3, 9), ev(10, "a", 3, 10)];
  assert.deepEqual(ids(inChainOrder([one[2], one[0], one[1]])), ids(one));
  assert.deepEqual(ids(inChainOrder(without([one[2], one[0], one[1]]))), ids(one));
});

test("events that arrive newest first end oldest first", () => {
  assert.deepEqual(ids(inChainOrder([...chain].reverse())), ids(chain));
});

test("without transaction indexes a block's transactions keep the order they came in", () => {
  assert.deepEqual(ids(inChainOrder(without(chain))), ids(chain));
  assert.deepEqual(ids(inChainOrder(without([...chain].reverse()))), ids(chain));
  const some = chain.map((e, i) => (i === 2 ? without([e])[0] : e));
  assert.deepEqual(ids(inChainOrder(some)), ids(chain), "one event without an index");
});

test("two events of one log keep the order they came in", () => {
  const both = [
    { ...ev(10, "a", 3, 2), id: "transfer_in:a:2" },
    { ...ev(10, "a", 3, 2), id: "transfer_out:a:2" },
  ];
  assert.deepEqual(ids(inChainOrder(both)), ids(both));
  assert.deepEqual(inChainOrder([]), []);
});
