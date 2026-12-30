// Run by scripts/test/moonwell-unpriced.test.mjs through tsx: Moonwell's
// account read and market prices over made-up contract answers, and what the
// Ethereum page draws of each. No network. Prints one JSON line.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { decodeFunctionData, encodeFunctionResult, multicall3Abi, parseAbi } from "viem";

globalThis.React = React;
const h = React.createElement;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const load = Module._load;
Module._load = (id, ...rest) => (id === "server-only" ? {} : load(id, ...rest));
delete process.env.RAILS_API_URL;
process.env.ALCHEMY_URL = "https://rpc.example/v2/test";

const ABI = parseAbi([
  "function getAssetsIn(address) view returns (address[])",
  "function getAccountLiquidity(address) view returns (uint256, uint256, uint256)",
  "function closeFactorMantissa() view returns (uint256)",
  "function liquidationIncentiveMantissa() view returns (uint256)",
  "function markets(address) view returns (bool, uint256)",
  "function oracle() view returns (address)",
  "function balanceOf(address) view returns (uint256)",
  "function borrowBalanceStored(address) view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
  "function borrowRatePerTimestamp() view returns (uint256)",
  "function supplyRatePerTimestamp() view returns (uint256)",
  "function getUnderlyingPrice(address) view returns (uint256)",
]);
const { MOONWELL_MARKETS, MOONWELL_ADDRESSES } = await import("@/lib/moonwell/asset-catalog");
const KEY = Object.fromEntries(MOONWELL_MARKETS.map((m) => [m.mtoken, m]));
const NEW_ORACLE = "0x00000000000000000000000000000000000000ab";
const { position, chain: saved } = JSON.parse(
  readFileSync("scripts/fixtures/moonwell-position-page/sample.json", "utf8"),
);
const HELD = Object.fromEntries(saved.markets.map((m) => [m.market, m]));

/** The contracts of one case. `price`: a market's price in dollars by the oracle asked, 0, or null for a revert. */
let world;
let batches = 0;
const FAIL = Symbol("revert");
function answer(to, name, args) {
  const m = KEY[to];
  const of = m && HELD[m.key];
  const { entered, borrows = {}, verdict, oracle = MOONWELL_ADDRESSES.ORACLE, price } = world;
  switch (name) {
    case "getAssetsIn":
      return entered.map((k) => MOONWELL_MARKETS.find((x) => x.key === k).mtoken);
    case "getAccountLiquidity":
      return verdict;
    case "closeFactorMantissa":
      return 5n * 10n ** 17n;
    case "liquidationIncentiveMantissa":
      return 11n * 10n ** 17n;
    case "markets":
      return [true, 8n * 10n ** 17n];
    case "oracle":
      return oracle;
    case "balanceOf":
      return BigInt(of.mtokenBalanceRaw);
    case "borrowBalanceStored":
      return BigInt(borrows[m.key] ?? of.borrowBalanceRaw);
    case "exchangeRateStored":
      return BigInt(Math.round(of.exchangeRate * 10 ** (10 + m.decimals)));
    case "getUnderlyingPrice": {
      const p = price(KEY[args[0].toLowerCase()].key, to);
      return p === FAIL ? FAIL : BigInt(Math.round(p * 1e6)) * 10n ** BigInt(30 - KEY[args[0].toLowerCase()].decimals);
    }
    default:
      return 10n ** 9n;
  }
}
const BLOCK = {
  number: "0x18e4000",
  timestamp: "0x6ab00000",
  hash: `0x${"1".repeat(64)}`,
  parentHash: `0x${"2".repeat(64)}`,
  transactions: [],
};
function rpc({ id, method, params }) {
  const out = (result) => ({ jsonrpc: "2.0", id, result });
  if (method === "eth_chainId") return out("0x1");
  if (method === "eth_blockNumber") return out(BLOCK.number);
  if (method === "eth_getBlockByNumber") return out(BLOCK);
  if (method !== "eth_call") throw new Error(`unexpected ${method}`);
  batches += 1;
  const { args } = decodeFunctionData({ abi: multicall3Abi, data: params[0].data });
  const result = args[0].map((c) => {
    const { functionName, args: a = [] } = decodeFunctionData({ abi: ABI, data: c.callData });
    const v = answer(c.target.toLowerCase(), functionName, a);
    return v === FAIL
      ? { success: false, returnData: "0x" }
      : { success: true, returnData: encodeFunctionResult({ abi: ABI, functionName, result: v }) };
  });
  return out(encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result }));
}
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://rpc.example")) throw new Error(`unexpected fetch ${url}`);
  const body = JSON.parse(init.body);
  return new Response(JSON.stringify(Array.isArray(body) ? body.map(rpc) : rpc(body)), {
    headers: { "content-type": "application/json" },
  });
};

