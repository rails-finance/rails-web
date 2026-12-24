// Run by scripts/test/market-digits.test.mjs through tsx: each market loader
// over a client that answers every call from its ABI, with integers no number
// holds. Prints, per loader, each digit string beside the number of the same
// name, and what the page's receipts state with the digits and without them.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
const h = React.createElement;
let made = [];
const runtime = require("react/jsx-runtime");
for (const k of ["jsx", "jsxs"]) {
  const make = runtime[k];
  runtime[k] = (...args) => {
    const el = make(...args);
    made.push(el);
    return el;
  };
}
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const nextCache = require.resolve("next/cache");
require.cache[nextCache] = Object.assign(new Module(nextCache), {
  filename: nextCache,
  loaded: true,
  exports: { unstable_cache: (read) => read, revalidateTag: () => {} },
});
process.env.RAILS_API_URL = "http://127.0.0.1:9";
process.env.ALCHEMY_URL = "http://127.0.0.1:9";
globalThis.fetch = () => Promise.reject(new Error("no network"));

const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
const { Prov } = await import("@/components/shared/provenance");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { DIFFERENCE_NOTE } = await import("@/lib/utils/format");
const { overrideHeadReadsClient } = await import("@/lib/sources/api/head-reads-client");
const { chainClient } = await import("@/lib/sources/chain/rpc");

const { LLAMALEND_ADDRESSES } = await import("@/lib/llamalend/asset-catalog");
const { MAPLE_POOLS } = await import("@/lib/maple/asset-catalog");

const n = BigInt;
const A = (d) => `0x${String(d).padStart(40, "a")}`;
const E18 = n("1234567890123456789");

/** A call's answer from its ABI: `named` first, then the output's type. */
const answers = (named) => {
  const of = (o, c) => {
    if (o.name && o.name in named) return typeof named[o.name] === "function" ? named[o.name](c) : named[o.name];
    if (o.type.endsWith("[]")) return [];
    if (o.type === "tuple") return Object.fromEntries(o.components.map((x) => [x.name, of(x, c)]));
    if (o.type === "address") return A(7);
    if (o.type === "bool") return false;
    if (o.type === "string") return "TKN";
    const bits = Number(o.type.match(/\d+$/)?.[0] ?? 256);
    return bits <= 48 ? 18 : E18;
  };
  return (c) => {
    if (c.functionName in named) {
      const v = named[c.functionName];
      return typeof v === "function" ? v(c) : v;
    }
    const f = c.abi.find((x) => x.name === c.functionName && (x.inputs?.length ?? 0) === (c.args?.length ?? 0));
    const got = f.outputs.map((o) => of(o, c));
    return got.length === 1 ? got[0] : got;
  };
};
/** Rates a block and a second, at which a year compounds to a finite figure. */
const RATES = Object.fromEntries(
  [
    "borrowRatePerBlock",
    "supplyRatePerBlock",
    "borrowRatePerTimestamp",
    "supplyRatePerTimestamp",
    "borrowRateView",
  ].map((f) => [f, n("1234567891")]),
);
const stub = (named) => {
  const answer = answers({
    ...RATES,
    decimals: (c) => (c.address === A(12) ? 6 : 18),
    symbol: "TKN",
    name: "Token",
    ...named,
  });
  const client = {
    getBlockNumber: async () => n(26_000_000),
    getBlock: async () => ({ number: n(26_000_000), timestamp: n(1_798_000_000) }),
    call: async () => ({ data: "0x" }),
    readContract: async (c) => answer(c),
    multicall: async ({ contracts, allowFailure }) =>
      contracts.map((c) => {
        if (allowFailure === false) return answer(c);
        try {
          return { status: "success", result: answer(c) };
        } catch (error) {
          return { status: "failure", error };
        }
      }),
  };
  overrideHeadReadsClient(() => client);
  Object.assign(chainClient(1), client);
};

/** Every digit string of an answer beside its number. */
const digits = (x, out = []) => {
  if (Array.isArray(x)) for (const y of x) digits(y, out);
  else if (x && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      if (k === "exact" && v) for (const [f, d] of Object.entries(v)) out.push([f, d ?? null, x[f] ?? null]);
      else if (k.endsWith("Exact") && typeof v === "string") out.push([k, v, x[k.slice(0, -5)] ?? null]);
      else digits(v, out);
    }
  }
  return out;
};
/** Every receipt a page draws: what it states, and whether as approximate. */
const receipts = (node) => {
  made = [];
  renderToStaticMarkup(
    h(AppRouterContext.Provider, { value: {} }, h(PageFixtureProvider, { value: { name: "market-digits" } }, node)),
  );
  return made
    .filter((el) => el.type === Prov && el.props.value != null)
    .map((el) => [el.props.value, el.props.info.summary.includes(DIFFERENCE_NOTE)]);
};
/** An answer as one kept from before the digits were sent. */
const bare = (x) => JSON.parse(JSON.stringify(x, (k, v) => (/^exact$|Exact$/.test(k) ? undefined : v)));
const out = {};
const run = async (family, named, load, draw) => {
  stub(named);
  const answer = await load();
  out[family] = { digits: digits(answer) };
  if (!draw) return;
  const page = await draw(answer);
  Object.assign(out[family], { held: receipts(page(answer)), kept: receipts(page(bare(answer))) });
};

