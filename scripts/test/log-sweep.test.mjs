import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderRefused, rangeRefusal, SweepTooLong, sweepLogs } from "../verify/lib/log-sweep.mjs";

const A = "0xabc0000000000000000000000000000000000001";
const T = "0x01";

/** A provider that takes `max` blocks a request, with a log every 700 blocks. */
const provider = (max, error) => {
  const asked = [];
  const fetcher = async (_url, init) => {
    const [{ fromBlock, toBlock }] = JSON.parse(init.body).params;
    const [lo, hi] = [parseInt(fromBlock, 16), parseInt(toBlock, 16)];
    asked.push(hi - lo + 1);
    if (hi - lo + 1 > max) return { status: 200, json: async () => ({ error }) };
    const result = [];
    for (let b = Math.ceil(lo / 700) * 700; b <= hi; b += 700)
      result.push({ address: A, topics: [T], blockNumber: `0x${b.toString(16)}` });
    return { status: 200, json: async () => ({ result }) };
  };
  return { asked, fetcher };
};
const blocks = (logs) => logs.map((l) => parseInt(l.blockNumber, 16));
const every700 = (from, to) => {
  const out = [];
  for (let b = Math.ceil(from / 700) * 700; b <= to; b += 700) out.push(b);
  return out;
};
const TOO_LARGE = {
  code: -32602,
  message: "invalid params",
  data: "Block range too large: maximum 1500 blocks without an access key.",
};

test("a stated maximum is used for the rest of the sweep, and no log is lost", async () => {
  const p = provider(1500, TOO_LARGE);
  const got = await sweepLogs(p.fetcher, "u", { address: A, topic0: T, from: 1000, to: 11_000, chunk: 2_000_000 });
  assert.deepEqual(blocks(got), every700(1000, 11_000));
  assert.equal(p.asked.filter((n) => n > 1500).length, 1);
});

test("a refusal that states no maximum halves the range", async () => {
  const p = provider(900, { code: -32005, message: "query returned more than 10000 results" });
  const got = await sweepLogs(p.fetcher, "u", { address: A, topic0: T, from: 1, to: 7000, chunk: 7000 });
  assert.deepEqual(blocks(got), every700(1, 7000));
});

test("a sweep over its limit stops before the rest is sent", async () => {
  const p = provider(1500, TOO_LARGE);
  await assert.rejects(
    sweepLogs(p.fetcher, "u", { address: A, topic0: T, from: 18_000_000, to: 26_000_000, chunk: 2_000_000 }),
    SweepTooLong,
  );
  assert.equal(p.asked.length, 1);
});

test("another refusal under the same codes throws, and so does any other error", async () => {
  assert.equal(rangeRefusal({ code: -32005, message: "daily request count exceeded, request rate limited" }), null);
  assert.ok(rangeRefusal({ code: -32005, message: "request violated the log range policy" }));
  assert.equal(rangeRefusal({ code: -32602, message: "invalid address" }), null);
  for (const code of [-32602, -32005, -32000]) {
    const p = provider(0, { code, message: "invalid address" });
    await assert.rejects(
      sweepLogs(p.fetcher, "u", { address: A, topic0: T, from: 1, to: 10, chunk: 10 }),
      new RegExp(String(code)),
    );
    assert.equal(p.asked.length, 1);
  }
});

test("a rate limit throws ProviderRefused, a bad request a plain Error", async () => {
  const sweep = (fetcher) => sweepLogs(fetcher, "u", { address: A, topic0: T, from: 1, to: 10, chunk: 10 });
  const limited = provider(0, { code: -32005, message: "daily request count exceeded, request rate limited" });
  await assert.rejects(sweep(limited.fetcher), ProviderRefused);
  assert.equal(limited.asked.length, 1);
  const html = async () => ({ status: 429, json: () => Promise.reject(new SyntaxError("not JSON")) });
  await assert.rejects(sweep(html), ProviderRefused);
  const bad = provider(0, { code: -32602, message: "invalid address" });
  await assert.rejects(sweep(bad.fetcher), (e) => !(e instanceof ProviderRefused));
});
