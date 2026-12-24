// Run by scripts/test/market-digits.test.mjs through tsx: each market loader
// over a client that answers every call from its ABI, with integers no number
// holds. Prints, per loader, each digit string beside the number of the same
// name, and what the page's receipts state with the digits and without them.
import { A, bare, digits, h, n, receipts, stub } from "./market-loaders.mjs";

const { LLAMALEND_ADDRESSES } = await import("@/lib/llamalend/asset-catalog");
const { MAPLE_POOLS } = await import("@/lib/maple/asset-catalog");

const out = {};
const run = async (family, named, load, draw) => {
  stub(named);
  const answer = await load();
  out[family] = { digits: digits(answer) };
  // A page that reads in the browser is drawn there, from this answer
  // (market-receipts.test.mjs).
  if (!draw) return void (out[family].answer = answer);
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
      // LTV, liquidation threshold, decimals, borrowing on, reserve factor, borrow cap, supply cap.
      configuration: [
        [8000, 0],
        [8250, 16],
        [18, 48],
        [1, 58],
        [1000, 64],
        [10_000, 80],
        [20_000, 116],
      ].reduce((word, [v, bit]) => word | (n(v) << n(bit)), n(0)),
      aTokenAddress: A(21),
      variableDebtTokenAddress: A(22),
      totalSupply: (c) => n(c.address === A(21) ? "12345678901234567890123" : "7654321098765432109876"),
      getVirtualUnderlyingBalance: n("4691357802469135780247"),
      getReserveDeficit: n("3210987654321098765"),
      currentLiquidityRate: n("21234567890123456789012345"),
      currentVariableBorrowRate: n("34567890123456789012345678"),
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
    {
      strategyListLength: n(2),
      strategyList: (c) => MAPLE_POOLS[0][c.args[0] === n(0) ? "fixedTermLoanManager" : "openTermLoanManager"],
      assetsUnderManagement: (c) =>
        n(c.address === MAPLE_POOLS[0].fixedTermLoanManager ? "300000000000001" : "500000000000003"),
      totalAssets: n("1000000000000007"),
      totalSupply: n("900000000000011"),
      totalShares: n("12345678901"),
      unrealizedLosses: n("23456789"),
      balanceOf: n("200000000000003"),
      convertToAssets: n("1111111"),
      convertToExitAssets: n("1099999"),
    },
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
