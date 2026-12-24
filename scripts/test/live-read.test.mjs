// A page's live read ends its wait whatever comes back (lib/shared/live-read.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { startLiveRead } from "../../lib/shared/live-read.ts";

async function run(read, cancel = false) {
  const got = [];
  const stop = startLiveRead(read, { answer: (d) => got.push(d.n), settled: () => got.push("settled") });
  if (cancel) stop();
  await new Promise((r) => setTimeout(r, 5));
  return got;
}

test("a fresh answer is taken, then the wait ends", async () => {
  assert.deepEqual(await run(async () => ({ n: 1, chainStale: false })), [1, "settled"]);
});

test("a stale answer is dropped, and the wait ends", async () => {
  assert.deepEqual(await run(async () => ({ n: 1, chainStale: true })), ["settled"]);
});

test("a read that throws ends the wait", async () => {
  assert.deepEqual(await run(() => Promise.reject(new Error("fetch failed"))), ["settled"]);
});

test("nothing is said after a cancel", async () => {
  assert.deepEqual(await run(async () => ({ n: 1 }), true), []);
});

test("a read that is slow ends the wait at its limit, once, and its answer is still taken", async () => {
  const got = [];
  const read = () => new Promise((r) => setTimeout(() => r({ n: 1 }), 30));
  startLiveRead(read, { answer: (d) => got.push(d.n), settled: () => got.push("settled") }, 5);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(got, ["settled", 1]);
});

// The position pages' effect (Compound V3 and V2, Moonwell): on a new wallet
// the read and its end are reset, and `live` is the answer, "failed" once
// the wait ended without one, null while it is out.
function page() {
  const s = { chain: null, settled: false };
  const live = () => s.chain ?? (s.settled ? "failed" : null);
  const effect = (read) => {
    s.chain = null;
    s.settled = false;
    return startLiveRead(read, { answer: (d) => (s.chain = d), settled: () => (s.settled = true) });
  };
  return { live, effect };
}
const later = (v, ms = 2) => new Promise((r) => setTimeout(() => r(v), ms));

test("a page's live read: out, then the answer; a throw, then failed; a new wallet starts over", async () => {
  const p = page();
  const stopA = p.effect(() => later({ n: "a", chainStale: false }, 10));
  assert.equal(p.live(), null);
  // The wallet changes before A answers: A's answer never lands.
  stopA();
  p.effect(() => later(null).then(() => Promise.reject(new Error("fetch failed"))));
  assert.equal(p.live(), null);
  await later(null, 20);
  assert.equal(p.live(), "failed");
  // A stale answer is a failure too.
  p.effect(() => later({ n: "c", chainStale: true }));
  assert.equal(p.live(), null);
  await later(null, 10);
  assert.equal(p.live(), "failed");
  p.effect(() => later({ n: "d", chainStale: false }));
  await later(null, 10);
  assert.equal(p.live().n, "d");
});
