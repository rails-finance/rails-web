// The wallet page's Liquidity section (W9): its owner routes
// (lib/wallet/liquidity/sources.ts). The cap its requests share is the wallet page's
// (wallet-api-cap.test.mjs). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The modules import `@/` and sibling modules extensionless: resolve them to their .ts files.
const ROOT = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..") + "/").href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(specifier, context, next) {
  const rel = specifier.startsWith("@/") ? ROOT + specifier.slice(2) : specifier.startsWith(".") && context.parentURL ? new URL(specifier, context.parentURL).href : null;
  if (rel && !/\\.[cm]?[jt]sx?$/.test(rel)) {
    const url = rel + ".ts";
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  if (rel && specifier.startsWith("@/")) return next(rel, context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);
const { LIQUIDITY_SOURCES, ownerPath, walletLiquidityLine } = await import("../../lib/wallet/liquidity/sources.ts");
const { CHAINS_OFF_SITE } = await import("../../lib/shared/chains.ts");
const { uniCardRead, slipstreamCardRead, balancerCardRead } = await import("../../lib/wallet/liquidity/cards.ts");
const { isFullRange } = await import("../../lib/uniswap/position.ts");

const W = "0xAbC0000000000000000000000000000000000001";
const src = (key) => LIQUIDITY_SOURCES.find((s) => s.key === key);

test("nine owner routes, one per explorer and chain, none on a chain off the site", () => {
  assert.equal(LIQUIDITY_SOURCES.length, 9);
  assert.equal(new Set(LIQUIDITY_SOURCES.map((s) => s.key)).size, 9);
  for (const s of LIQUIDITY_SOURCES) assert.ok(!CHAINS_OFF_SITE.has(s.chainId), `${s.key} is on a chain off the site`);
  assert.equal(src("uniswap:10"), undefined);
  assert.equal(src("velodrome:10"), undefined);
});

test("Ethereum's Uniswap and Base's Aerodrome take no chain; the rest name theirs", () => {
  assert.equal(ownerPath(src("uniswap:1"), W), `/api/at-block/uniswap/positions?owner=${W.toLowerCase()}`);
  assert.equal(ownerPath(src("aerodrome:8453"), W), `/api/at-block/aerodrome/positions?owner=${W.toLowerCase()}`);
  assert.equal(
    ownerPath(src("pancakeswap:42161"), W),
    `/api/at-block/pancakeswap/positions?chain=42161&owner=${W.toLowerCase()}`,
  );
  assert.equal(
    ownerPath(src("uniswap:5042"), W),
    `/api/at-block/uniswap/positions?chain=5042&owner=${W.toLowerCase()}`,
  );
  assert.equal(
    ownerPath(src("balancer:42161"), W),
    `/api/at-block/balancer/positions?chainId=42161&owner=${W.toLowerCase()}`,
  );
});

test("Base's Uniswap asks for V4 (ui-jobs 1011); no other source does", () => {
  assert.equal(
    ownerPath(src("uniswap:8453"), W),
    `/api/at-block/uniswap/positions?chain=8453&owner=${W.toLowerCase()}&versions=v3%2Cv4`,
  );
  for (const s of LIQUIDITY_SOURCES.filter((x) => x.key !== "uniswap:8453"))
    assert.ok(!ownerPath(s, W).includes("versions"), s.key);
});

test("the empty state names each explorer once with its chains", () => {
  assert.equal(
    walletLiquidityLine(),
    "Uniswap V3 and V4 on Ethereum, Base, Arbitrum and Arc; PancakeSwap V3 on Base and Arbitrum; Aerodrome on Base; Balancer V3 on Ethereum and Arbitrum",
  );
});

const HEAD = { block: 100, time: 1_794_000_000 };
const T0 = { address: "0x0000000000000000000000000000000000000001", symbol: "A", decimals: 18 };
const T1 = { address: "0x0000000000000000000000000000000000000002", symbol: "B", decimals: 6 };
const POOL = { sqrtPriceX96: "79228162514264337593543950336", tick: 0 };

test("a Uniswap row with its head fields is the card's read at the head, with no history", () => {
  const row = {
    version: "v3",
    id: "9",
    token0: T0,
    token1: T1,
    fee: 500,
    liquidity: "1",
    pool: "0xp",
    owner: "0xo",
    tickLower: -10,
    tickUpper: 10,
    tickSpacing: null,
    hooks: null,
    hasSubscriber: false,
    now: POOL,
    stake: null,
  };
  const r = uniCardRead({ chainId: 42161, head: HEAD, positions: [row], truncated: false }, row);
  assert.equal(r.chainId, 42161);
  assert.deepEqual(r.then, HEAD);
  assert.equal(r.staked, null);
  assert.equal(r.past, null);
  assert.deepEqual(r.daily, []);
  assert.equal(r.history, null);
  assert.equal(uniCardRead({ chainId: 1, head: HEAD, positions: [], truncated: false }, { ...row, now: null }), null);
});

test("a Slipstream row needs its pool, fee, head state and the reward's price", () => {
  const aero = { usdc: {}, weth: {} };
  const row = {
    deployment: "gv3",
    id: "4",
    token0: T0,
    token1: T1,
    tickSpacing: 100,
    liquidity: "1",
    staked: true,
    gauge: "0xg",
    pool: "0xp",
    owner: "0xg",
    tickLower: -100,
    tickUpper: 100,
    fee: 400,
    now: POOL,
    stake: { gauge: "0xg" },
  };
  const a = { chainId: 8453, head: HEAD, positions: [row], aero, truncated: false };
  const r = slipstreamCardRead(a, row);
  assert.equal(r.nfpm, "0xe1f8cd9AC4e4A65F54f38a5CdAfCA44f6dD68b53");
  assert.deepEqual(r.staked, { gauge: "0xg" });
  assert.equal(r.stakedThen, null);
  assert.equal(slipstreamCardRead(a, { ...row, now: null }), null);
  assert.equal(slipstreamCardRead(a, { ...row, pool: null }), null);
  assert.equal(slipstreamCardRead({ ...a, aero: null }, row), null);
});

test("a Balancer row is the card's read from the owner route alone", () => {
  const row = {
    pool: "0xP",
    name: "n",
    symbol: "S",
    balance: "5",
    totalSupply: "10",
    tokens: [T0, T1],
    balancesRaw: ["1", "2"],
    staked: [],
  };
  const r = balancerCardRead(
    {
      chainId: 1,
      vault: "0xv",
      wallet: "0xw",
      head: HEAD,
      provider: "p",
      sources: [],
      checked: 1,
      positions: [row],
      truncated: false,
    },
    row,
  );
  assert.equal(r.balance, "5");
  assert.deepEqual(r.now, { totalSupply: "10", balancesRaw: ["1", "2"], liveBalancesScaled18: null, bptRate: null });
  assert.equal(r.tokens[0].tokenType, 0);
  assert.deepEqual(r.flows, []);
  assert.equal(r.past, null);
});

test("a staked row whose stake read is missing has no card", () => {
  const cake = {
    masterChef: "0xC6A2Db661D5a5690172d8eB0a7DEA2d3008665A3",
    user: "0xu",
    pid: "1",
    pendingCake: "0",
    cake: T0,
  };
  const row = {
    version: "v3",
    id: "9",
    token0: T0,
    token1: T1,
    fee: 500,
    liquidity: "1",
    pool: "0xp",
    owner: "0xo",
    tickLower: -10,
    tickUpper: 10,
    tickSpacing: null,
    hooks: null,
    hasSubscriber: false,
    now: POOL,
    staked: false,
    stake: null,
  };
  const a = { chainId: 8453, head: HEAD, positions: [row], truncated: false };
  assert.notEqual(uniCardRead(a, row), null);
  assert.equal(uniCardRead(a, { ...row, staked: true }), null);
  // Held by the farm on record, whatever `staked` says.
  assert.equal(uniCardRead(a, { ...row, owner: "0xc6a2db661d5a5690172d8eb0a7dea2d3008665a3" }), null);
  assert.deepEqual(uniCardRead(a, { ...row, staked: true, stake: cake }).staked, cake);

  const aero = { usdc: {}, weth: {} };
  const slip = {
    deployment: "gv3",
    id: "4",
    token0: T0,
    token1: T1,
    tickSpacing: 100,
    liquidity: "1",
    staked: false,
    gauge: null,
    pool: "0xp",
    owner: "0xw",
    tickLower: -100,
    tickUpper: 100,
    fee: 400,
    now: POOL,
    stake: null,
  };
  const sa = { chainId: 8453, head: HEAD, positions: [slip], aero, truncated: false };
  assert.notEqual(slipstreamCardRead(sa, slip), null);
  assert.equal(slipstreamCardRead(sa, { ...slip, staked: true, gauge: "0xG", owner: "0xg" }), null);
  assert.equal(slipstreamCardRead(sa, { ...slip, gauge: "0xG", owner: "0xg" }), null);
});

test("full range is the outermost ticks usable at the pool's spacing", () => {
  // Slipstream spacing 2,000: ±886,000.
  assert.equal(isFullRange(-886000, 886000, 2000), true);
  assert.equal(isFullRange(-884000, 886000, 2000), false);
  // V3 spacing 60 (the 0.3% tier): ±887,220.
  assert.equal(isFullRange(-887220, 887220, 60), true);
  assert.equal(isFullRange(-887160, 887220, 60), false);
  // No spacing known: past ±887,000.
  assert.equal(isFullRange(-887100, 887100, null), true);
});