const { loadMoonwellPositionFromChain } = await import("@/lib/sources/chain/moonwell-position");
const { resolveMoonwellMarketState } = await import("@/lib/sources/chain/moonwell-market-state");
const { MoonwellFirstView } = await import("@/components/protocol/moonwell/moonwell-first-view");
const { MoonwellAccountNotice } = await import("@/components/protocol/moonwell/moonwell-account-notice");
const { MoonwellPositionExplanation } = await import("@/components/protocol/moonwell/moonwell-position-explanation");
const { moonwellRiskRows } = await import("@/components/protocol/moonwell/moonwell-risk-slot");
const { moonwellPositionToMarkdown } = await import("@/lib/moonwell/position-to-markdown");
const { moonwellBaseShareCardModel } = await import("@/lib/moonwell-base/share-card");
const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");

const text = (el) =>
  renderToStaticMarkup(h(AppRouterContext.Provider, { value: {} }, el))
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const PRICE = { weth: 2693.39, usdc: 1, usdt: 0.99964, cbbtc: 85020.99 };
const E18 = 10n ** 18n;
const fine = { entered: ["weth", "cbbtc", "usdt", "usdc"], verdict: [0n, 449n * E18, 0n], price: (k) => PRICE[k] };
/** The Comptroller's PRICE_ERROR (13) and SNAPSHOT_ERROR (15). */
const err = (code) => [code, 0n, 0n];
const without = (key, as) => (k) => (k === key ? as : PRICE[k]);
const CASES = {
  fine,
  // The debt has no price: the oracle answers 0, or its feed's answer reverts and the Comptroller's walk with it.
  debtZero: { ...fine, verdict: err(13n), price: without("usdt", 0) },
  debtReverts: { ...fine, verdict: FAIL, price: without("usdt", FAIL) },
  collateralZero: { ...fine, verdict: err(13n), price: without("cbbtc", 0) },
  // USDC entered with nothing held or owed in it.
  emptyEntered: { ...fine, borrows: { usdc: "0" }, verdict: err(13n), price: without("usdc", 0) },
  otherError: { ...fine, verdict: err(15n) },
  // The Comptroller names another oracle; the written one answers a wrong price.
  newOracle: { ...fine, oracle: NEW_ORACLE, price: (k, to) => (to === NEW_ORACLE ? PRICE[k] : 7) },
  oracleUnread: { ...fine, oracle: FAIL },
  newOracleSilent: { ...fine, oracle: NEW_ORACLE, price: () => FAIL },
};

console.error = () => {};
const out = {};
for (const [name, w] of Object.entries(CASES)) {
  world = w;
  batches = 0;
  const chain = await loadMoonwellPositionFromChain(position.wallet);
  const read = batches;
  batches = 0;
  const state = await resolveMoonwellMarketState();
  const priceByAddress = Object.fromEntries(
    MOONWELL_MARKETS.flatMap((m) => {
      const p = state.get(m.key)?.priceUsd;
      return p != null ? [[m.underlying, p]] : [];
    }),
  );
  const view = {
    ...position,
    borrows: position.borrows.filter((b) => w.borrows?.[b.market] !== "0"),
    priceByAddress,
    marketRead: state.read,
  };
  out[name] = {
    chain,
    batches: [read, batches],
    prices: Object.fromEntries([...state].map(([k, m]) => [k, m.priceUsd])),
    pricesUnread: state.read?.pricesUnread ?? false,
    overview: text(
      h(MoonwellFirstView, {
        v: view,
        live: chain,
        flows: { read: "reading", timeline: null, replay: null },
        priceAssets: [],
        menu: null,
      }),
    ),
    notice: text(h(MoonwellAccountNotice, { view, live: chain })),
    explained: text(h(MoonwellPositionExplanation, { chain })),
    rows: moonwellRiskRows(chain, true).map((r) => [r.id, r.unavailable ?? text(h(React.Fragment, null, r.value))]),
    // Base's share card over the same answer, by its stats.
    share: moonwellBaseShareCardModel(chain, position.wallet)?.stats ?? null,
    copied: moonwellPositionToMarkdown({ wallet: position.wallet, view, chain, events: [], generatedAt: new Date(0) }),
  };
}
process.stdout.write(`OUT${JSON.stringify(out)}`, () => process.exit(0));
