// Base's Uniswap V4 reads (rails-ops ui-jobs 1011): the explorer's wallet read and the wallet page's
// Liquidity read of Base ask for V4 and are not cached, and an answer that left V4 unread
// (`v4Unread`, or no V4 checkpoint) is stated as unread. Ethereum's wallet read keeps its minute.
// fetch is stubbed; no request leaves the process. Modules import through `@/`, resolved as
// wallet-visit-fluid-lido.test.mjs does.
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

const { fetchUniswapPositions } = await import("../../lib/api/fetch-uniswap.ts");
const { readSource } = await import("../../lib/wallet/liquidity/read-liquidity.ts");
const { LIQUIDITY_SOURCE_TABLE } = await import("../../lib/wallet/liquidity/sources.ts");
const { v4NotRead } = await import("../../lib/uniswap/at-block-paths.ts");

const W = "0xC2aee730530AE26571d868743c4e1ad401F30f22";
const HEAD = { block: 68_300_000, time: 1_796_821_200 };
const CHECKPOINT = { block: 68_299_988, updatedAt: "2026-12-09T12:59:40Z", ageSeconds: 22 };

/** Stubs fetch with `body` for the call, returning each request's URL and init. */
async function withFetch(body, fn) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    return { result: await fn(), calls };
  } finally {
    globalThis.fetch = real;
  }
}

const answer = (extra) => ({ chainId: 8453, head: HEAD, positions: [], headRows: 25, truncated: false, ...extra });

test("the explorer's Base wallet read asks for V4 and is not cached", async () => {
  const { calls } = await withFetch(answer({ v4Unread: true }), () => fetchUniswapPositions(W, "uniswap", 8453));
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /chain=8453&owner=.*&versions=v3%2Cv4$/);
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.next, undefined);
});

test("Ethereum's wallet read is kept a minute and asks for nothing", async () => {
  const { calls } = await withFetch(answer({}), () => fetchUniswapPositions(W, "uniswap", 1));
  assert.equal(calls[0].url, `http://box.test/api/at-block/uniswap/positions?owner=${W.toLowerCase()}`);
  assert.equal(calls[0].init.cache, undefined);
  assert.deepEqual(calls[0].init.next, { revalidate: 60 });
});

// The raw table, so Base's read is tested while SHOWN_CHAINS (chains.ts) leaves Base out.
const base = LIQUIDITY_SOURCE_TABLE.find((s) => s.key === "uniswap:8453");
const eth = LIQUIDITY_SOURCE_TABLE.find((s) => s.key === "uniswap:1");
const hop = () => ({ deadline: Date.now() + 10_000 });

test("the Liquidity read of Base: a v4Unread answer is read no-store and stated unread", async () => {
  const { result, calls } = await withFetch(answer({ v4Unread: true }), () => readSource(base, W, hop()));
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /versions=v3%2Cv4/);
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.next, undefined);
  assert.equal(result.read.state, "ok");
  assert.equal(result.read.v4Unread, true);
});

test("the Liquidity read of Base: an answer with its V4 checkpoint is read", async () => {
  const { result } = await withFetch(answer({ checkpoint: CHECKPOINT }), () => readSource(base, W, hop()));
  assert.equal(result.read.v4Unread, undefined);
});

test("the Liquidity read of Base: an answer with neither checkpoint nor v4Unread is stated unread", async () => {
  const { result } = await withFetch(answer({}), () => readSource(base, W, hop()));
  assert.equal(result.read.v4Unread, true);
});

test("the Liquidity read of Ethereum is kept a minute and never unread", async () => {
  const { result, calls } = await withFetch(answer({ chainId: 1 }), () => readSource(eth, W, hop()));
  assert.deepEqual(calls[0].init.next, { revalidate: 60 });
  assert.equal(calls[0].init.cache, undefined);
  assert.equal(result.read.v4Unread, undefined);
});

test("v4NotRead: unread when asked and the answer says so or carries no V4 checkpoint", () => {
  assert.equal(v4NotRead(true, { v4Unread: true }), true);
  assert.equal(v4NotRead(true, {}), true);
  assert.equal(v4NotRead(true, { checkpoint: CHECKPOINT }), false);
  assert.equal(v4NotRead(false, {}), false);
  assert.equal(v4NotRead(false, { v4Unread: true }), false);
});
