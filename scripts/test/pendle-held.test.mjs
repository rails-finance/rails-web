// The wallet view's Pendle read (lib/sources/api/pendle.ts, `readPendleHeld`;
// ui-jobs 1342) and the panel's route over it: the open positions counted as the
// wallet's Pendle page draws them, and a read that failed never read as none.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.startsWith("file:")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = new URL(specifier + ext, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(specifier)) return next(specifier + ".js", context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

process.env.RAILS_API_URL = "http://box.test";
const { readPendleHeld } = await import("../../lib/sources/api/pendle.ts");
const { GET } = await import("../../app/api/chain/wallet/[address]/pendle/route.ts");

const W = "0xC2aee730530AE26571d868743c4e1ad401F30f22";
const position = (o = {}) => ({
  balances: { pt: "0", yt: "0", lp: "0" },
  ytInterest: { sy: "0" },
  rewards: { yt: [], lp: [] },
  ...o,
});
const HOLDS = position({ balances: { pt: "5", yt: "0", lp: "0" } });
const UNCLAIMED = position({ ytInterest: { sy: "3" } });
const CLOSED = position();

const live = globalThis.fetch;
test.after(() => (globalThis.fetch = live));
const asked = [];
/** The backend's one answer. */
function backend(answer) {
  asked.length = 0;
  globalThis.fetch = async (url, init) => {
    asked.push([String(url), init.signal instanceof AbortSignal]);
    if (answer instanceof Error) throw answer;
    return answer;
  };
}
const ok = (positions, o = {}) => Response.json({ positions, truncated: false, ...o });

test("it counts what the wallet's Pendle page draws as open, from one read", async () => {
  backend(ok([HOLDS, UNCLAIMED, CLOSED]));
  assert.deepEqual(await readPendleHeld(W), { open: 2, failed: false });
  assert.deepEqual(asked, [[`http://box.test/api/pendle/wallet/${W.toLowerCase()}/positions`, true]]);
  backend(ok([CLOSED]));
  assert.deepEqual(await readPendleHeld(W), { open: 0, failed: false }, "closed alone");
  backend(ok([]));
  assert.deepEqual(await readPendleHeld(W), { open: 0, failed: false }, "no history");
});

test("an answer cut short states no total, and never says the wallet holds none", async () => {
  backend(ok([HOLDS], { truncated: true }));
  assert.deepEqual(await readPendleHeld(W), { open: 1, more: true, failed: false });
  backend(ok([CLOSED], { truncated: true }));
  assert.deepEqual(await readPendleHeld(W), { open: 0, failed: true });
});

test("a refusal, a read past its limit and an answer of another shape have failed", async () => {
  for (const answer of [
    Response.json({ code: "router_events_unavailable" }, { status: 503 }),
    new DOMException("late", "TimeoutError"),
    Response.json({}),
  ]) {
    backend(answer);
    assert.deepEqual(await readPendleHeld(W), { open: 0, failed: true });
  }
});

test("the route keeps an answer a minute, and a failure not at all", async () => {
  const get = (address) => GET(new Request("http://site.test/"), { params: Promise.resolve({ address }) });
  backend(ok([HOLDS]));
  const good = await get(W);
  assert.deepEqual(await good.json(), { open: 1, failed: false });
  assert.match(good.headers.get("cache-control"), /s-maxage=60/);
  backend(new DOMException("late", "TimeoutError"));
  const bad = await get(W);
  assert.equal(bad.status, 200);
  assert.deepEqual(await bad.json(), { open: 0, failed: true });
  assert.equal(bad.headers.get("cache-control"), "no-store");
  backend(ok([]));
  assert.equal((await get("0x12")).status, 400);
  assert.deepEqual(asked, []);
});
