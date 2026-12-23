// LlamaLend's listing and every market's page draw from one read of the
// markets, kept five minutes (lib/sources/chain/llamalend-markets.ts): opening
// all the pages asks the chain once, each page's figures are its own market's
// at the read's block, and a read that fails is not kept. A call that fails
// inside a read is null in the row and in everything worked out from it, where
// the contract's own zero stays 0.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { encodeFunctionData } from "viem";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
const STUBS = {
  "lib/sources/api/head-reads-client.ts": "export const headReadsClient = () => globalThis.__llamaClient;",
  "next/cache": "export const unstable_cache = (fn, key, opts) => { let kept = null; globalThis.__llamaCache = { key, opts, drop: () => (kept = null) };" +
    " return async () => kept ? JSON.parse(kept) : JSON.parse((kept = JSON.stringify(await fn()))); };",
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

const WAD = BigInt(10) ** BigInt(18);
const ONEWAY = 51;
const MINT = 8;
const ONEWAY_FACTORY = "0xea6876dde9e3467564acbee1ed5bac88783205e0";
const MINT_FACTORY = "0xc9332fdcb1c491dcc683bae86fe3cb70360738bc";
const CRVUSD = "0xf939e0a03fb07f59a73314e73794be0e57ac1b4e";
/** Market `i`'s contracts, told apart by their first digit: a its Controller,
 *  b its AMM, c its collateral, d a policy, e its vault. Mint markets count on
 *  from the lend markets. */
const addr = (kind, i) => `0x${kind}${String(i).padStart(39, "0")}`;
const ok = (result) => ({ status: "success", result });
const failed = { status: "failure" };

/** A chain of 51 lend markets and 8 mint markets, counting what is asked. */
function chain() {
  const c = { down: false, rounds: 0, calls: 0, chars: 0, blocks: new Set(), counts: {}, over: () => undefined };
  const answer = ({ address, functionName: f, args }, pinned) => {
    const a = address.toLowerCase();
    const over = c.over(f, a, args);
    if (over !== undefined) return over;
    if (pinned && c.counts[a] != null && (f === "market_count" || f === "n_collaterals")) return ok(c.counts[a]);
    const i = Number(a.slice(3));
    const n = args ? Number(args[0]) + (a === MINT_FACTORY ? ONEWAY : 0) : 0;
    if (f === "market_count") return ok(BigInt(a === ONEWAY_FACTORY ? ONEWAY : 0));
    if (f === "n_collaterals") return ok(BigInt(MINT));
    if (f === "controllers") return ok(addr("a", n));
    if (f === "amms") return ok(addr("b", n));
    if (f === "borrowed_tokens") return ok(CRVUSD);
    if (f === "collateral_tokens" || f === "collaterals") return ok(addr("c", n));
    if (f === "vaults") return ok(addr("e", n));
    if (f === "lend_apr") return ok((WAD / BigInt(100)) * BigInt(i + 1));
    if (f === "monetary_policy") return ok(addr("d", i % 5));
    if (f === "rate") return a[2] === "b" ? ok(BigInt(1_000_000_000 + i)) : args ? ok(BigInt(2_000_000_000)) : failed;
    if (f === "price_oracle" || f === "get_base_price" || f === "total_debt") return ok(WAD * BigInt(i + 1));
    if (f === "debt_ceiling") return ok(WAD * BigInt(1000));
    return ok(BigInt(100));
  };
  c.getBlockNumber = async () => BigInt(24_000_000);
  c.multicall = async ({ contracts, blockNumber }) => {
    if (c.down) throw new Error("gateway 500");
    c.rounds += 1;
    c.calls += contracts.length;
    c.blocks.add(blockNumber);
    return contracts.map((k) => {
      const data = encodeFunctionData({ abi: k.abi, functionName: k.functionName, args: k.args });
      // The call's share of a batch's calldata: five words and its own data.
      c.chars += 2 * 32 * (5 + Math.ceil((data.length / 2 - 1) / 32));
      return answer(k, blockNumber != null);
    });
  };
  c.readContract = async () => {
    throw new Error("a market's page reads nothing of its own");
  };
  return c;
}

const { loadLlamalendMarket, loadLlamalendMarkets } = await import("../../lib/sources/chain/llamalend-markets.ts");

test("a read that fails is not kept: the page fails, the listing says so, and the next one reads", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = (globalThis.__llamaClient = chain());
  c.down = true;
  await assert.rejects(loadLlamalendMarket(addr("a", 0)));
  assert.equal((await loadLlamalendMarkets()).chainStale, true);
  c.down = false;
  assert.equal((await loadLlamalendMarkets()).markets.length, ONEWAY + MINT);
});

test("the listing and every market's page take one read", async (t) => {
  const c = (globalThis.__llamaClient = chain());
  globalThis.__llamaCache.drop();
  const roster = await loadLlamalendMarkets();
  const { rounds, calls, chars } = c;
  assert.ok(rounds > 0);
  for (const m of roster.markets) await loadLlamalendMarket(m.controller);
  assert.deepEqual([c.rounds, c.calls], [rounds, calls]);
  t.diagnostic(`one read of ${roster.markets.length} markets: ${rounds} rounds, ${calls} calls, ${chars} characters`);
  assert.equal(globalThis.__llamaCache.opts.revalidate, 300);
});

