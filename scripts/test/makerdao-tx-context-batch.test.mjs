// The vault page's transaction contexts in batches (lib/makerdao/tx-context-batch.ts):
// at most 20 a request, read at most 6 at a time, and one failed read costs
// only its own entry.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  TX_CONTEXT_BATCH_CHARS,
  TX_CONTEXT_BATCH_CONCURRENCY,
  TX_CONTEXT_BATCH_MAX,
  encodeTxContextItems,
  parseTxContextItems,
  readEachLimited,
  txContextBatches,
} from "../../lib/makerdao/tx-context-batch.ts";

const tx = (n) => `0x${n.toString(16).padStart(64, "0")}`;
const addr = (n) => `0x${n.toString(16).padStart(40, "0")}`;

test("a batch round-trips through its query", () => {
  const items = [
    { tx: tx(1), addresses: [] },
    { tx: tx(2), addresses: [addr(1), addr(2)] },
  ];
  assert.deepEqual(parseTxContextItems(encodeTxContextItems(items)), items);
});

test("a malformed, empty or oversized batch is refused", () => {
  assert.equal(parseTxContextItems(null), null);
  assert.equal(parseTxContextItems("0x12"), null);
  assert.equal(parseTxContextItems(`${tx(1)}:${Array.from({ length: 9 }, (_, i) => addr(i)).join(",")}`), null);
  const many = Array.from({ length: TX_CONTEXT_BATCH_MAX + 1 }, (_, i) => ({ tx: tx(i + 1), addresses: [] }));
  assert.equal(parseTxContextItems(encodeTxContextItems(many)), null);
});

test("45 transactions go as three batches of at most 20", () => {
  const items = Array.from({ length: 45 }, (_, i) => ({ tx: tx(i + 1), addresses: [] }));
  const batches = txContextBatches(items);
  assert.deepEqual(
    batches.map((b) => b.length),
    [20, 20, 5],
  );
  assert.deepEqual(batches.flat(), items);
});

test("a batch with long address lists stays under the query cap", () => {
  const items = Array.from({ length: 20 }, (_, i) => ({
    tx: tx(i + 1),
    addresses: Array.from({ length: 8 }, (_, j) => addr(i * 8 + j + 1)),
  }));
  const batches = txContextBatches(items);
  assert.ok(batches.length > 1);
  assert.ok(batches.every((b) => encodeTxContextItems(b).length <= TX_CONTEXT_BATCH_CHARS));
  assert.deepEqual(batches.flat(), items);
});

test("reads run at most six at a time, and a failed read is null without stopping the rest", async () => {
  let live = 0;
  let peak = 0;
  const got = await readEachLimited(
    Array.from({ length: 20 }, (_, i) => i),
    TX_CONTEXT_BATCH_CONCURRENCY,
    async (i) => {
      live++;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 5));
      live--;
      if (i === 3) throw new Error("404 from tx-facts");
      return i * 10;
    },
  );
  assert.equal(peak, 6);
  assert.equal(got[3], null);
  assert.deepEqual(
    got.filter((g) => g != null),
    Array.from({ length: 20 }, (_, i) => i * 10).filter((v) => v !== 30),
  );
});
