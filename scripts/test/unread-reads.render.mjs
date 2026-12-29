// Run by scripts/test/unread-reads.test.mjs through tsx: loaders over a client
// some of whose calls fail, and over one that answers those calls with zero.
// Prints each figure the calls feed, the page's receipts and its text.
import { A, h, markup, n, receipts, stub } from "./market-loaders.mjs";

const { FrankencoinSystemView } = await import("@/components/protocol/frankencoin/frankencoin-system-view");
const { loadFrankencoinSystemFromChain } = await import("@/lib/sources/chain/frankencoin-system");
const { fromCompoundV2, fromMoonwell } = await import("@/lib/comptroller/markets");
const { loadCompoundV2Markets } = await import("@/lib/sources/chain/compound-v2-markets");
const { loadMoonwellMarkets } = await import("@/lib/sources/chain/moonwell-market-state");
const { ComptrollerMarketPage, ComptrollerMarketsPage } = await import("@/lib/comptroller/product");
const { loadDolomiteMarkets } = await import("@/lib/sources/chain/dolomite-markets");
const { DolomiteMarketsPage } = await import("@/lib/dolomite/product");
const { MAPLE_POOLS } = await import("@/lib/maple/asset-catalog");
const { resolveMaplePoolState } = await import("@/lib/sources/chain/maple-pool-state");
const { mapleExitAssets, maplePoolDigits } = await import("@/lib/maple/exit-value");
const { MaplePoolsView } = await import("@/components/protocol/maple/maple-pools-view");
const { hubsOf, pricedSum, settleHead, storedFromHubs } = await import("@/lib/aave-v4/markets");
const { ReserveDeficitBody } = await import("@/components/shared/aave-reserve-deficit");

const failed = () => {
  throw new Error("no answer");
};
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
const page = (node) => ({ receipts: receipts(node), text: markup(node).replace(/<[^>]*>/g, " ") });
const out = {};
/** `calls` failed, answered with zero, then with an integer no number holds. */
const both = async (family, named, calls, read, zero = n(0), value = n("1234567890123456789012")) => {
  out[family] = {};
  for (const [k, answer] of [
    ["failed", failed],
    ["zero", zero],
    ["value", value],
  ]) {
    stub({ ...named, ...Object.fromEntries(calls.map((c) => [c, answer])) });
    out[family][k] = await read();
  }
};

const comptroller = { getAllMarkets: [A(1)], underlying: A(12), exchangeRateStored: n("212345678901234567890123456") };
const SIZES = ["supplied", "borrowed", "cash", "reserves"];
for (const [family, load] of [
  ["compoundV2", async () => fromCompoundV2(await loadCompoundV2Markets())],
  ["moonwell", async () => fromMoonwell(await loadMoonwellMarkets(), "moonwell")],
])
  await both(family, comptroller, ["totalSupply", "totalBorrows", "getCash", "totalReserves"], async () => {
    const read = await load();
    const [m] = read.markets;
    return {
      figures: pick(m, SIZES),
      digits: pick(m.exact, SIZES),
      pages: [page(h(ComptrollerMarketsPage, { read })), page(h(ComptrollerMarketPage, { read, asset: m.key }))],
    };
  });

await both(
  "dolomite",
  { getNumMarkets: n(1), getMarketTokenAddress: A(12) },
  ["getMarketTotalPar"],
  async () => {
    const data = await loadDolomiteMarkets();
    const sides = ["totalSupplyUnderlying", "totalBorrowUnderlying"];
    return {
      figures: { ...pick(data.markets[0], sides), ...pick(data.summary, ["totalSuppliedUsd", "totalBorrowedUsd"]) },
      digits: pick(data.markets[0].exact, sides),
      pages: [page(h(DolomiteMarketsPage, { data }))],
    };
  },
  { borrow: n(0), supply: n(0) },
  { borrow: n(1), supply: n(1) },
);