test("each page states its own market's figures", async () => {
  const roster = await loadLlamalendMarkets();
  for (const i of [0, 7, ONEWAY - 1]) {
    const d = await loadLlamalendMarket(addr("a", i).toUpperCase().replace("0X", "0x"));
    assert.equal(d.market.controller, addr("a", i));
    assert.equal(d.blockNumber, 24_000_000);
    assert.equal(d.vault, addr("e", i));
    assert.ok(Math.abs(d.lendAprPct - (i + 1)) < 1e-9);
    assert.ok(Math.abs(d.chargedAprPct - ((1_000_000_000 + i) / 1e18) * 365 * 86400 * 100) < 1e-9);
    assert.equal(d.policySharers, roster.markets.filter((m) => m.monetaryPolicy === addr("d", i % 5)).length);
  }
  // A mint market has no vault and no lenders; the AMM still charges a rate.
  const mint = await loadLlamalendMarket(addr("a", ONEWAY));
  assert.equal(mint.market.factory, "crvusd");
  assert.deepEqual([mint.vault, mint.lendAprPct], [null, null]);
  assert.ok(mint.chargedAprPct > 0);
  assert.equal(await loadLlamalendMarket(addr("a", 999)), null);
});

test("the figures are read at one block", async () => {
  const c = (globalThis.__llamaClient = chain());
  globalThis.__llamaCache.drop();
  await loadLlamalendMarkets();
  // The markets' identity, from the few minutes' cache or a sweep, names no block.
  assert.deepEqual(
    [...c.blocks].filter((b) => b != null),
    [BigInt(24_000_000)],
  );
});

/** The markets read afresh from a chain whose calls `over` answers. */
async function readWith(over, counts = {}) {
  const c = (globalThis.__llamaClient = chain());
  Object.assign(c, { over, counts });
  globalThis.__llamaCache.drop();
  return loadLlamalendMarkets();
}
const of = (roster, i) => roster.markets.find((m) => m.controller === addr("a", i));
const LEND = 3;
const MINTED = ONEWAY + 2;
/** Market i owes i + 1. */
const TOTAL = ((ONEWAY + MINT) * (ONEWAY + MINT + 1)) / 2;

test("a call that fails is null in its figure and in all worked out from it", async () => {
  const cases = {
    total_debt: ["totalDebt", "totalDebtRaw", "totalDebtUsd", "utilisation"],
    n_loans: ["nLoans"],
    loan_discount: ["loanDiscount"],
    liquidation_discount: ["liquidationDiscount"],
    monetary_policy: ["monetaryPolicy"],
    price_oracle: ["priceOracle", "priceOracleRaw"],
    get_base_price: ["basePriceRaw"],
    balanceOf: ["available"],
    debt_ceiling: ["debtCeiling", "utilisation"],
  };
  for (const i of [LEND, MINTED])
    for (const [f, keys] of Object.entries(cases)) {
      if (f === "debt_ceiling" && i === LEND) continue;
      const roster = await readWith((name, a, args) =>
        name === f && [addr("a", i), addr("b", i)].includes(args ? args[0].toLowerCase() : a) ? failed : undefined,
      );
      for (const k of keys) assert.equal(of(roster, i)[k], null, `${f}: ${k}`);
      const s = roster.summary;
      assert.equal(s.totalDebtCrvusd, f === "total_debt" ? null : TOTAL, f);
      assert.equal(s.totalLoans === null, f === "n_loans", f);
      assert.equal(s.live === null, f === "n_loans", f);
      // Its neighbour keeps every figure.
      for (const k of keys.filter((k) => i === MINTED || k !== "debtCeiling"))
        assert.notEqual(of(roster, i + 1)[k], null, `${f}: the next market's ${k}`);
      if (f === "monetary_policy") assert.equal((await loadLlamalendMarket(addr("a", 0))).policySharers, null);
    }
  // A lend market's share needs what is on the Controller too.
  const roster = await readWith((name, a, args) =>
    name === "balanceOf" && args[0].toLowerCase() === addr("a", LEND) ? failed : undefined,
  );
  assert.equal(of(roster, LEND).utilisation, null);
});

test("a zero the contract states stays 0", async () => {
  const zero = new Set(["total_debt", "n_loans", "loan_discount", "liquidation_discount", "price_oracle"]);
  const roster = await readWith((name) => (zero.has(name) ? ok(BigInt(0)) : undefined));
  for (const i of [LEND, MINTED]) {
    const m = of(roster, i);
    for (const k of ["totalDebt", "nLoans", "loanDiscount", "liquidationDiscount", "priceOracle", "utilisation"])
      assert.equal(m[k], 0, k);
    assert.equal(m.totalDebtRaw, "0");
  }
  const { live, totalLoans, totalDebtCrvusd } = roster.summary;
  assert.deepEqual([live, totalLoans, totalDebtCrvusd], [0, 0, 0]);
});

test("a market created after the read's block is left for the next read", async () => {
  const roster = await readWith(() => undefined, {
    [ONEWAY_FACTORY]: BigInt(ONEWAY - 1),
    [MINT_FACTORY]: BigInt(MINT - 2),
  });
  assert.equal(roster.markets.length, ONEWAY + MINT - 3);
  assert.equal(of(roster, ONEWAY - 1), undefined);
  // The mint markets behind the one left out keep their own figures.
  const m = of(roster, ONEWAY);
  assert.deepEqual([m.factory, m.totalDebt], ["crvusd", ONEWAY + 1]);
  // A count that fails drops no market.
  const all = await readWith((name) => (name === "n_collaterals" ? failed : undefined));
  assert.equal(all.markets.length, ONEWAY + MINT);
});
