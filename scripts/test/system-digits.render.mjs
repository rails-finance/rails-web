// Run by scripts/test/system-digits.test.mjs through tsx: each system page's
// loader over a stub client whose integers no number holds, then the page drawn
// from its answer, and from the same answer without the digits. Prints JSON.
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
process.env.RAILS_API_URL = "http://127.0.0.1:9";
globalThis.fetch = () => Promise.reject(new Error("no network"));

const { Prov } = await import("@/components/shared/provenance");
const { DIFFERENCE_NOTE } = await import("@/lib/utils/format");
const { overrideHeadReadsClient } = await import("@/lib/sources/api/head-reads-client");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { stringToHex } = await import("viem");

const n = BigInt;
const RAY = n(10) ** n(27);
const A = (d) => `0x${String(d).repeat(40)}`;

/** Answers every read with `answer(call)`; a multicall in viem's two shapes. */
const stub = (answer) => {
  const client = {
    getBlockNumber: async () => n(26_000_000),
    getBlock: async () => ({ number: n(26_000_000), timestamp: n(1_798_000_000) }),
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
};
const unread = (c) => {
  throw new Error(`no answer for ${c.functionName}`);
};

/** Every receipt a page draws: what it states, and whether as approximate. */
const receipts = (node) => {
  made = [];
  renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "system-digits" } }, node));
  return made
    .filter((el) => el.type === Prov && el.props.value != null)
    .map((el) => [el.props.value, el.props.info.summary.includes(DIFFERENCE_NOTE)]);
};
/** An answer as one kept from before the digits were sent. */
const bare = (x) => JSON.parse(JSON.stringify(x, (k, v) => (/^exact$|Exact$/.test(k) ? undefined : v)));
const out = {};
const add = (family, data, draw) => (out[family] = { held: receipts(draw(data)), kept: receipts(draw(bare(data))) });