const maple = {
  strategyListLength: n(2),
  strategyList: (c) => MAPLE_POOLS[0][c.args[0] === n(0) ? "fixedTermLoanManager" : "openTermLoanManager"],
  assetsUnderManagement: n("300000000000001"),
  totalAssets: n("1000000000000007"),
  totalSupply: n("900000000000011"),
  totalShares: n("12345678901"),
  unrealizedLosses: n("23456789"),
  balanceOf: n("200000000000003"),
  convertToAssets: n("1111111"),
  convertToExitAssets: n("1099999"),
};
const POOL = ["totalAssets", "totalSupply", "unrealizedLosses", "cash", "queueShares"];
const LEGS = ["fixedTermAum", "openTermAum", "loansAum", "strategiesAum"];
const pool = (keys) => async () => {
  const pools = [...(await resolveMaplePoolState()).values()];
  return {
    figures: pick(pools[0], keys),
    digits: pick(maplePoolDigits(pools[0]), keys),
    queue: mapleExitAssets(pools[0].raw.queueShares, pools[0]),
    million: mapleExitAssets(n(10) ** n(12), pools[0]),
    pages: [page(h(MaplePoolsView, { pools: pools.slice(0, 1) }))],
  };
};
await both("maple", maple, ["totalAssets", "totalSupply", "unrealizedLosses", "balanceOf", "totalShares"], pool(POOL));
await both("mapleList", maple, ["strategyListLength"], pool(LEGS), n(0), n(2));
stub({
  ...maple,
  assetsUnderManagement: (c) => (c.address === MAPLE_POOLS[0].openTermLoanManager ? failed() : n("300000000000001")),
});
out.mapleLeg = await pool(LEGS)();

await both("frankencoin", { rate: A(2) }, ["balanceOf", "price"], async () => {
  const data = await loadFrankencoinSystemFromChain();
  const keys = ["reserveBalance", "fpsPrice"];
  const book = { total: 0, open: 0, bookStale: true, openMintedZchf: 0 };
  return {
    figures: pick(data, keys),
    digits: pick(data.exact, keys),
    pages: [page(h(FrankencoinSystemView, { data, book }))],
  };
});

out.aaveV4 = {};
for (const [k, raw] of [
  ["failed", null],
  ["zero", "0"],
]) {
  const f = settleHead({
    chainId: 1,
    blockNumber: 1,
    blockTime: 1,
    readAt: "",
    provider: "",
    spoke: { address: A(1), oracle: A(2), liquidationConfig: null },
    reserve: { reserveId: 1, underlying: A(3), hub: A(4), assetId: 1, decimals: 18, price: "1", priceDecimals: "8" },
    hub: {
      added: raw,
      owedDrawn: raw,
      owedPremium: raw,
      totalOwed: raw,
      liquidity: raw,
      deficitRay: raw,
      config: null,
    },
    spokeLine: { added: raw, totalOwed: raw, deficitRay: raw, config: null },
  });
  const line = { hub: "core", spokeName: "S", symbol: "TKN", underlying: A(3), decimals: 18, liquidityFeeBps: 0 };
  const stored = storedFromHubs({
    lines: [
      { ...line, spoke: "a", addedAssets: raw, totalOwed: raw },
      { ...line, spoke: "b", addedAssets: "1000000000000000001", totalOwed: "1" },
    ],
    positionCounts: {},
  });
  const [asset] = hubsOf(stored)[0].assets;
  const keys = [
    "spokeSupplied",
    "spokeBorrowed",
    "hubSupplied",
    "hubBorrowed",
    "liquidity",
    "available",
    "hubDeficit",
    "spokeDeficit",
  ];
  const sums = ["supplied", "borrowed", "liquidity"];
  out.aaveV4[k] = {
    figures: pick(f, keys),
    digits: pick(f.exact, ["spokeSupplied", "hubSupplied"]),
    hub: pick(asset, sums),
    hubDigits: pick(asset.exact, sums),
    usd: pricedSum(
      stored.lines.map((l) => ({ underlying: l.underlying, symbol: l.symbol, tokens: l.supplied })),
      () => ({ usd: 2, via: "oracle", source: "reserve" }),
    ).usd,
  };
}

