// Batches under a byte budget, a 413 halved (lib/sources/chain/byte-batch.ts,
// ui-jobs 933), and calls a render deadline abandoned (read-scope.ts,
// ui-jobs 966), against a mocked fetch.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { TimeoutError } from "viem";
import { base } from "viem/chains";

// byte-batch.ts imports "./read-scope" without an extension, as the app's
// bundler resolves it.
const hook = `
export async function resolve(spec, ctx, next) {
  if (spec === "./read-scope") return next("./read-scope.ts", ctx);
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { byteBatchedHttp, splitByBytes } = await import("../../lib/sources/chain/byte-batch.ts");
const { withReadDeadline, ReadAbandonedError } = await import("../../lib/sources/chain/read-scope.ts");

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

const transport = (maxBodyBytes, batchSize = 60, timeout) =>
  byteBatchedHttp(URL, { batchSize, wait: 1, maxBodyBytes, timeout })({ chain: base });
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

test("a refusal deep in the halving fails only the call it reached", async (t) => {
  // The reviewer's case: call 1 refused at any size, anything over 2 calls refused.
  const posts = mock(t, (calls) => (calls.length > 2 || calls.some((c) => c.params[0] === ADDR(1)) ? 413 : null));
  const tr = transport(1024 * 1024);
  const got = await Promise.allSettled(range(8).map((i) => call(tr, i)));
  assert.equal(got[0].status, "rejected");
  assert.equal(got[0].reason.status, 413);
  assert.deepEqual(
    got.slice(1).map((r) => r.value),
    range(8).slice(1).map(ADDR),
  );
  assert.equal(posts.length, 9);
});

/** A fetch that answers headers or a body only when its signal aborts.
 *  AbortSignal.timeout's timer does not hold the event loop open, so an
 *  interval does until the abort. */
function hang(t, where) {
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const keep = setInterval(() => {}, 1_000);
    const onAbort = (fn) =>
      init.signal.addEventListener("abort", () => {
        clearInterval(keep);
        fn(init.signal.reason);
      });
    if (where === "headers") return new Promise((_, reject) => onAbort(reject));
    const body = new ReadableStream({ start: (c) => onAbort((reason) => c.error(reason)) });
    return new Response(body, { status: 200 });
  });
}

test("headers that never come: viem's TimeoutError", async (t) => {
  hang(t, "headers");
  await assert.rejects(call(transport(1024 * 1024, 60, 50), 1), (e) => e instanceof TimeoutError);
});

test("a body that never ends: viem's TimeoutError", async (t) => {
  hang(t, "body");
  await assert.rejects(call(transport(1024 * 1024, 60, 50), 1), (e) => e instanceof TimeoutError);
});

test("an answer that is not an array: each call carries its error", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid batch" } }), {
        status: 200,
      }),
  );
  const tr = transport(1024 * 1024);
  const got = await Promise.allSettled([call(tr, 1), call(tr, 2)]);
  assert.ok(got.every((r) => r.status === "rejected" && r.reason.code === -32600));
});

test("an answer missing one call's id: that call fails, the others answer", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const calls = JSON.parse(init.body);
    const answers = calls
      .filter((c) => c.params[0] !== ADDR(2))
      .map((c) => ({ jsonrpc: "2.0", id: c.id, result: c.params[0] }));
    return new Response(JSON.stringify(answers), { status: 200 });
  });
  const tr = transport(1024 * 1024);
  const [one, two, three] = await Promise.allSettled([call(tr, 1), call(tr, 2), call(tr, 3)]);
  assert.equal(one.value, ADDR(1));
  assert.equal(two.status, "rejected");
  assert.match(two.reason.details, /no answer for this call's id/);
  assert.equal(three.value, ADDR(3));
});

test("a call that cannot be serialised fails its batch instead of hanging it", async (t) => {
  const posts = mock(t);
  const tr = transport(1024 * 1024);
  const loop = {};
  loop.self = loop;
  const got = await Promise.allSettled([tr.request({ method: "eth_call", params: [loop, "latest"] }), call(tr, 2)]);
  assert.ok(got.every((r) => r.status === "rejected"));
  assert.equal(posts.length, 0);
});

test("a 413's body is cancelled before the halves go out", async (t) => {
  const events = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const calls = JSON.parse(init.body);
    events.push(`post ${calls.length}`);
    if (calls.length > 2) {
      const body = new ReadableStream({ cancel: () => events.push(`cancel ${calls.length}`) });
      return new Response(body, { status: 413 });
    }
    const answers = calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: c.params[0] }));
    return new Response(JSON.stringify(answers), { status: 200 });
  });
  const tr = transport(1024 * 1024);
  await Promise.all(range(4).map((i) => call(tr, i)));
  assert.deepEqual(events, ["post 4", "cancel 4", "post 2", "post 2"]);
});

/** Collects console.warn lines for the test. */
function warnings(t) {
  const lines = [];
  t.mock.method(console, "warn", (...args) => lines.push(args.join(" ")));
  return lines;
}

const KEYED = "https://rpc.example:8443/base/SECRET-KEY?apikey=SECRET-QUERY";
const keyed = (maxBodyBytes = 1024 * 1024, timeout) =>
  byteBatchedHttp(KEYED, { batchSize: 60, wait: 1, maxBodyBytes, timeout })({ chain: base });

test("a 500 logs one line: host, call count, bytes, status; never the path or query", async (t) => {
  const posts = mock(t, () => 500);
  const lines = warnings(t);
  const tr = keyed();
  await Promise.allSettled(range(3).map((i) => call(tr, i)));
  assert.equal(lines.length, 1);
  assert.match(
    lines[0],
    /^\[chain-post-failed\] host=rpc\.example:8443 calls=3 bytes=\d+ ms=\d+ status=500 start=\S+ path=unknown$/,
  );
  assert.ok(lines[0].includes(`bytes=${posts[0].bytes} `));
  assert.ok(!/SECRET|\/base|apikey|https?:/.test(lines[0]));
  console.log("sample:", lines[0]);
});

test("a timeout on the headers and on the body each log one line with status=timeout", async (t) => {
  for (const where of ["headers", "body"]) {
    t.mock.restoreAll();
    hang(t, where);
    const lines = warnings(t);
    await assert.rejects(call(keyed(1024 * 1024, 50), 1), (e) => e instanceof TimeoutError);
    assert.equal(lines.length, 1, where);
    assert.match(
      lines[0],
      /^\[chain-post-failed\] host=rpc\.example:8443 calls=1 bytes=\d+ ms=\d+ status=timeout start=\S+ path=unknown$/,
    );
    assert.ok(!/SECRET|\/base|apikey/.test(lines[0]));
  }
});

test("no log on success, a 413 halving that then succeeds, a 429, or a JSON-RPC error", async (t) => {
  const lines = warnings(t);
  mock(t, (calls) => (calls.length > 2 ? 413 : null));
  const tr = keyed();
  await Promise.all(range(8).map((i) => call(tr, i)));
  await Promise.allSettled([call(tr, 99)]);
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 429 }));
  await Promise.allSettled([call(tr, 1)]);
  assert.deepEqual(lines, []);
});

test("a 500 inside a 413 halving logs one line per failed POST", async (t) => {
  mock(t, (calls) => (calls.length > 2 ? 413 : 500));
  const lines = warnings(t);
  const tr = keyed();
  await Promise.allSettled(range(8).map((i) => call(tr, i)));
  assert.equal(lines.length, 4);
  assert.ok(lines.every((l) => l.includes("calls=2 ") && l.includes(" status=500 ")));
});

// ── Calls a render deadline abandoned (ui-jobs 966) ─────────────────────────

/** Collects console.info lines for the test. */
function infos(t) {
  const lines = [];
  t.mock.method(console, "info", (...args) => lines.push(args.join(" ")));
  return lines;
}

/** Timers holding the event loop open. */
const heldTimers = () => process.getActiveResourcesInfo().filter((r) => r === "Timeout").length;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A fetch that answers each call with its address after `ms`, or never when
 *  `ms` is null; a hung or slow fetch fails when its signal aborts. Returns
 *  each POST's signal and the addresses it carried. */
function slow(t, ms) {
  const posts = [];
  t.mock.method(globalThis, "fetch", (_url, init) => {
    const calls = JSON.parse(init.body);
    posts.push({ signal: init.signal, addrs: calls.map((c) => c.params[0]) });
    return new Promise((resolve, reject) => {
      const timer =
        ms == null
          ? null
          : setTimeout(
              () =>
                resolve(
                  new Response(JSON.stringify(calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: c.params[0] })))),
                ),
              ms,
            );
      init.signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(init.signal.reason);
      });
    });
  });
  return posts;
}

test("a read its deadline raced out aborts its POST and leaves no timer behind", async (t) => {
  const posts = slow(t, null);
  const lines = infos(t);
  const tr = keyed();
  const before = heldTimers();
  const calls = [];
  const got = await withReadDeadline(
    30,
    () => {
      calls.push(call(tr, 1), call(tr, 2));
      return Promise.all(calls);
    },
    () => "late",
  );
  assert.equal(got, "late");
  for (const c of calls) await assert.rejects(c, (e) => e instanceof ReadAbandonedError);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].signal.aborted, true);
  await sleep(0);
  assert.equal(heldTimers(), before);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^\[chain-post-failed\] host=rpc\.example:8443 calls=2 bytes=\d+ ms=\d+ status=aborted /);
});

test("a call made in a scope already abandoned throws without being queued", async (t) => {
  const posts = slow(t, 5);
  const tr = keyed();
  let after;
  await withReadDeadline(
    10,
    async () => {
      await sleep(30);
      after = call(tr, 1).then(
        () => "answered",
        (e) => e,
      );
    },
    () => null,
  );
  await sleep(40);
  assert.ok((await after) instanceof ReadAbandonedError);
  assert.equal(posts.length, 0);
});

test("a POST carrying an abandoned call and a live one is not aborted; the live call answers", async (t) => {
  const posts = slow(t, 40);
  const tr = keyed();
  const live = call(tr, 2);
  let raced;
  const got = await withReadDeadline(
    10,
    () => (raced = call(tr, 1)),
    () => "late",
  );
  assert.equal(got, "late");
  await assert.rejects(raced, (e) => e instanceof ReadAbandonedError);
  assert.equal(await live, ADDR(2));
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].addrs, [ADDR(2), ADDR(1)]);
  assert.equal(posts[0].signal.aborted, false);
});

test("a call abandoned while still queued is not sent", async (t) => {
  const posts = slow(t, 1);
  const tr = byteBatchedHttp(KEYED, { batchSize: 60, wait: 40, maxBodyBytes: 1024 * 1024 })({ chain: base });
  const before = heldTimers();
  let raced;
  await withReadDeadline(
    10,
    () => (raced = call(tr, 1)),
    () => null,
  );
  await assert.rejects(raced, (e) => e instanceof ReadAbandonedError);
  // The batch held only the abandoned call: its wait is cleared and nothing goes out.
  assert.equal(heldTimers(), before);
  await sleep(60);
  assert.equal(posts.length, 0);

  // Beside a live call, the abandoned one is dropped from the batch.
  const live = call(tr, 2);
  await withReadDeadline(
    10,
    () => (raced = call(tr, 3)),
    () => null,
  );
  await assert.rejects(raced, (e) => e instanceof ReadAbandonedError);
  assert.equal(await live, ADDR(2));
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].addrs, [ADDR(2)]);
});

test("the log line carries the POST's start and its render's path, never the URL's path or key", async (t) => {
  mock(t, () => 500);
  const lines = warnings(t);
  const tr = byteBatchedHttp(KEYED, {
    batchSize: 60,
    wait: 1,
    maxBodyBytes: 1024 * 1024,
    pathOf: () => "/ethereum/aave-v3/0xabc",
  })({ chain: base });
  const before = Date.now();
  await Promise.allSettled([call(tr, 1)]);
  assert.equal(lines.length, 1);
  const m = lines[0].match(
    /^\[chain-post-failed\] host=rpc\.example:8443 calls=1 bytes=\d+ ms=\d+ status=500 start=(\S+) path=(\S+)$/,
  );
  assert.ok(m, lines[0]);
  const start = Date.parse(m[1]);
  assert.equal(new Date(start).toISOString(), m[1]);
  assert.ok(start >= before && start <= Date.now());
  assert.equal(m[2], "/ethereum/aave-v3/0xabc");
  assert.ok(!/SECRET|\/base|apikey|https?:/.test(lines[0]));
  console.log("sample:", lines[0]);
});

test("the retry layer asks an abandoned call once", async (t) => {
  const { rangeRefusalsFailAtOnce } = await import("../../lib/sources/chain/range-refusal.ts");
  slow(t, null);
  let asked = 0;
  const counted = (params) => {
    const tr = byteBatchedHttp(KEYED, { batchSize: 60, wait: 1, maxBodyBytes: 1024 * 1024 })(params);
    return { ...tr, request: (args, opts) => (asked++, tr.request(args, opts)) };
  };
  const tr = rangeRefusalsFailAtOnce(counted)({ chain: base });
  let raced;
  await withReadDeadline(
    10,
    () => (raced = call(tr, 1)),
    () => null,
  );
  await assert.rejects(raced, (e) => e instanceof ReadAbandonedError);
  await sleep(400);
  assert.equal(asked, 1);
});

test("a call of a method viem shares between callers is not abandoned with its scope", async (t) => {
  const posts = slow(t, 40);
  const tr = keyed();
  for (const method of ["eth_getCode", "eth_chainId"]) {
    let shared;
    const got = await withReadDeadline(
      10,
      () => (shared = tr.request({ method, params: [ADDR(5), "latest"] })),
      () => "late",
    );
    assert.equal(got, "late", method);
    assert.equal(await shared, ADDR(5), method);
  }
  assert.equal(posts.length, 2);
  assert.ok(posts.every((p) => !p.signal.aborted));
});

test("an outer scope's abort abandons the calls of a scope opened inside it", async (t) => {
  const posts = slow(t, null);
  const tr = keyed();
  let inner;
  const got = await withReadDeadline(
    10,
    () =>
      withReadDeadline(
        10_000,
        () => (inner = call(tr, 1)),
        () => "inner late",
      ),
    () => "outer late",
  );
  assert.equal(got, "outer late");
  await assert.rejects(inner, (e) => e instanceof ReadAbandonedError);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].signal.aborted, true);
});

test("a 413 halving whose calls are all abandoned aborts both halves", async (t) => {
  const signals = [];
  t.mock.method(globalThis, "fetch", (_url, init) => {
    const calls = JSON.parse(init.body);
    signals.push({ n: calls.length, signal: init.signal });
    if (calls.length > 1) return Promise.resolve(new Response("{}", { status: 413 }));
    return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
  });
  infos(t);
  const tr = keyed();
  const calls = [];
  await withReadDeadline(
    20,
    () => {
      calls.push(call(tr, 1), call(tr, 2));
      return Promise.all(calls);
    },
    () => null,
  );
  for (const c of calls) await assert.rejects(c, (e) => e instanceof ReadAbandonedError);
  assert.deepEqual(
    signals.map((s) => s.n),
    [2, 1, 1],
  );
  assert.ok(signals.slice(1).every((s) => s.signal.aborted));
});
