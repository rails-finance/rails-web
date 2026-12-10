// A USDp market in defensive mode, and one open CDP on it at about 130% ICR
// (ui-jobs 1024). Shared by polaris-defensive.render.mjs (the card, the
// listing row, the explanation and the markets view, rendered on the server)
// and polaris-defensive.test.mjs. Plain data: nothing here imports through `@/`.
//
// The contract facts the fixture stands on (rails-ops TO-DO-polaris-scoping.md
// §5, "Modes, per market"): MCR 1.15 is the liquidation line in every mode;
// DEFENSIVE_MODE_MCR 1.50 gates opens only; defensive mode is on below a
// reserve-to-debt ratio of 1.10. A CDP at 1.30 sits between the two lines, so
// a floor that read 150% would call it liquidatable.

const OWNER = "0x00000000000000000000000000000000000a11ce";
const BLOCK = 11_600_000;
const TS = 1_765_300_000;

/** The board's prices: pETH at 2,600 USDp (curve 0.8 × ETH/USD 3,250). */
const PRICE = {
  pethInDebt: 2600,
  pethInDebtRaw: "2600000000000000000000",
  ethInDebt: 3250,
  curve: 0.8,
  curveRaw: "800000000000000000",
  ethUsd: 3250,
  ethUsdRaw: "3250000000000000000000",
  xauUsd: null,
  ethState: null,
  xauState: null,
  pethUsd: 2600,
};

/** The market's mode and ratios as the cdpManager states them. */
const MODE = {
  defensiveMode: true,
  reserveToDebtRatio: 1.04,
  mcr: 1.15,
  defensiveMcr: 1.5,
};

/** The CDP: 5 pETH against 10,000 USDp, so ICR = 5 × 2,600 ÷ 10,000 = 1.30. */
const COLL = 5;
const DEBT = 10_000;
export const DEFENSIVE_ICR = (COLL * PRICE.pethInDebt) / DEBT;

/** The head read of the CDP (PolarisChainResponse). */
export const DEFENSIVE_CHAIN = {
  market: "usdp",
  cdpId: "41",
  blockNumber: BLOCK,
  blockTimestamp: TS,
  owner: OWNER,
  isOpen: true,
  recordedColl: COLL,
  recordedCollRaw: "5000000000000000000",
  recordedDebt: DEBT,
  recordedDebtRaw: "10000000000000000000000",
  entireColl: COLL,
  entireCollRaw: "5000000000000000000",
  entireDebt: DEBT,
  entireDebtRaw: "10000000000000000000000",
  accruedInterest: 0,
  accruedInterestRaw: "0",
  accruedStables: 0,
  accruedStablesRaw: "0",
  bcTokenGain: 0,
  bcTokenGainRaw: "0",
  mintRedeemCollChange: 0,
  mintRedeemCollChangeRaw: "0",
  mintRedeemDebtChange: 0,
  mintRedeemDebtChangeRaw: "0",
  icr: DEFENSIVE_ICR,
  icrRaw: "1300000000000000000",
  gasCompDeposit: 0.0375,
  lastTouchTime: TS - 3600,
  interestRate: 0.06,
  primaryRate: 0.04,
  secondaryRate: 0.02,
  ...MODE,
  price: PRICE,
  chainStale: false,
};

/** The same CDP as the listing's index row (PolarisPositionSummary). */
export const DEFENSIVE_SUMMARY = {
  market: "usdp",
  stableSymbol: "USDp",
  cdpId: "41",
  owner: OWNER,
  ownerAtOpen: OWNER,
  status: "open",
  liquidated: false,
  coll: COLL,
  collRaw: "5000000000000000000",
  debt: DEBT,
  debtRaw: "10000000000000000000000",
  peakColl: COLL,
  peakDebt: DEBT,
  sumAccruedInterest: 0,
  sumStableGain: 0,
  sumBcTokenGain: 0,
  firstBlock: BLOCK - 1000,
  firstTs: TS - 86_400,
  firstTxHash: "0x" + "41".repeat(32),
  lastBlock: BLOCK - 300,
  lastTs: TS - 3600,
  lastTxHash: "0x" + "42".repeat(32),
  eventCount: 2,
  txCount: 2,
  transferCount: 0,
  liqCount: 0,
  lastPrimaryRate: 0.04,
};

/** The market board (PolarisMarketsChainResponse), USDp in defensive mode
 *  and GOLDp in normal mode. */
export const DEFENSIVE_BOARD = {
  blockNumber: BLOCK,
  chainStale: false,
  markets: [
    {
      market: "usdp",
      totalColl: 400,
      totalCollRaw: "400000000000000000000",
      totalDebt: 900_000,
      totalDebtRaw: "900000000000000000000000",
      interestRate: 0.06,
      primaryRate: 0.04,
      secondaryRate: 0.02,
      ...MODE,
      spDeposits: 120_000,
      spDepositsRaw: "120000000000000000000000",
      spP: "1" + "0".repeat(36),
      price: PRICE,
    },
    {
      market: "goldp",
      totalColl: 50,
      totalCollRaw: "50000000000000000000",
      totalDebt: 20,
      totalDebtRaw: "20000000000000000000",
      interestRate: 0.03,
      primaryRate: 0.02,
      secondaryRate: 0.01,
      defensiveMode: false,
      reserveToDebtRatio: 1.6,
      mcr: 1.15,
      defensiveMcr: 1.5,
      spDeposits: 5,
      spDepositsRaw: "5000000000000000000",
      spP: "1" + "0".repeat(36),
      price: { ...PRICE, pethInDebt: 0.68, pethInDebtRaw: "680000000000000000", xauUsd: 3820 },
    },
  ],
};

/** The index's market book, both markets (PolarisBook). */
export const DEFENSIVE_BOOK = {
  bookStale: false,
  deployment: null,
  markets: ["usdp", "goldp"].map((market) => ({
    market,
    openCount: 3,
    closedCount: 1,
    liquidatedCount: 0,
    openColl: 10,
    openDebt: 1000,
    lastPrimaryRate: 0.04,
    lastEventBlock: BLOCK - 300,
    lastScannedBlock: BLOCK,
  })),
};
