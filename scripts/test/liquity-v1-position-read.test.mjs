// A Liquity V1 position view reads /api/chain/liquity-v1/position once: callers asking while a read is in flight
// share it (lib/api/fetch-liquity-v1-position.ts), as the view's effect does when React mounts it twice. A read
// that has settled is not kept, so the next ask reads the head again. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { fetchLiquityV1Position } = await import("../../lib/api/fetch-liquity-v1-position.ts");

const WALLET = "0x017eff261795b59a61590d6a419ff13d466883aa";

/** A stubbed fetch that counts its calls and answers when `release` is called. */
function stubFetch() {
  const calls = [];
  let release = () => {};
  const gate = new Promise((r) => (release = r));
  const prev = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    await gate;
    return new Response(JSON.stringify({ wallet: WALLET, chainStale: false, price: 2500 }), { status: 200 });
  };
  return { calls, release, restore: () => (globalThis.fetch = prev) };
}

test("two asks for one wallet while the read is in flight make one request and get one answer", async () => {
  const s = stubFetch();
  try {
    // The view's effect, mounted, cleaned up and mounted again: two asks before the first answers.
    const first = fetchLiquityV1Position({ wallet: WALLET });
    const second = fetchLiquityV1Position({ wallet: WALLET });
    s.release();
    const [a, b] = await Promise.all([first, second]);
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0], `/api/chain/liquity-v1/position?wallet=${WALLET}`);
    assert.equal(a, b);
  } finally {
    s.restore();
  }
});

test("a settled read is not kept: the next ask reads again", async () => {
  const s = stubFetch();
  try {
    s.release();
    await fetchLiquityV1Position({ wallet: WALLET });
    await fetchLiquityV1Position({ wallet: WALLET });
    assert.equal(s.calls.length, 2);
  } finally {
    s.restore();
  }
});

test("a failed read is not kept either", async () => {
  const prev = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async () => {
    n++;
    return new Response("", { status: n === 1 ? 502 : 200, statusText: "Bad Gateway" });
  };
  try {
    await assert.rejects(fetchLiquityV1Position({ wallet: WALLET }), /502/);
    globalThis.fetch = async () => {
      n++;
      return new Response(JSON.stringify({ wallet: WALLET }), { status: 200 });
    };
    await fetchLiquityV1Position({ wallet: WALLET });
    assert.equal(n, 2);
  } finally {
    globalThis.fetch = prev;
  }
});
