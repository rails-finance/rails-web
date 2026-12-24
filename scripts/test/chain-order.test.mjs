// lib/shared/event-order.ts `inChainOrder`: the order the position pages read
// an account's events in. The log number an event id carries restarts in each
// transaction, so it cannot order two transactions of one block. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { inChainOrder, logOfId } from "../../lib/shared/event-order.ts";

registerAppResolver();
const { liquityV2FlowEvents, replayLiquity } = await import("../../lib/shared/liquity-flows.ts");
const { liquityV1FlowEvents } = await import("../../lib/liquity-v1/flows.ts");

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

// The direction is read from the list, and a list joined from two that run
// opposite ways has none: the longer one decides.
test("a short page newest first, with a longer folder after it, needs the transaction index", () => {
  const block = [ev(20, "a", 4, 9), ev(20, "b", 7, 2)];
  const page = [ev(22, "o", 0, 3), ev(21, "n", 0, 3), block[1], block[0]];
  const members = [5, 6, 7, 8, 9].map((n) => ev(n, `m${n}`, 0, 1));
  const chained = [...members, ...block, page[1], page[0]];
  assert.deepEqual(ids(inChainOrder([...page, ...members])), ids(chained));
  const swapped = [...members, block[1], block[0], page[1], page[0]];
  assert.deepEqual(
    ids(inChainOrder(without([...page, ...members]))),
    ids(swapped),
    "with none, the block stays turned",
  );
});

// ── The saved histories, in the order the pages had before ──
const fixture = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));

/** The order Compound V2 and Moonwell took their events in before the function
 *  was shared (lib/shared/ctoken-ledger.ts). */
function earlierCTokenOrder(events) {
  const newestFirst = events.length > 1 && events[0].blockNumber > events[events.length - 1].blockNumber;
  const list = newestFirst ? [...events].reverse() : events;
  const logOf = (id) => Number(/[:-](\d+)$/.exec(id)?.[1] ?? 0);
  const known = list.every((e) => e.txIndex != null);
  const arrived = new Map();
  for (const e of list) if (!arrived.has(e.txHash)) arrived.set(e.txHash, arrived.size);
  const txOf = (e) => (known ? e.txIndex : arrived.get(e.txHash));
  return list
    .map((e, i) => ({ e, i }))
    .sort(
      (a, b) =>
        a.e.blockNumber - b.e.blockNumber || txOf(a.e) - txOf(b.e) || logOf(a.e.id) - logOf(b.e.id) || a.i - b.i,
    )
    .map((x) => x.e);
}

for (const name of ["compound-v2-flows", "moonwell-flows"])
  test(`${name}: every saved history keeps the order it had`, () => {
    const { fixtures } = fixture(name);
    assert.ok(fixtures.length > 0 && fixtures.every((f) => f.events.length > 1));
    for (const f of fixtures)
      for (const list of [f.events, [...f.events].reverse()])
        assert.deepEqual(ids(inChainOrder(list)), ids(earlierCTokenOrder(list)), f.name);
  });

/** The order the Trove replay took its events in before: time, block, and the
 *  number after an id's underscore. Each is given a transaction of its own, so
 *  the shared order leaves them as listed. */
const earlierTroveOrder = (events) => {
  const logOf = (id) => Number(id.split("_").pop()) || 0;
  return [...events]
    .sort((a, b) => a.ts - b.ts || a.block - b.block || logOf(a.id) - logOf(b.id))
    .map((e, i) => ({ ...e, tx: `${i}` }));
};

test("six saved Troves replay as they did, 72 blocks of two transactions among them", () => {
  let shared = 0;
  for (const name of ["v1-liquidated", "v1-lives", "v1-redeemed", "v2-liquidated", "v2-redeemed", "v2-zombie"]) {
    const j = fixture(`liquity-flows-${name}`);
    const events = name.startsWith("v1")
      ? liquityV1FlowEvents({ events: j.events, daily: [], reads: new Map(Object.entries(j.reads ?? {})) }).events
      : liquityV2FlowEvents(j.events);
    const txs = new Map();
    for (const e of events) txs.set(e.block, (txs.get(e.block) ?? new Set()).add(e.tx));
    shared += [...txs.values()].filter((s) => s.size > 1).length;
    const steps = (list) => replayLiquity(list).map(({ ev: { tx, ...rest }, ...step }) => ({ ...step, ev: rest }));
    assert.deepEqual(steps(events), steps(earlierTroveOrder(events)), name);
  }
  assert.equal(shared, 72);
});
