// LlamaLend's market sweep, the timeline's roster and the listing's price
// budget (ui-jobs 1068): concurrent discoverLlamalendMarkets calls share one
// sweep and a failed one is retried (lib/sources/chain/llamalend-markets.ts),
// the timeline and the live position take identity from rails-server's roster
// and fall back to the sweep (lib/sources/api/llamalend-roster.ts), and
// buildLlamalendPositionRows prices its rows off the AMMs they name, with null
// prices once that outlasts its deadline (lib/sources/api/llamalend-positions.ts).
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
  "next/cache": "export const unstable_cache = (fn) => fn;",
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
  if (spec === "next/cache") return { url: "stub:next/cache", shortCircuit: true };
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
/** user_state for a closed user. */
const NO_LOAN = ok([BigInt(0), BigInt(0), BigInt(0), BigInt(4)]);
function rosterClient({ gate = null, failSweeps = 0, price = BigInt(2) * WAD, state = NO_LOAN } = {}) {
  const c = { sweeps: 0, priceReads: 0, pricedAmms: [], positionAmms: [] };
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
      c.pricedAmms.push(...contracts.map((x) => x.address));
      return contracts.map(() => ok(price));
    }
    // The live position: a user with no loan, unless told otherwise.
    if (fn === "user_state") {
      c.positionAmms.push(contracts[1].address);
      return contracts.map((x) => (x.functionName === "user_state" ? state : { status: "failure" }));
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

// ── The timeline's identity from rails-server's roster ────────────────────────

const MINT = "0x100daa78fc509db39ef7d04de0c1abd299f4c6ce";
const LEND_WETH = "0xa5d9137d2a1ee912469d911a8e74b6c77503bac8";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const WSTETH = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
const HOP = { baseUrl: "https://box.example", headers: { "x-reader": "test" } };
const ROSTER = {
  markets: [
    {
      controller: MINT,
      version: 1,
      factory: "crvusd",
      factoryIndex: 1,
      amm: "0x37417b2238aa52d0dd2d6252d989e728e8f706e4",
      vault: null,
      A: "100",
      collateral: { token: WSTETH, symbol: "wstETH", decimals: 18 },
      borrowed: { token: CRVUSD, symbol: "crvUSD", decimals: 18 },
    },
    {
      controller: LEND_WETH,
      version: 1,
      factory: "oneway",
      factoryIndex: 5,
      amm: "0x08ba6d7c10d1a7850ae938543bfbea7c0240f9cf",
      vault: null,
      A: "70",
      collateral: { token: CRVUSD, symbol: "crvUSD", decimals: 18 },
      borrowed: { token: WETH, symbol: "WETH", decimals: 18 },
    },
  ],
};

/** Stubs fetch with `answer` for the roster URL, recording what was asked. */
function stubRosterFetch(answer) {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), headers: init?.headers });
    return answer();
  };
  return { asked, restore: () => (globalThis.fetch = real) };
}

async function freshRoster() {
  fresh += 1;
  return import(ROOT + `lib/sources/api/llamalend-roster.ts?case=${fresh}`);
}

test("the timeline reads identity from the roster and makes no sweep", async () => {
  const { llamalendTimelineMarkets } = await freshRoster();
  const client = rosterClient();
  globalThis.__llamaClient = client;
  const f = stubRosterFetch(() => Response.json(ROSTER));
  try {
    const markets = await llamalendTimelineMarkets(MINT, HOP);
    assert.equal(client.sweeps, 0);
    assert.equal(f.asked.length, 1);
    assert.equal(f.asked[0].url, "https://box.example/api/llamalend/markets");
    assert.deepEqual(f.asked[0].headers, HOP.headers);
    const mint = markets.get(MINT);
    assert.equal(mint.factory, "crvusd");
    assert.equal(mint.collateralSymbol, "wstETH");
    assert.equal(mint.borrowedDecimals, 18);
    assert.equal(mint.borrowedIsCrvusd, true);
    const lend = markets.get(LEND_WETH);
    assert.equal(lend.factory, "oneway");
    assert.equal(lend.borrowedSymbol, "WETH");
    assert.equal(lend.borrowedIsCrvusd, false);
    assert.equal(lend.A, 70);
    // The cached roster answers the next timeline without a request.
    await llamalendTimelineMarkets(LEND_WETH, HOP);
    assert.equal(f.asked.length, 1);
  } finally {
    f.restore();
  }
});

test("a controller missing from the roster falls back to the sweep", async () => {
  const { llamalendTimelineMarkets } = await freshRoster();
  globalThis.__llamaClient = rosterClient();
  const f = stubRosterFetch(() => Response.json(ROSTER));
  try {
    const markets = await llamalendTimelineMarkets(CONTROLLER, HOP);
    assert.equal(f.asked.length, 1);
    assert.equal(markets.get(CONTROLLER)?.amm, AMM);
    assert.equal(markets.has(MINT), false);
  } finally {
    f.restore();
  }
});

test("a failed roster read falls back to the sweep", async () => {
  const { llamalendTimelineMarkets } = await freshRoster();
  globalThis.__llamaClient = rosterClient();
  const f = stubRosterFetch(() => new Response("down", { status: 502, statusText: "Bad Gateway" }));
  const quiet = console.error;
  console.error = () => {};
  try {
    const markets = await llamalendTimelineMarkets(MINT, HOP);
    assert.equal(f.asked.length, 1);
    assert.equal(markets.get(CONTROLLER)?.amm, AMM);
    assert.equal(markets.has(MINT), false);
  } finally {
    f.restore();
    console.error = quiet;
  }
});

