// Batches under a byte budget, a 413 halved (lib/sources/chain/byte-batch.ts,
// ui-jobs 933), against a mocked fetch.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { base } from "viem/chains";
import { byteBatchedHttp, splitByBytes } from "../../lib/sources/chain/byte-batch.ts";

const URL = "https://rpc.example/base";
const ADDR = (i) => "0x" + i.toString(16).padStart(40, "0");

/** A fetch answering each call in a batch with its address, in reverse order,
 *  unless `refuse(calls)` names an HTTP status for the POST. Returns each POST's
 *  body size and call count. */
function mock(t, refuse = () => null) {
  const posts = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const calls = JSON.parse(init.body);
    posts.push({ bytes: Buffer.byteLength(init.body), n: calls.length });
    const status = refuse(calls);
    if (status) return new Response(JSON.stringify({ error: "refused" }), { status });
    const answers = calls.map((c) =>
      c.params[0] === ADDR(99)
        ? { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: "execution reverted" } }
        : { jsonrpc: "2.0", id: c.id, result: c.params[0] },
    );
    return new Response(JSON.stringify(answers.reverse()), { status: 200 });
  });
  return posts;
}

const transport = (maxBodyBytes, batchSize = 60) =>
  byteBatchedHttp(URL, { batchSize, wait: 1, maxBodyBytes })({ chain: base });
const call = (tr, i) => tr.request({ method: "eth_getBalance", params: [ADDR(i), "latest"] });
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

test("splitByBytes: consecutive chunks within the budget, an oversized item alone", () => {
  const items = ["a".repeat(10), "b".repeat(10), "c".repeat(40), "d".repeat(10)];
  const chunks = splitByBytes(items, 30);
  assert.deepEqual(chunks, [[items[0], items[1]], [items[2]], [items[3]]]);
  for (const c of chunks) if (c.length > 1) assert.ok(Buffer.byteLength(JSON.stringify(c)) <= 30);
});

test("a batch over the budget goes as several POSTs, each within it, answers matched by id", async (t) => {
  const posts = mock(t);
  const tr = transport(600);
  const got = await Promise.all(range(20).map((i) => call(tr, i)));
  assert.deepEqual(got, range(20).map(ADDR));
  assert.ok(posts.length >= 3, `${posts.length} POSTs`);
  assert.equal(
    posts.reduce((s, p) => s + p.n, 0),
    20,
  );
  for (const p of posts) assert.ok(p.bytes <= 600, `${p.bytes} bytes`);
});

test("under the budget: one POST, as before", async (t) => {
  const posts = mock(t);
  const tr = transport(1024 * 1024);
  await Promise.all(range(20).map((i) => call(tr, i)));
  assert.deepEqual(
    posts.map((p) => p.n),
    [20],
  );
});

test("a 413 halves the batch and sends each half again, down to what answers", async (t) => {
  const posts = mock(t, (calls) => (calls.length > 2 ? 413 : null));
  const tr = transport(1024 * 1024);
  const got = await Promise.all(range(8).map((i) => call(tr, i)));
  assert.deepEqual(got, range(8).map(ADDR));
  // 8 refused, 4 + 4 refused, then four POSTs of 2.
  assert.deepEqual(
    posts.map((p) => p.n),
    [8, 4, 4, 2, 2, 2, 2],
  );
});

test("a single call refused 413 throws with that status", async (t) => {
  mock(t, () => 413);
  const tr = transport(1024 * 1024);
  await assert.rejects(call(tr, 1), (e) => e.status === 413);
});

test("one chunk's refusal fails that chunk's calls only", async (t) => {
  mock(t, (calls) => (calls.some((c) => c.params[0] === ADDR(1)) ? 429 : null));
  const tr = transport(600);
  const got = await Promise.allSettled(range(20).map((i) => call(tr, i)));
  const failed = got.filter((r) => r.status === "rejected");
  assert.ok(failed.length > 0 && failed.length < 20);
  assert.ok(failed.every((r) => r.reason.status === 429));
  assert.equal(got[0].status, "rejected");
  assert.equal(got[19].status, "fulfilled");
});

test("a call's JSON-RPC error throws with its code; the batch's other calls answer", async (t) => {
  mock(t);
  const tr = transport(1024 * 1024);
  const [bad, good] = await Promise.allSettled([call(tr, 99), call(tr, 2)]);
  assert.equal(bad.status, "rejected");
  assert.equal(bad.reason.code, -32000);
  assert.equal(good.value, ADDR(2));
});

test("more calls than batchSize: a new batch starts", async (t) => {
  const posts = mock(t);
  const tr = transport(1024 * 1024, 5);
  await Promise.all(range(12).map((i) => call(tr, i)));
  assert.deepEqual(
    posts.map((p) => p.n),
    [5, 5, 2],
  );
});
