// lib/shared/event-order.ts `inChainOrder`: the order the position pages read
// an account's events in. The log number an event id carries restarts in each
// transaction, so it cannot order two transactions of one block. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { inChainOrder, logOfId } from "../../lib/shared/event-order.ts";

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

test("a log number is read from every family's id", () => {
  const tx = "ab".repeat(32);
  const pool = `0x${"cd".repeat(20)}`;
  for (const id of [
    `0x${tx}-12`, // Compound V3, Liquity V1
    `0x${tx}_12`, // Liquity V2
    `0x${tx}:12`, // Morpho
    `0x${tx}:12:borrow`, // Lido Lend
    `0x${tx}-12-withdraw`, // Compound V3 on Base
    `supply:${pool}:0x${tx}:12`, // Aave V3
    `transfer_in:${tx}:12`, // Maple
    `operate:0x${tx}:12:9041`, // Fluid
  ])
    assert.equal(logOfId(id), 12, id);
  assert.equal(logOfId("opening"), 0);
});

test("rows a folder opened to, listed after the rest, do not turn the list round", () => {
  const rest = [ev(20, "m", 1, 3), ev(21, "n", 0, 3), ev(22, "o", 0, 3)];
  const members = [ev(9, "z", 7, 40), ev(10, "b", null, 5), ev(10, "a", null, 2)];
  assert.deepEqual(ids(inChainOrder([...rest, ...members])), ids([...members, ...rest]));
});
