// Run by scripts/test/aave-v4-two-hubs.test.mjs through tsx: one spoke
// account's chain read laid over its event-derived rows.
const { patchReservesWithChain } = await import("../../lib/aave-v4/apply-chain-truth.ts");
const { calculateAaveV4Position } = await import("../../lib/aave-v4/utils/position-calculation.ts");

const WSTETH = { symbol: "wstETH", address: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0", decimals: 18 };
const USDC = { symbol: "USDC", address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", decimals: 6 };
const none = { supplyBalanceRaw: "0", debtBalanceRaw: "0", isCollateral: false, hasBorrow: false };
const supply = (whole, lt) => ({
  ...WSTETH,
  ...none,
  lt,
  isCollateral: true,
  supplyBalanceRaw: `${whole}${"0".repeat(18)}`,
});
const debt = (whole) => ({ ...USDC, ...none, lt: 0.78, hasBorrow: true, debtBalanceRaw: `${whole}${"0".repeat(6)}` });

const event = (symbol, supplied, borrowed) => ({
  symbol,
  supplied,
  withdrawn: 0,
  borrowed,
  repaid: 0,
  liquidatedDebt: 0,
  liquidatedCollateral: 0,
  currentSupplied: supplied,
  currentBorrowed: borrowed,
});
const rows = (reserves, events) =>
  patchReservesWithChain(events, { reserves }).map((r) => [r.symbol, r.currentSupplied, r.currentBorrowed, r.lt]);
const twoHubs = [supply(6, 0.81), supply(4, 0.845), debt(10000), debt(5000)];

const leg = (r, amount, price) => ({ symbol: r.symbol, address: r.address, amount, price });
const calc = (price) =>
  calculateAaveV4Position({
    supplies: [
      { ...leg(WSTETH, 6, price), lt: 0.81, collateralEnabled: true },
      { ...leg(WSTETH, 4, price), lt: 0.845, collateralEnabled: true },
    ],
    debts: [leg(USDC, 10000, 1), leg(USDC, 5000, 1)],
  });
const prices = calc(3000).assetLiqPrices.map((a) => a.liqPrice);

process.stdout.write(
  JSON.stringify({
    known: rows(twoHubs, [event("wstETH", 10, 0), event("USDC", 0, 15000)]),
    unlisted: rows(twoHubs, []),
    oneHub: rows([supply(6, 0.81), debt(10000)], [event("wstETH", 6, 0), event("USDC", 0, 10000)]),
    prices,
    healthAtPrice: calc(prices[0]).healthFactor,
  }),
);
