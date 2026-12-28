// The Pendle roster's read (lib/sources/api/pendle.ts `readPendleRoster`): one
// answer for every reader (lib/api/shared-read.ts), and a failure answered with
// the backend's status and code and not kept, by the PT markets route
// (app/api/pendle/pt-markets) included. A stubbed global fetch.
// Run: npm test
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const moduleOf = (src) => "data:text/javascript," + encodeURIComponent(src);
// A stand-in for Next's cache: an answer kept by its key parts, a rejection not kept.
const CACHE = moduleOf(`export const unstable_cache = (fn, key, opts) => async () => {
  const kept = globalThis.__kept;
  const k = JSON.stringify(key);
  if (!kept.has(k)) kept.set(k, { value: JSON.stringify(await fn()), revalidate: opts.revalidate });
  return JSON.parse(kept.get(k).value);
};`);
const META = moduleOf("export const resolveErc20Meta = async () => new Map();");
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  if (spec === "next/cache") return { url: ${JSON.stringify(CACHE)}, shortCircuit: true };
  if (spec === "@/lib/sources/chain/erc20-meta") return { url: ${JSON.stringify(META)}, shortCircuit: true };
  if (spec === "next/server") return next("next/server.js", ctx);
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (!url) return next(spec, ctx);
  if (!/\\.[a-z]+$/.test(url))
    for (const ext of [".ts", ".tsx", "/index.ts"])
      if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
  return next(url, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

process.env.API_BEARER_TOKEN = "test-token";
process.env.RAILS_API_URL = "https://api.example";
const { readPendleRoster, readPendleMarket } = await import(ROOT + "lib/sources/api/pendle.ts");
const { GET: ptMarkets } = await import(ROOT + "app/api/pendle/pt-markets/route.ts");
const { pendleNotIndexed } = await import(ROOT + "lib/pendle/read-state.ts");

let sent = [];
const answer = (respond) => {
  globalThis.fetch = async (input, init) => {
    sent.push([new URL(String(input)).pathname, init.headers["X-Rails-Reader-IP"], init.cache]);
    return respond();
  };
};
beforeEach(() => {
  globalThis.__kept = new Map();
  sent = [];
});

test("two readers share one roster read, kept ten minutes under a key that names neither", async () => {
  answer(() => new Response(JSON.stringify({ markets: [] })));
  assert.deepEqual(await readPendleRoster("203.0.113.7"), { ok: true, data: { markets: [] } });
  assert.deepEqual(await readPendleRoster("198.51.100.9"), { ok: true, data: { markets: [] } });
  assert.deepEqual(await readPendleRoster(), { ok: true, data: { markets: [] } });
  assert.deepEqual(sent, [["/api/pendle/markets", "203.0.113.7", "no-store"]]);
  const [[key, kept]] = [...globalThis.__kept];
  assert.equal(kept.revalidate, 600);
  assert.ok(!key.includes("203.0.113.7"), key);
});

test("the roster is read again in the next hour, inside its ten minutes or not", async (t) => {
  answer(() => new Response(JSON.stringify({ markets: [] })));
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  await readPendleRoster();
  Date.now.mock.mockImplementation(() => now + 3_600_000);
  await readPendleRoster();
  assert.equal(sent.length, 2);
});

test("a failure gives the backend's status and code, or unreachable, and the next read asks again", async () => {
  answer(() => new Response(JSON.stringify({ code: "read_ceiling" }), { status: 503 }));
  assert.deepEqual(await readPendleRoster("203.0.113.7"), { ok: false, status: 503, code: "read_ceiling" });
  answer(() => new Response("<html>", { status: 502 }));
  assert.deepEqual(await readPendleRoster("203.0.113.7"), { ok: false, status: 502, code: null });
  answer(() => Promise.reject(new TypeError("fetch failed")));
  assert.deepEqual(await readPendleRoster("203.0.113.7"), { ok: false, status: 502, code: "unreachable" });
  assert.equal(globalThis.__kept.size, 0);
  answer(() => new Response(JSON.stringify({ markets: [] })));
  assert.equal((await readPendleRoster("203.0.113.7")).ok, true);
  assert.equal(sent.length, 4);
});

test("a read past 30 seconds is unreachable, whether the answer or its body is late, and the next read asks again", async (t) => {
  const deadlines = [];
  t.mock.method(AbortSignal, "timeout", (ms) => {
    const c = new AbortController();
    deadlines.push(ms);
    setTimeout(() => c.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")), 5);
    return c.signal;
  });
  const late = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  const ask = [
    (init) => late(init.signal),
    (init) => ({ ok: true, json: () => late(init.signal) }),
    () => new Response(JSON.stringify({ markets: [] })),
  ];
  let asked = 0;
  globalThis.fetch = async (_input, init) => ask[asked++](init);
  const failed = { ok: false, status: 502, code: "unreachable" };
  assert.deepEqual(await readPendleRoster("203.0.113.7"), failed);
  assert.deepEqual(await readPendleRoster("203.0.113.7"), failed);
  assert.equal(globalThis.__kept.size, 0);
  assert.equal(pendleNotIndexed(failed), false, "the page says the read failed, not that Pendle is not indexed");
  assert.deepEqual(await readPendleRoster("198.51.100.9"), { ok: true, data: { markets: [] } });
  assert.deepEqual(deadlines, [30_000, 30_000, 30_000]);
});

test("the PT markets route: a failed read is no-store, a roster and a Pendle not indexed yet keep their times", async () => {
  const get = async () => {
    const res = await ptMarkets(new Request("https://rails.example/api/pendle/pt-markets"));
    return [res.status, res.headers.get("cache-control"), (await res.json()).markets];
  };
  answer(() => new Response("<html>", { status: 504 }));
  assert.deepEqual(await get(), [502, "no-store", {}]);
  answer(() => Promise.reject(new DOMException("late", "TimeoutError")));
  assert.deepEqual(await get(), [502, "no-store", {}]);
  answer(() => new Response(JSON.stringify({ code: "no_sieve" }), { status: 503 }));
  assert.deepEqual(await get(), [200, "public, max-age=300, s-maxage=300", {}]);
  const tokens = { pt: { address: "0xpt", symbol: "PT-A" }, market: { address: "0xm" } };
  answer(() => new Response(JSON.stringify({ markets: [{ tokens }] })));
  assert.deepEqual(await get(), [
    200,
    "public, max-age=600, s-maxage=600",
    { "0xpt": { market: "0xm", name: "PT-A" } },
  ]);
});

test("a market's page is read for each reader and not kept", async () => {
  answer(() => new Response("{}"));
  await readPendleMarket("0xAB", "203.0.113.7");
  await readPendleMarket("0xAB", "198.51.100.9");
  assert.deepEqual(
    sent.map((s) => s[1]),
    ["203.0.113.7", "198.51.100.9"],
  );
  assert.equal(globalThis.__kept.size, 0);
});
