// The vault page's transaction contexts in batches (lib/makerdao/tx-context-batch.ts):
// at most 20 a request, read at most 6 at a time, one failed read costs only
// its entry, and the entries left without an answer are asked again.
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
  readTxBatchWithRetry,
  txContextBatches,
  txContextKey,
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

test("entries left null are asked again after 1.5 s and 3 s, and only those", async () => {
  const items = Array.from({ length: 4 }, (_, i) => ({ tx: tx(i + 1), addresses: [] }));
  const asked = [];
  const waits = [];
  // tx 2 answers on the second try; tx 3 never does.
  const got = await readTxBatchWithRetry(
    items,
    async (left) => {
      asked.push(left.map((i) => i.tx));
      return Object.fromEntries(
        left.map((i) => {
          const ok = i.tx !== tx(3) && (i.tx !== tx(2) || asked.length > 1);
          return [txContextKey(i), ok ? { tx: i.tx } : null];
        }),
      );
    },
    async (ms) => void waits.push(ms),
  );
  assert.deepEqual(waits, [1500, 3000]);
  assert.deepEqual(asked, [items.map((i) => i.tx), [tx(2), tx(3)], [tx(3)]]);
  assert.deepEqual([...got.keys()].sort(), [tx(1), tx(2), tx(4)].map((t) => `${t}|`).sort());
});

test("a batch whose request failed whole is not asked again here", async () => {
  let calls = 0;
  const got = await readTxBatchWithRetry(
    [{ tx: tx(1), addresses: [] }],
    async () => {
      calls++;
      return null;
    },
    async () => {},
  );
  assert.equal(calls, 1);
  assert.equal(got.size, 0);
});
