// LlamaLend's market sweep and the listing's price budget (ui-jobs 1068):
// concurrent discoverLlamalendMarkets calls share one sweep and a failed one
// is retried (lib/sources/chain/llamalend-markets.ts), and
// buildLlamalendPositionRows returns its rows with null prices once the price
// resolution outlasts its deadline (lib/sources/api/llamalend-positions.ts).
// The modules import through `@/`, so this file resolves `@/` and
// extensionless paths as aave-v3-arbitrum-account-switches-proxy.test.mjs
// does, and stubs the head readers' client and the ERC-20 metadata read.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
const STUBS = {
  "lib/sources/api/head-reads-client.ts": "export const headReadsClient = () => globalThis.__llamaClient;",
  "lib/sources/chain/erc20-meta.ts":
    "export { scaleRaw } from " + JSON.stringify(ROOT + "lib/shared/scale-raw.ts") + ";" +
    "export async function resolveErc20Meta(tokens) { return new Map(tokens.map((t) => [t, { symbol: 'TKN', decimals: 18 }])); }" +
    "export function assertDecimalsRead() {}",
};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+(\\?.*)?$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    const rel = url.startsWith(ROOT) ? url.slice(ROOT.length) : "";
    if (STUBS[rel]) return { url: "stub:" + rel, shortCircuit: true };
    return next(url, ctx);
  }
  if (spec === "next/server") return next("next/server.js", ctx);
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.startsWith("stub:")) return { format: "module", shortCircuit: true, source: STUBS[url.slice(5)] };
  return next(url, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const CONTROLLER = "0x1111111111111111111111111111111111111111";
const AMM = "0x2222222222222222222222222222222222222222";
const COLLATERAL = "0x3333333333333333333333333333333333333333";
const CRVUSD = "0xf939e0a03fb07f59a73314e73794be0e57ac1b4e";
const WAD = BigInt(10) ** BigInt(18);
const ok = (result) => ({ status: "success", result });

/** A client that answers a one-market oneway roster, counting sweeps (the
 *  factory-count multicall opens each one). `gate` holds every read until it
 *  settles; `failSweeps` rejects that many sweeps first. */
function rosterClient({ gate = null, failSweeps = 0, price = BigInt(2) * WAD } = {}) {
  const c = { sweeps: 0, priceReads: 0 };
  const held = () => gate ?? Promise.resolve();
  c.getBlockNumber = async () => {
    await held();
    return BigInt(24_000_000);
  };
  c.multicall = async ({ contracts }) => {
    await held();
    const fn = contracts[0]?.functionName;
    if (fn === "market_count") {
      c.sweeps += 1;
      if (c.sweeps <= failSweeps) throw new Error("gateway 500");
      return [ok(BigInt(1)), ok(BigInt(0)), ok(BigInt(0))];
    }
    if (fn === "controllers") return [ok(CONTROLLER), ok(AMM), ok(CRVUSD), ok(COLLATERAL)];
    if (fn === "A") return [ok(BigInt(100))];
    if (fn === "price_oracle") {
      c.priceReads += 1;
      return [ok(price)];
    }
    throw new Error(`unexpected multicall ${fn}`);
  };
  return c;
}

let fresh = 0;
async function freshMarkets() {
  fresh += 1;
  return import(ROOT + `lib/sources/chain/llamalend-markets.ts?case=${fresh}`);
}

test("two concurrent discovery calls make one sweep and share its map", async () => {
  const { discoverLlamalendMarkets } = await freshMarkets();
  const client = rosterClient();
  globalThis.__llamaClient = client;
  const [a, b] = await Promise.all([discoverLlamalendMarkets(), discoverLlamalendMarkets()]);
  assert.equal(client.sweeps, 1);
  assert.equal(a, b);
  assert.equal(a.get(CONTROLLER)?.amm, AMM);
  // The TTL cache answers the next call without a sweep.
  await discoverLlamalendMarkets();
  assert.equal(client.sweeps, 1);
});

test("a failed sweep rejects every waiter and is not cached: the next call sweeps again", async () => {
  const { discoverLlamalendMarkets } = await freshMarkets();
  const client = rosterClient({ failSweeps: 1 });
  globalThis.__llamaClient = client;
  const a = discoverLlamalendMarkets();
  const b = discoverLlamalendMarkets();
  await assert.rejects(a, /gateway 500/);
  await assert.rejects(b, /gateway 500/);
  assert.equal(client.sweeps, 1);
  const map = await discoverLlamalendMarkets();
  assert.equal(client.sweeps, 2);
  assert.equal(map.size, 1);
});

/** One closed crvUSD-borrowed row, so the builder makes no overlay read. */
const ROW = {
  controller: CONTROLLER,
  user: "0x4444444444444444444444444444444444444444",
  market: {
    version: 1,
    factory: "oneway",
    factoryIndex: 0,
    amm: AMM,
    A: 100,
    collateral: { token: COLLATERAL, symbol: "TKN", decimals: 18 },
    borrowed: { token: CRVUSD, symbol: "crvUSD", decimals: 18 },
  },
  status: "closed",
  isOpen: false,
  everLiquidated: false,
  collateralRaw: WAD.toString(),
  borrowedRaw: null,
  debtRaw: "0",
  n1: null,
  n2: null,
  stateBlock: null,
  snapshotBlock: null,
  eventCount: 2,
  txCount: 2,
  liquidationCount: 0,
  selfLiquidationCount: 0,
  lastLiquidationAt: null,
  firstActivityAt: 1_700_000_000,
  lastActivityAt: 1_700_000_100,
  lastBlockNumber: 23_000_000,
  lastTxHash: null,
};

const { buildLlamalendPositionRows } = await import(ROOT + "lib/sources/api/llamalend-positions.ts");

test("prices that land inside the budget price the rows", async () => {
  const client = rosterClient();
  globalThis.__llamaClient = client;
  const [row] = await buildLlamalendPositionRows([ROW], undefined, 2_000);
  assert.equal(row.priceOracle, 2);
  assert.equal(row.collateralUsd, 2);
});

test("prices that outlast the budget stay null and the rows return near the deadline", async () => {
  let release;
  const gate = new Promise((_, reject) => (release = reject));
  gate.catch(() => {});
  const client = rosterClient({ gate });
  globalThis.__llamaClient = client;
  const quiet = console.error;
  console.error = () => {};
  try {
    const started = Date.now();
    const rows = await buildLlamalendPositionRows([ROW], undefined, 50);
    const took = Date.now() - started;
    assert.ok(took < 1_000, `returned after ${took} ms`);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].priceOracle, null);
    assert.equal(rows[0].priceBlock, null);
    assert.equal(rows[0].collateralUsd, null);
    assert.equal(rows[0].debtUsd, 0);
  } finally {
    release(new Error("released"));
    await new Promise((r) => setTimeout(r, 10));
    console.error = quiet;
  }
});