const deficit = (decimals, writtenOff, outstandingRaw, outstanding = 3.25) => {
  const token = { address: A(3), symbol: "TKN", decimals };
  const d = {
    market: "aave-v3",
    chainId: 1,
    pool: A(4),
    asset: token,
    source: "",
    wholeFrom: 1,
    units: "raw",
    totals: { count: 1, writtenOff },
    rows: [
      {
        user: A(5),
        writtenOff: { raw: writtenOff, decimals },
        block: 1,
        timestamp: 1_790_000_000,
        txHash: `0x${"ab".repeat(32)}`,
        logIndex: 1,
        pool: A(4),
        liquidation: null,
      },
    ],
  };
  const info = { kind: "chain", summary: "The deficit." };
  const head = {
    symbol: "TKN",
    address: A(3),
    priceUsd: null,
    outstanding,
    outstandingRaw,
    block: 1,
    outstandingProv: info,
  };
  return page(
    h(ReserveDeficitBody, {
      d,
      head,
      ex: { name: "Etherscan", tx: (x) => x, address: (x) => x, block: (x) => String(x) },
      positionHref: () => "/",
      heldFrom: null,
    }),
  );
};
out.deficit = {
  read: deficit(18, "5210987654321098767", "3250000000000000001"),
  noDecimals: deficit(null, "5210987654321098767", null),
  zero: deficit(18, "0", null),
  failed: deficit(18, "5210987654321098767", null, null),
  covered: deficit(18, "5210987654321098767", "0", 0),
};

// Aave V4's curve and liquidation terms, whole and with one value unread.
{
  const { settleHead } = await import("@/lib/aave-v4/markets");
  const head = (curve, terms, fee) =>
    settleHead({
      chainId: 1,
      blockNumber: 1,
      blockTime: 1,
      readAt: "",
      provider: "",
      spoke: { address: A(1), oracle: A(2), liquidationConfig: terms },
      reserve: { reserveId: 1, underlying: A(3), hub: A(4), assetId: 1, decimals: 18, price: "1", priceDecimals: "8" },
      hub: {
        added: "2",
        owedDrawn: "1",
        owedPremium: "0",
        totalOwed: "1",
        liquidity: "1",
        drawnRateRay: "1",
        config: { liquidityFee: fee },
        interestRateData: curve,
      },
      spokeLine: { added: "2", totalOwed: "1", config: null },
    });
  const curve = {
    optimalUsageRatio: "9000",
    baseDrawnRate: "0",
    rateGrowthBeforeOptimal: "400",
    rateGrowthAfterOptimal: "6000",
  };
  const terms = {
    targetHealthFactor: "1050000000000000000",
    healthFactorForMaxBonus: "0",
    liquidationBonusFactor: "0",
  };
  out.v4Terms = Object.fromEntries(
    Object.entries({
      read: head(curve, terms, "1000"),
      failed: head({ ...curve, rateGrowthBeforeOptimal: null }, { ...terms, targetHealthFactor: null }, null),
    }).map(([k, f]) => [k, { curve: f.curve, liquidation: f.liquidation, supply: f.supplyApr }]),
  );
}
// The price of a market the pages leave out of their dollar totals.
const { loadAaveMarketOverview } = await import("@/lib/sources/chain/aave-market-overview");
out.noPrice = {};
const reason = (m) => [m.priceUsd, m.noPrice ?? null];
for (const [k, answer] of [
  ["failed", failed],
  ["zero", n(0)],
  ["priced", n(10) ** n(18)],
])
  out.noPrice[k] = await (async () => {
    const got = {};
    for (const [family, load] of [
      ["compoundV2", async () => fromCompoundV2(await loadCompoundV2Markets()).markets[0]],
      ["moonwell", async () => fromMoonwell(await loadMoonwellMarkets(), "moonwell").markets[0]],
    ]) {
      stub({ ...comptroller, getUnderlyingPrice: answer });
      got[family] = reason(await load());
    }
    stub({
      getNumMarkets: n(1),
      getMarketTokenAddress: A(12),
      getMarketPrice: typeof answer === "function" ? answer : { value: answer },
    });
    got.dolomite = reason((await loadDolomiteMarkets()).markets[0]);
    stub({ getReservesList: [A(12)], getAssetPrice: answer });
    got.aave = reason((await loadAaveMarketOverview({ pool: A(3), oracle: A(4) })).reserves[0]);
    return got;
  })();

process.stdout.write(`${JSON.stringify(out)}\n`, () => process.exit(0));
