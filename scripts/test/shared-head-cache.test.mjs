// The Cache-Control of the reads every reader shares: an answer is kept at the
// edge, and a failed read is not, whether the route answers it 200 or 502.
// The loaders are stubs that answer `globalThis.__read`.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const ROOT = new URL("../../", import.meta.url).href;
const STUBS = {
  "@/lib/sources/chain/aave-market-overview": ["loadAaveMarketOverview"],
  "@/lib/sources/chain/polaris-position": ["loadPolarisMarketsFromChain"],
  "@/lib/sources/chain/aave-v4-position": ["loadAaveV4SpokePositionFromChain"],
  "@/lib/sources/chain/liquity-v2-branch-ccr": ["loadLiquityV2BranchCcr"],
  "@/lib/sources/chain/liquity-fork-shutdown": ["readForkShutdown"],
  "@/lib/sources/chain/pwn-bundle": ["loadPwnBundleContents"],
};
register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync } from "node:fs";
const ROOT = ${JSON.stringify(ROOT)}, STUBS = ${JSON.stringify(STUBS)};
export async function resolve(spec, ctx, next) {
  if (spec === "next/server") return next("next/server.js", ctx);
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (STUBS[spec]) {
    const src = STUBS[spec].map((n) => "export const " + n + " = async () => globalThis.__read;").join("");
    return { url: "data:text/javascript," + encodeURIComponent(src), shortCircuit: true };
  }
  let url = spec.startsWith("@/") ? ROOT + spec.slice(2) : spec.startsWith(".") ? new URL(spec, ctx.parentURL).href : null;
  if (!url) return next(spec, ctx);
  if (!/\\.[a-z]+$/.test(url)) for (const e of [".ts", "/index.ts"]) if (existsSync(new URL(url + e))) { url += e; break; }
  return next(url, ctx);
}`),
);
const { NextRequest } = await import("next/server.js");
const cacheOf = async (route, read, query = "", status = 200) => {
  globalThis.__read = read;
  const { GET } = await import(`${ROOT}app/api/${route}/route.ts`);
  const res = await GET(new NextRequest(`https://rails.example/api/${route}${query}`));
  assert.equal(res.status, status);
  return res.headers.get("cache-control");
};

test("a market overview is kept ten minutes, its chainStale stub not at all", async () => {
  for (const [route, query, failed] of [
    ["chain/aave-v3/market", "", 200],
    ["chain/spark/market", "", 200],
    ["chain/polaris/markets", "?deployment=sepolia-2026-08", 502],
  ]) {
    assert.match(await cacheOf(route, { chainStale: false }, query), /s-maxage=600/, route);
    assert.equal(await cacheOf(route, { chainStale: true }, query, failed), "no-store", route);
  }
});

test("an Aave V4 position at a block is kept, its stub and a head read are not", async () => {
  const at = "?wallet=0x1&spoke=main&block=5";
  assert.match(await cacheOf("chain/aave-v4/spoke-position", { chainStale: false }, at), /s-maxage=31536000/);
  assert.equal(await cacheOf("chain/aave-v4/spoke-position", { chainStale: true }, at), null);
  assert.equal(await cacheOf("chain/aave-v4/spoke-position", { chainStale: false }, "?wallet=0x1&spoke=main"), null);
});

test("a PWN bundle is kept a day where every asset's name was read", async () => {
  const at = "?id=58&block=22000000&address=0x19e3293196aee99bb3080f28b9d3b4ea7f232b8d";
  const bundle = (...named) => ({ assets: named.map((n) => ({ named: n })) });
  assert.equal(await cacheOf("chain/pwn/bundle", bundle(true, true), at), "public, s-maxage=86400");
  assert.equal(await cacheOf("chain/pwn/bundle", bundle(true, false), at), "no-store");
});

test("Liquity V2's branches are kept 30 s where every branch was read", async () => {
  const route = "chain/liquity-v2/branch-ccr";
  assert.equal(await cacheOf(route, { blockNumber: 9, branches: { a: {}, b: {} } }), "public, s-maxage=30");
  assert.equal(await cacheOf(route, { blockNumber: 9, branches: { a: {}, b: null } }), "no-store");
  assert.equal(await cacheOf(route, { blockNumber: 0, branches: { a: null } }), "no-store");
});

test("a branch's shutdown is kept 30 s where it was read, shut down or not", async () => {
  const route = "chain/liquity-family/shutdown";
  const q = "?protocol=liquity-v2&branch=weth";
  const key = "weth";
  assert.equal(await cacheOf(route, { [key]: { shutDown: false } }, q), "public, s-maxage=30");
  assert.equal(await cacheOf(route, { [key]: { shutDown: true } }, q), "public, s-maxage=30");
  assert.equal(await cacheOf(route, { [key]: { shutDown: null } }, q), "no-store");
  assert.equal(await cacheOf(route, {}, q), "no-store");
});
