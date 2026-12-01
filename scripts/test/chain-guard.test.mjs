// The chain-id check on every shared chain client (lib/sources/chain/chain-guard.ts,
// ui-jobs 932), against a mocked fetch.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createPublicClient, fallback, http } from "viem";
import { base } from "viem/chains";
import { ChainMismatchError, chainIdChecked } from "../../lib/sources/chain/chain-guard.ts";

const URL = "https://rpc.example/base";

/** A fetch answering eth_chainId from `chainId()` and eth_blockNumber with
 *  0x10; returns the methods asked, in order. */
function mock(t, chainId) {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    seen.push(method);
    if (method === "eth_chainId") {
      const answer = chainId();
      if (answer instanceof Error) throw answer;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: answer }), { status: 200 });
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: "0x10" }), { status: 200 });
  });
  return seen;
}

const client = () => createPublicClient({ chain: base, transport: chainIdChecked(http(URL, { retryCount: 0 })) });

test("the endpoint's chain matches: asked once, then every read goes through", async (t) => {
  const seen = mock(t, () => "0x2105");
  const c = client();
  assert.equal(await c.getBlockNumber({ cacheTime: 0 }), BigInt(16));
  assert.equal(await c.getBlockNumber({ cacheTime: 0 }), BigInt(16));
  assert.deepEqual(seen, ["eth_chainId", "eth_blockNumber", "eth_blockNumber"]);
});

test("another chain: every read throws ChainMismatchError and nothing else is sent", async (t) => {
  t.mock.method(console, "error", () => {});
  const seen = mock(t, () => "0x1");
  const c = client();
  for (let i = 0; i < 3; i++) {
    await assert.rejects(c.getBlockNumber({ cacheTime: 0 }), (e) => {
      let x = e;
      while (x && !(x instanceof ChainMismatchError)) x = x.cause;
      assert.ok(x, "a ChainMismatchError in the cause chain");
      assert.equal(x.expected, 8453);
      assert.equal(x.answered, 1);
      assert.doesNotMatch(String(e.message), /rpc\.example/);
      return true;
    });
  }
  assert.deepEqual(seen, ["eth_chainId"]);
});

test("a check that does not answer is asked again on the next read", async (t) => {
  let calls = 0;
  const seen = mock(t, () => (++calls === 1 ? new TypeError("fetch failed") : "0x2105"));
  const c = client();
  await assert.rejects(c.getBlockNumber({ cacheTime: 0 }));
  assert.equal(await c.getBlockNumber({ cacheTime: 0 }), BigInt(16));
  assert.deepEqual(seen, ["eth_chainId", "eth_chainId", "eth_blockNumber"]);
});

test("a request for eth_chainId passes through unchecked", async (t) => {
  const seen = mock(t, () => "0x1");
  assert.equal(await client().request({ method: "eth_chainId" }), "0x1");
  assert.deepEqual(seen, ["eth_chainId"]);
});

test("a mismatch logs one line with both chain ids and no URL", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  mock(t, () => "0x1");
  const c = client();
  for (let i = 0; i < 3; i++) await assert.rejects(c.getBlockNumber({ cacheTime: 0 }));
  assert.equal(logged.mock.callCount(), 1);
  const line = logged.mock.calls[0].arguments.join(" ");
  assert.match(line, /chain 8453 answered eth_chainId 1/);
  assert.doesNotMatch(line, /rpc\.example/);
});

test("a fallback pair: each URL is asked eth_chainId once over two reads", async (t) => {
  const PRIMARY = "https://rpc.example/primary";
  const SECOND = "https://rpc.example/second";
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const { id, method } = JSON.parse(init.body);
    seen.push([String(url), method]);
    // The primary answers its chain id and refuses every read, so both URLs serve.
    if (String(url) === PRIMARY && method !== "eth_chainId") return new Response("busy", { status: 503 });
    const result = method === "eth_chainId" ? "0x2105" : "0x10";
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
  });
  const c = createPublicClient({
    chain: base,
    transport: fallback(
      [chainIdChecked(http(PRIMARY, { retryCount: 0 })), chainIdChecked(http(SECOND, { retryCount: 0 }))],
      {
        rank: false,
      },
    ),
  });
  assert.equal(await c.getBlockNumber({ cacheTime: 0 }), BigInt(16));
  assert.equal(await c.getBlockNumber({ cacheTime: 0 }), BigInt(16));
  const chainIds = (u) => seen.filter(([url, m]) => url === u && m === "eth_chainId").length;
  assert.equal(chainIds(PRIMARY), 1);
  assert.equal(chainIds(SECOND), 1);
  assert.equal(seen.length, 6);
});