// ── The live position's market ────────────────────────────────────────────────

const USER = "0x4444444444444444444444444444444444444444";
process.env.RAILS_API_URL = "https://box.example";
process.env.API_BEARER_TOKEN = "test";
const { loadLlamalendPositionFromChain, UnknownLlamalendMarketError } = await import(
  ROOT + "lib/sources/chain/llamalend-position.ts"
);

// The roster keeps its answer for the process, so the failing read comes first.
// Only the factories list CONTROLLER, so its market is the sweep's.
test("a live position whose roster read fails takes its market from the sweep", async () => {
  globalThis.__llamaClient = rosterClient();
  const f = stubRosterFetch(() => new Response("down", { status: 502, statusText: "Bad Gateway" }));
  const quiet = console.error;
  console.error = () => {};
  try {
    const p = await loadLlamalendPositionFromChain(CONTROLLER, USER);
    assert.equal(f.asked.length, 1);
    assert.equal(p.amm, AMM);
    assert.equal(p.chainStale, false);
  } finally {
    f.restore();
    console.error = quiet;
  }
});

test("a live position takes its market from the roster, as its reader, and makes no sweep", async () => {
  const client = rosterClient();
  globalThis.__llamaClient = client;
  const f = stubRosterFetch(() => Response.json(ROSTER));
  try {
    const p = await loadLlamalendPositionFromChain(LEND_WETH, USER, "203.0.113.9");
    assert.equal(client.sweeps, 0);
    assert.equal(f.asked.length, 1);
    assert.equal(f.asked[0].headers["X-Rails-Reader-IP"], "203.0.113.9");
    assert.deepEqual(client.positionAmms, ["0x08ba6d7c10d1a7850ae938543bfbea7c0240f9cf"]);
    assert.equal(p.A, 70);
    assert.equal(p.borrowedSymbol, "WETH");
    assert.equal(p.borrowedIsCrvusd, false);
    assert.equal(p.hasLoan, false);
    assert.equal(p.chainStale, false);
  } finally {
    f.restore();
  }
});

test("a loan's state that did not answer is a failed read, not a loan with no debt", async () => {
  globalThis.__llamaClient = rosterClient({ state: { status: "failure" } });
  const f = stubRosterFetch(() => Response.json(ROSTER));
  const quiet = console.error;
  console.error = () => {};
  try {
    const p = await loadLlamalendPositionFromChain(LEND_WETH, USER);
    assert.equal(p.chainStale, true);
    assert.deepEqual([p.hasLoan, p.debt, p.collateral, p.healthFull], [false, null, null, null]);
  } finally {
    f.restore();
    console.error = quiet;
  }
});

test("a controller neither the roster nor the factories list is unknown", async () => {
  globalThis.__llamaClient = rosterClient();
  const f = stubRosterFetch(() => Response.json(ROSTER));
  try {
    await assert.rejects(loadLlamalendPositionFromChain(COLLATERAL, USER), UnknownLlamalendMarketError);
  } finally {
    f.restore();
  }
});

// ── The listing's price budget ────────────────────────────────────────────────

const { buildLlamalendPositionRows } = await import(ROOT + "lib/sources/api/llamalend-positions.ts");

test("prices that land inside the budget price the rows", async () => {
  const client = rosterClient();
  globalThis.__llamaClient = client;
  const [row] = await buildLlamalendPositionRows([ROW], undefined, 2_000);
  assert.equal(row.priceOracle, 2);
  assert.equal(row.collateralUsd, 2);
});

test("a stored row carries what its last event says the AMM had converted", async () => {
  const at = async (borrowedRaw, stateMap = "stored") =>
    (await buildLlamalendPositionRows([{ ...ROW, borrowedRaw }], stateMap))[0].convertedAtEvent;
  assert.equal(await at((WAD * 3n).toString()), 3);
  assert.equal(await at("0"), undefined);
  assert.equal(await at("1"), undefined, "a dust balance is nothing converted");
  assert.equal(await at(null), undefined, "a V1 market's events state none");
  assert.equal(await at(WAD.toString(), new Map()), undefined, "a live row reads it at the head");
});

test("a stored row says whether its dollars count the converted part, by the key", async () => {
  const of = async (more) => (await buildLlamalendPositionRows([{ ...ROW, ...more }], "stored"))[0];
  assert.equal((await of({})).storedCountsConverted, undefined);
  assert.equal((await of({ convertedUsd: null })).storedCountsConverted, true);
  assert.equal((await of({ convertedUsd: 12 })).storedCountsConverted, true);
});

test("rows are priced off the AMMs they name, each once, with no sweep", async () => {
  const client = rosterClient();
  globalThis.__llamaClient = client;
  const other = { ...ROW, controller: MINT, market: { ...ROW.market, amm: WETH } };
  const rows = await buildLlamalendPositionRows([ROW, other, { ...ROW, user: COLLATERAL }], undefined, 2_000);
  assert.equal(client.sweeps, 0);
  assert.equal(client.priceReads, 1);
  assert.deepEqual(client.pricedAmms, [AMM, WETH]);
  assert.deepEqual(
    rows.map((r) => [r.priceOracle, r.priceBlock]),
    [
      [2, 24_000_000],
      [2, 24_000_000],
      [2, 24_000_000],
    ],
  );
});

test("a row naming no AMM is priced through the factories' map", async () => {
  const client = rosterClient();
  globalThis.__llamaClient = client;
  const [row] = await buildLlamalendPositionRows([{ ...ROW, market: { ...ROW.market, amm: null } }], undefined, 2_000);
  assert.equal(row.amm, AMM);
  assert.equal(row.priceOracle, 2);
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