const only = process.argv[2];
const jobs = {
  compoundV3: [
    { numAssets: 1, getPrice: n("264165186528"), getUtilization: n("812345678901234567"), scale: n(10) ** n(18) },
    async () => (await import("@/lib/sources/chain/compound-markets")).loadCompoundV3Markets(),
    async () => {
      const { CompoundCometPage } = await import("@/lib/compound/product");
      return (data) => h(CompoundCometPage, { data, chain: "ethereum", comet: "usdc" });
    },
  ],
  compoundV2: [
    { getAllMarkets: [A(1)], underlying: A(12), exchangeRateStored: n("212345678901234567890123456") },
    async () => {
      const { fromCompoundV2 } = await import("@/lib/comptroller/markets");
      const read = await (await import("@/lib/sources/chain/compound-v2-markets")).loadCompoundV2Markets();
      return [read, fromCompoundV2(read)];
    },
    async () => {
      const { ComptrollerMarketsPage } = await import("@/lib/comptroller/product");
      return ([, read]) => h(ComptrollerMarketsPage, { read });
    },
  ],
  moonwell: [
    { getAllMarkets: [A(1)], underlying: A(12), exchangeRateStored: n("212345678901234567890123456") },
    async () => {
      const { fromMoonwell } = await import("@/lib/comptroller/markets");
      const read = await (await import("@/lib/sources/chain/moonwell-market-state")).loadMoonwellMarkets();
      return [read, fromMoonwell(read, "moonwell")];
    },
    async ([, { markets }]) => {
      const { ComptrollerMarketPage } = await import("@/lib/comptroller/product");
      return ([, read]) => h(ComptrollerMarketPage, { read, asset: markets[0].key });
    },
  ],
  aave: [
    {
      getReservesList: [A(1)],
      configuration: (n(18) << n(48)) | n(8000),
      totalSupply: n("12345678901234567890123"),
      getAssetPrice: n("264165186528"),
    },
    async () =>
      (await import("@/lib/sources/chain/aave-market-overview")).loadAaveMarketOverview({ pool: A(3), oracle: A(4) }),
  ],
  dolomite: [
    { getNumMarkets: n(1), getMarketTokenAddress: A(12) },
    async () => (await import("@/lib/sources/chain/dolomite-markets")).loadDolomiteMarkets(),
    async () => {
      const { DolomiteMarketsPage } = await import("@/lib/dolomite/product");
      return (data) => h(DolomiteMarketsPage, { data });
    },
  ],
  fluid: [
    { totalVaults: n(1), getVaultAddress: A(1), vaultType: n(10_000), supplyToken: { token0: A(2), token1: A(0) } },
    async () => (await import("@/lib/sources/chain/fluid-vaults")).loadFluidVaultFromChain(1),
    async () => {
      const { FluidVaultPage } = await import("@/lib/fluid/product");
      return (data) => h(FluidVaultPage, { data, vaultId: 1 });
    },
  ],
  llamalend: [
    {
      market_count: n(1),
      n_collaterals: n(1),
      controllers: (c) => (c.address === LLAMALEND_ADDRESSES.CRVUSD_FACTORY ? A(5) : A(6)),
    },
    async () => {
      const { loadLlamalendMarket, loadLlamalendMarkets } = await import("@/lib/sources/chain/llamalend-markets");
      const roster = await loadLlamalendMarkets();
      return [roster, ...(await Promise.all(roster.markets.map((m) => loadLlamalendMarket(m.controller))))];
    },
    async () => {
      const { LlamalendMarketPage } = await import("@/lib/llamalend/product");
      return ([, data]) => h(LlamalendMarketPage, { data, pair: "TKN" });
    },
  ],
  morpho: [
    {
      price: n("2641651865286482714412345678901234567890"),
      market: [n("5123456789012345678901"), n(1), n("4123456789012345678901"), n(1), n(1_797_999_000), n(0)],
    },
    async () => {
      const { MORPHO_DEPLOYMENT } = await import("@/lib/sources/chain/morpho-deployments");
      const { loadMorphoMarketFromChain } = await import("@/lib/sources/chain/morpho-markets");
      return loadMorphoMarketFromChain(MORPHO_DEPLOYMENT.markets[0].id);
    },
    async () => {
      const { MorphoMarketPage } = await import("@/lib/morpho/product");
      const { marketViewData } = await import("@/lib/morpho/markets-shape");
      return (data) =>
        h(MorphoMarketPage, {
          data: marketViewData(data),
          chainId: 1,
          pair: "TKN",
          positions: { href: "/", label: "" },
        });
    },
  ],
  maple: [
    { strategyListLength: n(1), strategyList: MAPLE_POOLS[0].openTermLoanManager },
    async () => {
      const { resolveMaplePoolState } = await import("@/lib/sources/chain/maple-pool-state");
      const { maplePoolDigits } = await import("@/lib/maple/exit-value");
      return [...(await resolveMaplePoolState()).values()].map((s) => ({ ...s, exact: maplePoolDigits(s) }));
    },
  ],
  aaveV4: [
    {},
    async () => {
      const { settleHead } = await import("@/lib/aave-v4/markets");
      const raw = "1234567890123456789012";
      return settleHead({
        chainId: 1,
        blockNumber: 26_000_000,
        blockTime: 1_798_000_000,
        readAt: "",
        provider: "",
        spoke: { address: A(1), oracle: A(2), liquidationConfig: null },
        reserve: {
          reserveId: 1,
          underlying: A(3),
          hub: A(4),
          hubName: "Core",
          assetId: 1,
          decimals: 18,
          dynamicConfigKey: 0,
          config: null,
          dynamicConfig: null,
          price: "264165186528",
          priceDecimals: "8",
          priceSource: null,
        },
        hub: { added: raw, owedDrawn: raw, owedPremium: "0", totalOwed: raw, liquidity: raw, config: null },
        spokeLine: { added: raw, totalOwed: raw, config: null },
      });
    },
  ],
};
for (const [family, [named, load, draw]] of Object.entries(jobs))
  if (!only || only === family) await run(family, named, load, draw);
process.stdout.write(`${JSON.stringify(out)}\n`, () => process.exit(0));