{
  const reads = {
    totalSupply: (c) =>
      c.address.toLowerCase() === A(1) ? n("8123456789012345678901") : n("12345678901234567890123456"),
    equity: () => n("3210987654321098765432109"),
    minterReserve: () => n("1000000000000000000000001"),
    reserve: () => A(1),
    rate: () => A(2),
    OPENING_FEE: () => n("1000000000000000000000"),
    balanceOf: () => n("4210987654321098765432110"),
    price: () => n("1234567890123456789012"),
    currentRatePPM: () => 30_000,
    nextRatePPM: () => 30_000,
    nextChange: () => 0,
  };
  stub((c) => (reads[c.functionName] ?? unread)(c));
  const { loadFrankencoinSystemFromChain } = await import("@/lib/sources/chain/frankencoin-system");
  const { FrankencoinSystemView } = await import("@/components/protocol/frankencoin/frankencoin-system-view");
  const book = { total: 0, open: 0, bookStale: true, openMintedZchf: 0 };
  add("frankencoin", await loadFrankencoinSystemFromChain(), (data) => h(FrankencoinSystemView, { data, book }));
}
{
  const reads = {
    fetchPrice: () => n("2641651865286482714412"),
    lastGoodPrice: () => n("2641651865286482714412"),
    getEntireSystemColl: () => n("12345678901234567890123"),
    getEntireSystemDebt: () => n("9876543210987654321098765"),
    baseRate: () => n("1234567890123456789"),
    getRedemptionRateWithDecay: () => n("6234567890123456"),
    getBorrowingRateWithDecay: () => n("5000000000000001"),
    getTroveOwnersCount: () => n(1),
    getSize: () => n(1),
    getTotalLUSDDeposits: () => n("7654321098765432109876543"),
    getTCR: () => n("3301234567890123456"),
    checkRecoveryMode: () => false,
    getCurrentICR: () => n("1501234567890123456"),
    getMultipleSortedTroves: () => [
      { owner: A(3), debt: n("2000000000000000000001"), coll: n("3000000000000000001"), stake: n(1) },
    ],
  };
  stub((c) => (reads[c.functionName] ?? unread)(c));
  const { loadLiquityV1SystemFromChain } = await import("@/lib/sources/chain/liquity-v1-system");
  const { LiquityV1SystemView } = await import("@/components/protocol/liquity-v1/liquity-v1-system-view");
  add("liquityV1", await loadLiquityV1SystemFromChain(), (data) => h(LiquityV1SystemView, { data }));
}
{
  const ilk = stringToHex("ETH-A", { size: 32 });
  const reads = {
    list: () => [ilk],
    debt: () => n("5123456789012345678901234567890123456789012345678901"),
    Line: () => n("9000000000000000000000000000000000000000000000000001"),
    vice: () => n("1123456789012345678901234567890123456789012345678"),
    live: () => n(1),
    dai: () => n("2123456789012345678901234567890123456789012345678"),
    sin: () => n("1123456789012345678901234567890123456789012345678"),
    par: () => RAY,
    base: () => n(0),
    wards: () => n(0),
    info: () => ["ETH-A", "ETH", n(1), n(18), A(4), A(5), A(6), A(7)],
    stopped: () => n(0),
    ilks: (c) => {
      const outputs = c.abi.find((f) => f.name === "ilks").outputs;
      if (c.args[0] !== ilk) return unread(c);
      switch (outputs.length) {
        case 5:
          return outputs[0].name === "Art"
            ? [
                n("234567890123456789012345678"),
                n("1123456789012345678901234567"),
                n("1761101243524321809608333333333"),
                n("400000000000000000000000000000000000000000000000000000"),
                n("7500000000000000000000000000000000000000000000000"),
              ]
            : [n("500000000000000000000000000000000000000000000000000000"), n(1), 0, 0, 0];
        case 2:
          return outputs[0].name === "pip" ? [A(8), (n(3) * RAY) / n(2)] : [n("1000000001243680656318820312"), n(0)];
        case 4:
          return [A(7), n("1130000000000000000"), n(0), n(0)];
      }
      return unread(c);
    },
  };
  stub((c) => (reads[c.functionName] ?? unread)(c));
  const { loadMakerSystemFromChain } = await import("@/lib/sources/chain/makerdao-system");
  const { MakerSystemView } = await import("@/components/protocol/makerdao/makerdao-system-view");
  add("makerdao", await loadMakerSystemFromChain(), (data) => h(MakerSystemView, { data }));
}
{
  const { settleBranch } = await import("@/lib/sources/chain/liquity-fork-settle");
  const { LiquityForkBranchesView } = await import("@/components/protocol/liquity-fork/liquity-fork-branches-view");
  const { LIQUITY_FAMILY_TERMS } = await import("@/lib/liquity/ltv");
  const learnMore = { terms: LIQUITY_FAMILY_TERMS.ebisu, protocolName: "Ebisu", stablecoin: "ebUSD" };
  const b = { key: "susde", symbol: "sUSDe", decimals: 18, mcr: 1.15, ccr: 1.2, scr: 1.1, troveManager: A(1) };
  const branch = settleBranch(
    b,
    {
      fetched: [n("1218500000000000001"), false],
      lastGood: null,
      branchDebtRaw: n("1234567890123450000123"),
      branchCollRaw: n("2000000000000000000001"),
      idsCount: n(1),
      listSize: n(1),
      listed: [n(7)],
      allIds: [n(7)],
      dataOf: () => ({
        entireDebt: n("1234567890123450000123"),
        entireColl: n("2000000000000000000001"),
        annualInterestRate: n("41000000000000001"),
      }),
      statusOf: () => 1,
      lastZombieId: n(0),
    },
    100,
  );
  const data = {
    protocol: "ebisu",
    debtSymbol: "ebUSD",
    blockNumber: 26_000_000,
    branches: [branch],
    totalDebt: branch.branchDebt,
    totalCollUsd: branch.branchCollUsd,
    chainStale: false,
  };
  add("ebisu", data, (d) =>
    h(LiquityForkBranchesView, { data: d, protocolName: "Ebisu", basePath: "/ethereum/ebisu", learnMore }),
  );
}
{
  const X96 = n(2) ** n(96);
  const node = (n("1234567890123456789012345") << n(128)) | n("987654321098765432109");
  const reads = {
    getTopTick: () => 5,
    getNextPositionId: () => 1201,
    getNextTreeNodeId: () => 301,
    getDebtAndCollateralIndex: () => [X96, X96],
    getDebtAndCollateralShares: () => [n("1234567890123456789012345"), n("1987654321098765432109")],
    getTotalRawCollaterals: () => n("1987654321098765432109"),
    getTotalRawDebts: () => n("1234567890123456789012345"),
    getDebtRatioRange: () => [n(0), n("780000000000000000")],
    getRebalanceRatios: () => [n("880000000000000000"), n(25_000_000)],
    getLiquidateRatios: () => [n("950000000000000000"), n(40_000_000)],
    getMaxRedeemRatioPerTick: () => n(200_000_000),
    isBorrowPaused: () => false,
    isRedeemPaused: () => false,
    priceOracle: () => A(1),
    configuration: () => A(2),
    borrowRateSnapshot: () => [n(0), n(0), n(1_797_000_000)],
    getPoolInfo: () => [
      n("50000000000000000000001"),
      n("1987654321098765432109"),
      n(0),
      n("90000000000000000000000001"),
      n("1234567890123456789012345"),
    ],
    getPrice: () => [n("2641651865286482714"), n("2640651865286482714001"), n("2642651865286482714002")],
    getLongPoolFundingRatio: () => n("41234567890123456"),
    getPoolFeeRatio: () => [n(0), n(0), n(5_000_000), n(2_000_000)],
    isRedeemAllowed: () => false,
    tickBitmap: (c) => (c.args[0] === 0 ? n(32) : n(0)),
    tickData: () => 1,
    tickTreeData: () => [`0x${"0".repeat(64)}`, `0x${node.toString(16).padStart(64, "0")}`],
  };
  stub((c) => (reads[c.functionName] ?? unread)(c));
  const { loadFxSystemFromChain } = await import("@/lib/sources/chain/fx-system");
  const { FxPoolPage } = await import("@/lib/fx/product");
  add("fx", await loadFxSystemFromChain(), (data) => h(FxPoolPage, { data, pool: "wsteth" }));
}
console.log(JSON.stringify(out));
