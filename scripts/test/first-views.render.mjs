// Run by scripts/test/first-views.test.mjs through tsx: the position
// overviews built on the shared first view from each family's card,
// drawn to static markup in their states with live reads blocked. The views
// take the listing summary's shape (`SparkPositionView`) and the live read's
// (`SparkPositionChainResponse`). Prints each state's text and markup.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs).
const require = createRequire(import.meta.url);
/** Every element made, for the receipts its props hold. */
let drawn = [];
const runtime = require("react/jsx-runtime");
for (const k of ["jsx", "jsxs"]) {
  const make = runtime[k];
  runtime[k] = (...args) => {
    const el = make(...args);
    drawn.push(el);
    return el;
  };
}
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { SparkFirstView } = await import("@/components/protocol/spark/spark-first-view");
const { useSparkCardSlots } = await import("@/components/protocol/spark/spark-position-card");
const { FirstView } = await import("@/components/shared/first-view/first-view");
const { positionSegments } = await import("@/lib/shared/position-name");
const { MorphoFirstView, MorphoSupplyFirstView } = await import("@/components/protocol/morpho/morpho-first-view");
const { AaveV3FirstView } = await import("@/components/protocol/aave-v3/aave-v3-first-view");
const { positionText } = await import("@/lib/spark/event-templates");
const { sparkLives } = await import("@/lib/spark/lives");
const { MakerdaoFirstView } = await import("@/components/protocol/makerdao/makerdao-first-view");
const { makerVaultCardSlots, mergeView: makerMergeView } = await import(
  "@/components/protocol/makerdao/makerdao-vault-card"
);
const { makerVaultNotice } = await import("@/components/protocol/makerdao/makerdao-vault-lines");
const { MakerLedgerProvider } = await import("@/components/protocol/makerdao/makerdao-ledger");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { LedgerCell } = await import("@/components/shared/event-ledger");
const { replayMaker } = await import("@/lib/makerdao/flows");
const { firstViewFromCard } = await import("@/components/shared/first-view/slots");
const { useAaveV3CardSlots } = await import("@/components/protocol/aave-v3/aave-v3-position-card");
const { aaveFamilyFirstViewSlots } = await import("@/components/protocol/aave-family/aave-family-first-view");
const { aaveFamilyFirstViewWords } = await import("@/lib/aave-family/first-view-words");
const { CompoundFirstView } = await import("@/components/protocol/compound/compound-first-view");
const { useCompoundCardSlots } = await import("@/components/protocol/compound/compound-position-card");
const { rehydrateChainTimelineWire } = await import("@/lib/shared/timeline-wire");
const { isCompoundEvent } = await import("@/lib/shared/types/event-shape");
const { marketOf } = await import("@/lib/compound/asset-catalog");
const { compoundFlowEvents, compoundFlowReplay } = await import("@/lib/compound/flows");
const { COMPOUND_ARBITRUM_DEPLOYMENT } = await import("@/lib/compound-arbitrum/asset-catalog");
const { compoundRiskSlots, compoundRateRow } = await import("@/components/protocol/compound/compound-risk-slot");
const { compoundV2RiskHead, compoundV2LineRows } = await import(
  "@/components/protocol/compound-v2/compound-v2-risk-slot"
);
const { CompoundV2FirstView } = await import("@/components/protocol/compound-v2/compound-v2-first-view");
const { compoundV2FlowRows, compoundV2RowPrices } = await import("@/lib/compound-v2/flows");
const { ctokenFlowReplay, ctokenFlowTimeline } = await import("@/lib/shared/ctoken-flows");
const { MoonwellFirstView } = await import("@/components/protocol/moonwell/moonwell-first-view");
const { moonwellFlowRows } = await import("@/lib/moonwell/flows");
const { MOONWELL_MARKET_BY_KEY } = await import("@/lib/moonwell/asset-catalog");
const { ctokenEndedInLiquidation, ctokenLife, ctokenLives } = await import("@/lib/shared/ctoken-life");
const { MorphoLedgerProvider } = await import("@/components/protocol/morpho/morpho-ledger");
const { PolarisDeploymentProvider } = await import("@/components/protocol/polaris/polaris-deployment");
const { PolarisFirstView } = await import("@/components/protocol/polaris/polaris-first-view");
const { PolarisPositionNotice } = await import("@/components/protocol/polaris/polaris-position-notice");
const { mergeChainAndSummary, viewFromChain, viewFromSummary } = await import(
  "@/components/protocol/polaris/polaris-position-card"
);
const { POLARIS_2026_08 } = await import("@/lib/polaris/deployments");
const { polarisLifetime } = await import("@/lib/polaris/economics");
const { readPolarisPageFixture } = await import("@/lib/polaris/position-page-fixture");
const { buildPolarisTimeline } = await import("@/lib/sources/api/polaris-timeline");
const { polarisSummaryFromEvents } = await import("@/lib/polaris/summary-from-events");
const h = React.createElement;

// A cToken replay of hand-set rows: each [ts, block, kind, supply, debt].
const ctRows = (rows) => ({
  replayed: rows.map(([ts, block, kind, supply, debt], i) => ({
    ev: { id: `r${i}`, ts, block, tx: `0x${block}${kind}`, kind, market: "usdc", debtAfter: debt > 0 ? debt : null },
    price: 1,
    supply,
    debt,
    legs: kind === "liquidation" ? [{ bucket: "seized", amount: 10 }] : [],
  })),
});
const ctLife = (rows) => ctokenLife({ read: "done", replay: ctRows(rows) });

const draw = (el) => {
  const html = renderToStaticMarkup(el);
  const text = html
    // A sign that follows a number's markup directly stands against it.
    .replace(/(?:<[^>]+>)+%/g, "%")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return { text, html };
};

/** The receipts of the debt's figures that `render` draws. */
const debtReceipts = (render) => {
  drawn = [];
  render();
  return drawn
    .flatMap(({ props }) => (props?.info?.summary && !props.labelTip ? [props.info] : []))
    .filter(({ summary }) => /^(Borrowed|USDC debt|DAI debt)/.test(summary))
    .map(({ summary, via, source, inputs }) => ({ summary, via, block: source?.block ?? null, inputs }));
};

const T0 = 1_769_000_000;
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const DAI = "0x6b175474e89094c44da98b954eedeac495271d0f";
const WSTETH = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const reserve = (symbol, address, decimals, amount) => ({
  symbol,
  address,
  decimals,
  amount,
  amountRaw: BigInt(Math.round(amount * 1e6)).toString() + "0".repeat(decimals - 6),
  balanceSource: "reduced",
});

function sparkView(o = {}) {
  return {
    wallet: "0x0000000000000000000000000000000000000003",
    status: "open",
    supplies: [reserve("WETH", WETH, 18, 10)],
    borrows: [reserve("DAI", DAI, 18, 12000)],
    peakSupplies: [reserve("WETH", WETH, 18, 12)],
    peakBorrows: [reserve("DAI", DAI, 18, 15000)],
    liquidationCount: 0,
    txCount: 5,
    lastActivityAt: T0,
    priceByAddress: { [WETH]: 3000, [DAI]: 1, [USDC]: 1 },
    healthFactor: 2.06,
    chainHfStale: false,
    ...o,
  };
}

const sparkChain = {
  wallet: "0x0000000000000000000000000000000000000003",
  pool: "0xc13e21b648a5ee794902342038ff3adab66be987",
  blockNumber: 24_400_000,
  healthFactor: 2.06,
  avgLiquidationThreshold: 0.825,
  ltv: 0.8,
  totalCollateralUsd: 30000,
  totalDebtUsd: 12000,
  availableBorrowsUsd: 12000,
  supplyAssetCount: 1,
  debtAssetCount: 1,
  chainStale: false,
  reserves: [],
};

// The page's captions (lib/spark/economics.ts) carry the borrow APY.
const RATE = { borrowRate: { pct: 5.2, avg: false, symbol: "DAI" } };
const life = (from, to, o = {}) => ({
  from,
  to,
  opened: 1,
  liquidatedAt: null,
  endedByLiquidation: false,
  peaks: {},
  ...o,
});
const spark = (v, chain, last = null, more = {}) =>
  draw(
    h(SparkFirstView, {
      v,
      chain,
      life: last,
      captions: RATE,
      priceAssets: [{ symbol: "WETH", price: 3000 }],
      menu: null,
      ...more,
    }),
  );

// Two supplies, one with no price, while the Pool's total stands at the other's.
const SEVERAL_UNPRICED = {
  supplies: [reserve("WETH", WETH, 18, 10), reserve("wstETH", WSTETH, 18, 5)],
  priceByAddress: { [WETH]: 3000, [DAI]: 1 },
};
const NO_COLLATERAL = { supplies: [], borrows: [reserve("DAI", DAI, 18, 6.86)], healthFactor: 0 };
const POOL_NO_COLLATERAL = {
  totalCollateralUsd: 0,
  totalDebtUsd: 6.86,
  availableBorrowsUsd: 0,
  healthFactor: 0,
  avgLiquidationThreshold: 0,
  ltv: 0,
  reserves: [{ symbol: "DAI", address: DAI, isCollateral: false, supplyBalanceRaw: "0", debtBalanceRaw: "6860000" }],
};
const POOL_DUST_LEFT = {
  ...POOL_NO_COLLATERAL,
  reserves: [
    ...POOL_NO_COLLATERAL.reserves,
    { symbol: "WETH", address: WETH, isCollateral: true, supplyBalanceRaw: "1", debtBalanceRaw: "0" },
  ],
};
// The Pool holds collateral the index's rows do not list yet.
const POOL_AHEAD = {
  reserves: [
    { symbol: "WETH", address: WETH, isCollateral: true, supplyBalanceRaw: "1", debtBalanceRaw: "0" },
    { symbol: "DAI", address: DAI, isCollateral: false, supplyBalanceRaw: "0", debtBalanceRaw: "1" },
  ],
};
const POOL_NO_DEBT = { totalDebtUsd: 0, healthFactor: null };
const LATER = { indexBlock: 25_000_000, tailBlock: 25_000_100, tailAt: T0 };
const aaveOpen = (o, chain = sparkChain, notCollateral = undefined, history = undefined) =>
  draw(
    h(AaveV3FirstView, {
      card: {
        receipts: true,
        v: sparkView({ market: "core", ...o }),
        chain,
        notCollateral,
        surface: "detail",
        exports: null,
      },
      market: "core",
      chain,
      history,
      life: null,
      priceAssets: [{ symbol: "WETH", price: 3000 }],
      menu: null,
    }),
  );

// A closed Aave V3 account whose rows the index grouped: no lives, the first
// event's date alone.
const aaveClosed = (openedAt) =>
  draw(
    h(AaveV3FirstView, {
      card: {
        receipts: true,
        v: sparkView({ status: "closed", supplies: [], borrows: [], healthFactor: null, market: "core" }),
      },
      market: "core",
      chain: null,
      life: null,
      openedAt,
      priceAssets: [],
      menu: null,
    }),
  );

// An open Aave V3 account on the Core market, read from its Pool.
const aaveLive = () =>
  draw(
    h(AaveV3FirstView, {
      card: { receipts: true, v: sparkView({ market: "core" }) },
      market: "core",
      chain: { ...sparkChain, pool: "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2" },
      life: null,
      priceAssets: [{ symbol: "WETH", price: 3000 }],
      menu: null,
    }),
  );

// Morpho's wstETH / WETH market at its 94.5% LLTV.
const MARKET = "0xc54d7acf14de29e0e5527cabd7a576506870346a78a11a6762e2cca66322ec41";
function morphoView(o = {}) {
  return {
    positionId: `${MARKET}-0x0000000000000000000000000000000000000004`,
    marketId: MARKET,
    marketLabel: "wstETH / WETH",
    loanSymbol: "WETH",
    collateralSymbol: "wstETH",
    loanToken: WETH,
    collateralToken: WSTETH,
    isIdle: false,
    owner: "0x0000000000000000000000000000000000000004",
    status: "open",
    collateral: 20,
    borrowed: 18,
    peakCollateral: 25,
    peakBorrowed: 21,
    borrowSharesRaw: "18000000000000000000000000",
    currentDebt: { amount: 18.2, accruedAmount: 0.2, totalBorrowAssets: "1", totalBorrowShares: "1" },
    lltv: 0.945,
    eventCount: 4,
    txCount: 4,
    lastTs: T0,
    everLiquidated: false,
    badDebt: 0,
    ...o,
  };
}
const morphoLive = {
  positionId: `${MARKET}-0x0000000000000000000000000000000000000004`,
  marketId: MARKET,
  user: "0x0000000000000000000000000000000000000004",
  blockNumber: 24_400_000,
  timestamp: T0,
  loanToken: WETH,
  loanSymbol: "WETH",
  loanDecimals: 18,
  collateralToken: WSTETH,
  collateralSymbol: "wstETH",
  collateralDecimals: 18,
  oracle: "0x2a01eb9496094da03c4e364def50f5ad1280ad72",
  irm: "0x870ac11d48b15db9a138cf899d20f13f79ba00bc",
  lltv: 0.945,
  collateralRaw: "20000000000000000000",
  borrowSharesRaw: "18000000000000000000000000",
  supplySharesRaw: "0",
  totalBorrowAssetsRaw: "1",
  totalBorrowSharesRaw: "1",
  totalSupplyAssetsRaw: "1",
  totalSupplySharesRaw: "1",
  currentSupply: 0,
  sinceUpdate: 0,
  oraclePrice: 1.2,
  oracleFeeds: null,
  oraclePublishedAt: null,
  collateral: 20,
  collateralValue: 24,
  currentDebt: 18.2,
  maxBorrow: 22.68,
  ltv: 18.2 / 24,
  healthFactor: 22.68 / 18.2,
  healthy: true,
  utilization: 0.9,
  borrowApr: 0.04,
  supplyApr: 0.036,
  fee: 0,
  lif: 1.0168,
  chainStale: false,
};
const morphoLife = (o = {}) => ({
  from: T0 - 86400 * 45,
  to: T0,
  peakCollateral: 25,
  peakDebt: 21.4,
  seizures: 0,
  seizedAt: null,
  before: null,
  reopened: false,
  ...o,
});
const morphoSupplies = (ended, life = morphoLife(), events = []) =>
  draw(
    h(MorphoSupplyFirstView, {
      chain: {
        ...morphoLive,
        collateral: 0,
        currentDebt: 0,
        maxBorrow: 0,
        ltv: null,
        healthFactor: null,
        currentSupply: 5000,
      },
      ended: ended && { v: ended, past: { events, liquidationCount: life?.seizures, life } },
      priceAssets: [],
      menu: null,
    }),
  );
const morpho = (v, live, life = null, { events = [], liquidationCount, ...more } = {}) =>
  draw(
    h(MorphoFirstView, {
      v,
      live,
      past: { events, liquidationCount, life },
      priceAssets: [{ symbol: "WETH", price: 3000 }],
      menu: null,
      ...more,
    }),
  );
const { morphoLastLifeView, morphoViewFromLive } = await import("@/lib/morpho/overview-state");
const { morphoBorrowRateAndCostProv } = await import("@/lib/morpho/event-provenance");
const morphoRow = (eventType, i) => ({
  id: `mo-${i}`,
  timestamp: T0 + i,
  blockNumber: 24_000_000 + i,
  context: { protocol: "morpho", data: { eventType } },
});
const morphoNothing = {
  ...morphoLive,
  collateral: 0,
  collateralRaw: "0",
  collateralValue: 0,
  borrowSharesRaw: "0",
  currentDebt: 0,
  currentSupply: 0,
  maxBorrow: 0,
  ltv: null,
  healthFactor: null,
};
const morphoEnded = { collateral: 0, borrowed: 0, borrowSharesRaw: "0", currentDebt: null };

// A Maker ETH-A vault read live at a 150% minimum, with the ilk's Jug rho
// read, so its debt is taken at the rate Jug.drip would set at the block.
const MAKER_DRIP = {
  rateStored: "1099000000000000000000000000",
  base: "0",
  duty: "1000000001547125957863212448",
  rho: T0 - 86400 * 7,
  timestamp: T0,
  rate: "1100000000000000000000000000",
};
function makerView(o = {}) {
  return {
    cdpId: "31337",
    urn: "0x0000000000000000000000000000000000000005",
    ilk: "ETH-A",
    collateralSymbol: "ETH",
    owner: "0x0000000000000000000000000000000000000006",
    status: "open",
    ink: 10,
    art: 9000,
    rate: "1100000000000000000000000000",
    debtDai: 9900,
    drip: MAKER_DRIP,
    priceUsd: 3000,
    collateralUsd: 30000,
    peakInk: 12,
    peakDebtDai: 11000,
    eventCount: 5,
    txCount: 5,
    lastActivityAt: T0,
    everLiquidated: false,
    source: "chain",
    atBlock: 24_400_000,
    matRatio: 1.5,
    liquidationPriceUsd: 1485,
    stabilityFeeApr: 0.0525,
    dustDai: 7500,
    ...o,
  };
}
// Its closed life, through the page's replay: opened with 10 ETH and
// 9,000 DAI, 120 DAI of fee by the repayment, emptied; a withdrawal of
// nothing two weeks on is not part of the life.
const mrow = (i, ts, dink, debtChange, inkAfter, debtAfter, kind = "frob") => ({
  id: `mk-${i}`,
  ts,
  block: 24_000_000 + i,
  kind,
  dink,
  debtChange,
  inkAfter,
  debtAfter,
  rate: 1.1,
  stated: null,
  price: 3000,
  returned: false,
});
const MAKER_ROWS = [
  mrow(0, T0 - 86400 * 60, 10, 9000, 10, 9000),
  mrow(1, T0, -10, -9120, 0, 0),
  mrow(2, T0 + 86400 * 14, 0, 0, 0, 0),
];
const makerReplayed = replayMaker(MAKER_ROWS, {
  collSymbol: "ETH",
  debtSymbol: "DAI",
  now: T0 + 86400 * 20,
  live: null,
  daily: null,
});
const GRAB_TX = `0x${"ab".repeat(32)}`;
// Its auction: 9,100 DAI cleared at a 13% penalty, 2.5 ETH left over.
const auction = (o = {}) =>
  new Map([
    [
      GRAB_TX,
      {
        kind: "clipper",
        txHash: GRAB_TX,
        auctionId: "777",
        block: 24_000_001,
        penaltyDai: "1183",
        raisedDai: "10283",
        soldInk: "7.5",
        mat: 1.45,
        shortfallDai: "0",
        leftoverInk: "2.5",
        settled: true,
        ...o,
      },
    ],
  ]);
// Liquidated instead: a grab took the 10 ETH and cleared 9,100 DAI, 100 of
// it the fee since the opening.
const makerGrabbed = replayMaker(
  [mrow(0, T0 - 86400 * 60, 10, 9000, 10, 9000), { ...mrow(1, T0, -10, -9100, 0, 0, "grab"), tx: GRAB_TX }],
  { collSymbol: "ETH", debtSymbol: "DAI", now: T0 + 86400 * 20, live: null, daily: null },
);
const maker = (v, lifeRows = null, auctions = new Map(), ilkAt = new Map()) =>
  draw(
    h(MakerdaoFirstView, { v, lifeRows, auctions, ilkAt, priceAssets: [{ symbol: "ETH", price: 3000 }], menu: null }),
  );

// The wallet's card for that vault: the stored row at the Vat's rate as of
// the last drip (9,890.01 DAI), and after the head read, the read state.
const MAKER_STORED_ROW = {
  cdpId: "31337",
  urn: "0x0000000000000000000000000000000000000005",
  ilk: "ETH-A",
  collateralSymbol: "ETH",
  owner: "0x0000000000000000000000000000000000000006",
  status: "open",
  collateral: { amount: 10, valueUsd: 30000 },
  debt: { artRaw: "9000000000000000000000", dai: 9890.01 },
  ilkState: { rate: "1098890000000000000000000000", priceUsd: 3000 },
  peak: { collateral: 12, debtDai: 11000 },
  activity: { eventCount: 5, txCount: 5, lastEventAt: T0 },
  everLiquidated: false,
  lse: false,
};
// Its debt and ratio heads, with the debt's tip.
const makerWallet = (chain) => {
  const { heads } = makerVaultCardSlots({ v: makerMergeView(chain, MAKER_STORED_ROW), surface: "listing" });
  const pick = heads.filter((x) => x.id === "debt" || x.id === "collateral-ratio");
  return draw(h(React.Fragment, null, ...pick.flatMap((x) => [x.labelTip, x.value])));
};

// A LockStake urn at 118% on a 125% minimum: its price capped under the
// oracle's, 1,500 USDS of fee, its auctions off.
const makerUrn = makerView({
  cdpId: null,
  ilk: "LSEV2-SKY-A",
  collateralSymbol: "SKY",
  lse: true,
  priceCap: { capUsd: 0.05, oracleUsd: 0.0631 },
  debtDai: 25400,
  drawnDai: 23900,
  matRatio: 1.25,
  lockstake: {
    exitFee: 0.05,
    farm: "0x0000000000000000000000000000000000000007",
    voteDelegate: "0x0000000000000000000000000000000000000008",
  },
  auction: { stopped: 3 },
});
const makerEnded = makerView({
  status: "liquidated",
  ink: 0,
  art: 0,
  debtDai: 0,
  collateralUsd: 0,
  everLiquidated: true,
});
// How a vault ended, each through the page's replay.
const replayRows = (rows) =>
  replayMaker(rows, { collSymbol: "ETH", debtSymbol: "DAI", now: T0 + 86400 * 20, live: null, daily: null });
const ended = (status, rows, auctions) =>
  maker(
    { ...makerEnded, status, everLiquidated: status === "liquidated", lastActivityAt: T0 + 86400 * 14 },
    replayRows(rows),
    auctions,
  );
const OPENED = mrow(0, T0 - 86400 * 60, 10, 9000, 10, 9000);
const PART_GRAB = { ...mrow(1, T0 - 86400 * 30, -4, -9000, 6, 0, "grab"), tx: GRAB_TX };
// A card's Collateral cell with no flows model, by where its read stands.
const ledger = (read) =>
  draw(
    h(
      FlowFocusContext.Provider,
      { value: { store: { subscribe: () => () => {}, get: () => null }, model: null, events: [], read } },
      h(
        MakerLedgerProvider,
        { eventId: "x", eventTs: T0 },
        h(LedgerCell, { label: "Collateral", side: "collateral" }, "10 ETH"),
      ),
    ),
  );
// Liquidated, then filled again, on its second life's first two rows.
const FIRST_LIFE = [OPENED, { ...mrow(1, T0 - 86400 * 30, -10, -9000, 0, 0, "grab"), tx: GRAB_TX }];
const REOPENED = [...FIRST_LIFE, mrow(2, T0 - 86400 * 20, 5, 1000, 5, 1000)];
// Two liquidations of one life, 30 days and 1 day before T0.
const GRAB_TX_2 = `0x${"cd".repeat(32)}`;
const SEIZED_TWICE = [OPENED, PART_GRAB, { ...mrow(2, T0 - 86400, -6, -500, 0, 0, "grab"), tx: GRAB_TX_2 }];
const TWO_AUCTIONS = new Map([
  ...auction(),
  [GRAB_TX_2, { ...auction({ auctionId: "778", leftoverInk: "0", shortfallDai: "640.5" }).get(GRAB_TX) }],
]);
const NO_DEBT = { art: 0, debtDai: 0, liquidationPriceUsd: null };
// The minimum leaves 10,100 DAI of room; the ilk's ceiling is `left` above
// its debt.
const makerCeiling = (left) =>
  maker(makerView({ lineDai: 1_000_000 + left, ilkDebtDai: 1_000_000, systemLineDai: 1e10, systemDebtDai: 5e9 }));
const notice = (v, matThen, waiting) => {
  const el = makerVaultNotice(v, matThen, waiting);
  return el ? draw(el) : null;
};

// A Morpho card's Collateral cell with no flows model, by where its read stands.
const morphoLedger = (read) =>
  draw(
    h(
      FlowFocusContext.Provider,
      { value: { store: { subscribe: () => () => {}, get: () => null }, model: null, events: [], read } },
      h(
        MorphoLedgerProvider,
        { eventId: "x", eventTs: T0 },
        h(LedgerCell, { label: "Collateral", side: "collateral" }, "10 ETH"),
      ),
    ),
  );

const onPolaris = (C) => (props) => h(PolarisDeploymentProvider, { apiId: POLARIS_2026_08.apiId }, h(C, props));

// The Polaris CDPs saved for the page's own fixtures, by name.
const polaris = async (fixture, market, id, wait = false) => {
  const saved = await readPolarisPageFixture(`scripts/fixtures/polaris-position-page/${fixture}.json`, market, id);
  const { events } = buildPolarisTimeline(POLARIS_2026_08, saved.rows, market, id, saved.totalEvents);
  const chain = wait ? null : saved.chain;
  const summary = polarisSummaryFromEvents(market, id, events);
  const v = chain
    ? mergeChainAndSummary(viewFromChain(POLARIS_2026_08, chain), summary)
    : viewFromSummary(POLARIS_2026_08, summary);
  // What the page's hook takes from the liquidation's row.
  const seized = events.find((e) => Number(e.context.data.collSurplus) > 0);
  if (seized) {
    v.surplus = Number(seized.context.data.collSurplus);
    v.surplusInfo = { ctx: seized.context.data.surplus, txHash: seized.txHash, blockNumber: seized.blockNumber };
  }
  const shared = { v, chain, chainSettled: !wait };
  const view = draw(
    h(onPolaris(PolarisFirstView), {
      ...shared,
      lifetime: polarisLifetime(events),
      againstHolding: null,
      span: null,
      priceAssets: [],
      menu: null,
    }),
  );
  return { ...view, notice: draw(h(onPolaris(PolarisPositionNotice), { ...shared, late: false })).text };
};

// A SparkLend account opened, emptied, then touched again two days on with
// nothing in it (a collateral toggle on an empty reserve): one life.
// Compound V3: an account in the Ethereum USDC Comet. The live read's factors
// are WETH's as read on chain for the Arbitrum USDC Comet (its stated roster,
// lib/compound-arbitrum/asset-catalog.ts), the only recorded factors there are;
// the lifetime figures replay recorded histories
// (scripts/verify/fixtures/compound-v3-flows.json).
const CUSDC = marketOf("usdc");
const ARB_WETH = COMPOUND_ARBITRUM_DEPLOYMENT.markets
  .find((m) => m.key === "usdc")
  .collateral.find((c) => c.symbol === "WETH");
const cv3Weth = (amount) => ({
  symbol: "WETH",
  address: WETH,
  decimals: 18,
  amount,
  amountRaw: BigInt(Math.round(amount * 1e6)).toString() + "0".repeat(12),
});
const cv3Base = (amount) => ({
  symbol: "USDC",
  address: CUSDC.baseToken,
  decimals: 6,
  amount,
  amountRaw: String(Math.round(amount * 1e6)),
});
function compoundView(o = {}) {
  const base = o.baseAmount ?? -12000;
  const side = base > 0 ? "lend" : base < 0 ? "borrow" : "flat";
  return {
    market: "usdc",
    marketLabel: "USDC",
    comet: CUSDC.comet,
    account: "0x0000000000000000000000000000000000000007",
    status: "open",
    base: cv3Base(base),
    side,
    current: { amount: base, amountRaw: String(Math.round(base * 1e6)), side, block: 24_400_000 },
    collateral: o.collateral ?? [cv3Weth(10)],
    peak: { collateral: [cv3Weth(10)], lentBase: 0, borrowedBase: 12000 },
    everLiquidated: false,
    liquidationCount: 0,
    txCount: 6,
    lastActivityAt: T0,
    atBlock: 24_400_000,
    priceByAddress: { [WETH]: 3000, [CUSDC.baseToken]: 1 },
    ...o,
  };
}
const compoundLive = (o = {}) => {
  const held = o.collateral ?? [{ units: 10, price: 3000 }];
  const value = held.reduce((t, c) => t + c.units * c.price, 0);
  const borrow = o.borrow ?? 12000;
  return {
    wallet: "0x0000000000000000000000000000000000000007",
    market: "usdc",
    comet: CUSDC.comet,
    blockNumber: 24_400_000,
    baseSymbol: "USDC",
    baseDecimals: 6,
    quoteUnit: "USD",
    supplyBalanceRaw: String(Math.round((o.supply ?? 0) * 1e6)),
    borrowBalanceRaw: String(Math.round(borrow * 1e6)),
    basePrice: 1,
    collateral: held.map((c) => ({
      address: WETH,
      symbol: "WETH",
      decimals: 18,
      balanceRaw: BigInt(Math.round(c.units * 1e6)).toString() + "0".repeat(12),
      price: c.price,
      borrowCollateralFactor: ARB_WETH.borrowCollateralFactor,
      liquidateCollateralFactor: ARB_WETH.liquidateCollateralFactor,
      liquidationFactor: ARB_WETH.liquidationFactor,
    })),
    borrowCapacity: value * ARB_WETH.borrowCollateralFactor,
    liquidationCapacity: value * ARB_WETH.liquidateCollateralFactor,
    debtValue: borrow,
    healthFactor: borrow > 0 ? (value * ARB_WETH.liquidateCollateralFactor) / borrow : null,
    isBorrowCollateralized: true,
    isLiquidatable: false,
    utilization: 0.9,
    supplyApr: 0.04,
    borrowApr: 0.05,
    baseBorrowMin: 100,
    chainStale: false,
  };
};
const CV3_FLOWS = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v3-flows.json", "utf8")).fixtures;
function cv3Replay(name) {
  const f = CV3_FLOWS.find((x) => x.name === name);
  const m = marketOf(f.market);
  const events = rehydrateChainTimelineWire({ events: f.events, ...(f.wire ? { wire: f.wire } : {}) }).events.filter(
    isCompoundEvent,
  );
  const prices = new Map(Object.entries(f.prices).map(([b, p]) => [Number(b), p]));
  return compoundFlowReplay(compoundFlowEvents(events, m.baseToken, m.baseDecimals, prices), {
    baseToken: m.baseToken,
    baseSymbol: m.baseSymbol,
    baseDecimals: m.baseDecimals,
    now: 1_790_877_600,
    live: null,
  });
}
/** The replay with a row more per base balance given, a day apart. */
const cv3Later = (replay, bases) => {
  const { replayed } = replay;
  const last = replayed.at(-1);
  const more = bases.map((base, i) => ({
    ...last,
    base,
    legs: [],
    ev: { ...last.ev, id: `later-${i}`, ts: last.ev.ts + 86400 * (i + 1), kind: base < 0 ? "withdraw" : "supply" },
  }));
  return { ...replay, replayed: [...replayed, ...more] };
};
/** A market's view of a replay: its base token, and a peak line for each token
 *  posted, a hundred times too high so a peak read from the rows shows. */
const cv3Lines = (key, { replayed }) => {
  const m = marketOf(key);
  const base = { symbol: m.baseSymbol, address: m.baseToken, decimals: m.baseDecimals, amount: 0, amountRaw: "0" };
  const tokens = new Map(replayed.filter((r) => !r.ev.isBase).map((r) => [r.ev.token, r.ev.symbol]));
  const collateral = [...tokens].map(([address, symbol]) => ({
    symbol,
    address,
    decimals: 18,
    amount: 900,
    amountRaw: "0",
  }));
  return { market: key, marketLabel: m.baseSymbol, base, peak: { collateral, lentBase: 0, borrowedBase: 900 } };
};
const cv3Ended = (o) => compoundView({ baseAmount: 0, collateral: [], current: null, status: "closed", ...o });
const compound = (v, live, replay = null, read = replay ? "done" : "failed", history = undefined) =>
  draw(
    h(CompoundFirstView, {
      v,
      live,
      flows: { read, replay },
      history,
      priceAssets: [{ symbol: "WETH", price: 3000 }],
      menu: null,
    }),
  );

const sparkRow = (i, held, ts) => ({
  id: `spark-${i}`,
  timestamp: ts,
  blockNumber: 24_000_000 + i,
  context: {
    protocol: "spark",
    data: { eventType: "supply", allSupplies: held ? [{ symbol: "WETH" }] : [], allDebts: [] },
  },
});
/** The words the position heading reads off the card: without them it draws
 *  no heading and no share button. */
function sparkHeading() {
  let said = null;
  const Read = () => {
    const card = useSparkCardSlots({ v: sparkView(), chain: sparkChain, surface: "detail" });
    said = card.name ? positionSegments(card.name, sparkView().wallet, "Ethereum") : null;
    return null;
  };
  renderToStaticMarkup(h(Read));
  return said;
}
const sparkTrailing = sparkLives([
  sparkRow(0, true, T0 - 86400 * 30),
  sparkRow(1, false, T0),
  sparkRow(2, false, T0 + 86400 * 2),
]);

// The assets part from a card's heads: a side of two assets with a row
// that belongs to it, a side of one with none.
const partCard = {
  surface: "detail",
  heads: [
    {
      id: "collateral",
      label: "Collateral",
      value: "$37.2K",
      total: { usd: 37200, info: { kind: "derived", summary: "Collateral. Sum.", via: "summed" } },
      breakdown: { assets: [{ id: "a" }, { id: "b" }] },
    },
    { id: "debt", label: "Debt", value: "$12K", breakdown: { assets: [{ id: "c" }] } },
  ],
  panel: [[], [{ id: "not-collateral", label: "Supplied, not collateral", value: "$5,000", tip: "It backs nothing." }]],
};
const partSlots = firstViewFromCard(partCard, {
  hook: "probe",
  noun: "Account",
  heading: { protocol: { icon: "spark", text: "S", label: "S" }, market: null, id: null, menu: null },
  glance: null,
  headlines: ["collateral", "debt"],
  figures: [],
  besides: { collateral: ["not-collateral"] },
  map: null,
  foot: { readBlock: null, prices: { assets: [], subject: "Account" } },
});
const assetsParts = partSlots.headlines.map((x) =>
  x.assetsPart
    ? {
        hook: x.hook,
        label: x.assetsPart.label,
        side: x.assetsPart.side,
        count: x.assetsPart.count,
        total: x.assetsPart.total?.usd ?? null,
        breakdown: x.assetsPart.breakdown != null,
        besides: x.assetsPart.besides.map((b) => [b.id, b.label, b.body, b.tip]),
      }
    : { hook: x.hook, none: true },
);

// A figure still being read, one whose read failed and one answered, as a
// headline, a head, a panel row and a row beside a headline's assets: the
// read still out draws the card's bar, a failed one "—" or its words.
const waitHead = (id, label, state, value) => ({
  id,
  label,
  tier: "measure",
  value: state === "answered" ? value : null,
  ...(state === "pending" ? { pending: true } : {}),
});
const waitCard = {
  surface: "detail",
  heads: [
    { ...waitHead("collateral", "Collateral", "pending", null), tier: "amount" },
    {
      id: "debt",
      label: "Debt",
      tier: "amount",
      value: "12,000",
      breakdown: { assets: [{ id: "c" }] },
    },
    waitHead("hf", "Health factor", "pending"),
    waitHead("ltv", "LTV", "answered", "40.0%"),
    { ...waitHead("rate", "Borrow rate", "failed"), unavailable: "rate unavailable" },
  ],
  panel: [
    [
      { id: "room", label: "Room to borrow", value: null, pending: true },
      { id: "drop", label: "Liquidates on a drop of", value: null },
    ],
    [{ id: "fee", label: "Debt fee", value: null, pending: true }],
  ],
};
const waitSlots = firstViewFromCard(waitCard, {
  hook: "probe",
  noun: "Account",
  heading: { protocol: { icon: "spark", text: "S", label: "S" }, market: null, id: null, menu: null },
  glance: null,
  headlines: ["collateral", "debt"],
  figures: ["hf", "ltv", "rate", "drop"],
  besides: { debt: ["fee"] },
  map: null,
  foot: { readBlock: null, prices: { assets: [], subject: "Account" } },
});
const waits = {
  ...draw(h(FirstView, { slots: waitSlots })),
  besides: waitSlots.headlines[1].assetsPart?.besides.map((b) => [b.id, b.pending ?? false]) ?? null,
};

// The Compound live reads' three states as the cards take them: null while
// the read is out, "failed" after a throw, a stale answer: a bar while out,
// a dash after, never a bar that stays.
const cell = (x) => (x == null ? null : { id: x.id, pending: x.pending ?? false, value: x.value ?? null });
const liveStates = Object.fromEntries(
  [
    ["out", null, null],
    ["thrown", "failed", "failed"],
    ["stale", { chainStale: true, debtValue: 0, borrowCapacity: 0, liquidationCapacity: 0 }, { chainStale: true }],
  ].map(([name, v3, v2]) => {
    const risk = compoundRiskSlots(v3);
    const lines = compoundV2LineRows(v2, true);
    return [
      name,
      {
        v3: { head: cell(risk.head), rows: risk.rows.map(cell), rate: cell(compoundRateRow("borrow", v3)) },
        v2: {
          head: cell(compoundV2RiskHead(v2, true)),
          rows: [...lines.collateral, ...lines.debt].map(cell),
          noDebt: compoundV2LineRows(v2, false).debt.length,
        },
      },
    ];
  }),
);

// Compound V2: an account across markets, its live Comptroller read, and a
// closed account's flows replayed from the recorded pages.
const v2Supply = (market, symbol, decimals, amount) => ({
  market,
  symbol,
  cSymbol: `c${symbol}`,
  decimals,
  cTokens: amount * 50,
  cTokensRaw: String(Math.round(amount * 50 * 1e8)),
  principal: amount,
  current: amount,
});
const v2Borrow = (market, symbol, decimals, amount) => ({
  market,
  symbol,
  cSymbol: `c${symbol}`,
  decimals,
  amount,
  amountRaw: BigInt(Math.round(amount * 1e6)).toString() + "0".repeat(decimals - 6),
  live: true,
});
const v2Peak = (market, symbol, decimals, amount) => ({
  market,
  symbol,
  decimals,
  amount,
  amountRaw: BigInt(Math.round(amount * 1e6)).toString() + "0".repeat(decimals - 6),
});
function v2View(o = {}) {
  return {
    wallet: "0x2222222222222222222222222222222222222222",
    status: "open",
    everLiquidated: false,
    supplies: [v2Supply("eth", "ETH", 18, 10), v2Supply("usdc", "USDC", 6, 5000)],
    borrows: [v2Borrow("dai", "DAI", 18, 12000)],
    peakSupplies: [v2Peak("eth", "ETH", 18, 10), v2Peak("usdc", "USDC", 6, 5000)],
    peakBorrows: [v2Peak("dai", "DAI", 18, 12000)],
    liquidationCount: 0,
    txCount: 5,
    lastActivityAt: T0,
    priceByMarket: { eth: 3000, usdc: 1, dai: 1 },
    ...o,
  };
}
const v2Market = (market, symbol, decimals, supply, borrow, price, cf, entered) => ({
  market,
  symbol,
  decimals,
  ctokenBalanceRaw: String(Math.round(supply * 50 * 1e8)),
  exchangeRate: 0.02,
  supplyUnderlying: supply,
  borrowBalanceRaw: "0",
  borrowUnderlying: borrow,
  priceUsd: price,
  priceHasFeed: true,
  collateralFactor: cf,
  collateralDisabled: false,
  entered,
  supplyApr: 0.02,
  borrowApr: 0.05,
  blocksPerYear: 2628000,
});
// 10 ETH at $3,000 entered at an 82.5% factor, 5,000 USDC not entered, 12,000
// DAI borrowed: capacity 24,750, liquidity 12,750.
const v2Chain = {
  wallet: "0x2222222222222222222222222222222222222222",
  blockNumber: 24_400_000,
  oracle: null,
  markets: [
    v2Market("eth", "ETH", 18, 10, 0, 3000, 0.825, true),
    v2Market("usdc", "USDC", 6, 5000, 0, 1, 0.855, false),
    v2Market("dai", "DAI", 18, 0, 12000, 1, 0.835, false),
  ],
  liquidityUsd: 12750,
  shortfallUsd: 0,
  collateralValueUsd: 30000,
  collateralCapacityUsd: 24750,
  debtValueUsd: 12000,
  healthReplica: 24750 / 12000,
  closeFactor: 0.5,
  liquidationIncentive: 1.08,
  chainStale: false,
};
const V2_RATE = { supplyInterestUsd: null, debtInterestUsd: null, borrowRate: { pct: 4.1, avg: false, symbol: "DAI" } };
const V2_FLOWS = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v2-flows.json", "utf8")).fixtures;
function v2Flows(name) {
  const f = V2_FLOWS.find((x) => x.name === name);
  const rows = compoundV2FlowRows(f.events, new Map([...compoundV2RowPrices(f.events), ...Object.entries(f.prices)]));
  const o = { vocab: { brand: "Compound", receipt: "cToken" }, now: 1_790_883_600, live: null };
  return { read: "done", timeline: ctokenFlowTimeline(rows, o), replay: ctokenFlowReplay(rows, o) };
}
const V2_UNREAD = { read: "reading", timeline: null, replay: null };
const v2Ended = (o) => v2View({ supplies: [], borrows: [], status: "closed", ...o });
const v2 = (v, live, flows = V2_UNREAD, captions = V2_RATE, history = undefined) =>
  draw(
    h(CompoundV2FirstView, {
      v,
      live,
      captions,
      flows,
      history,
      priceAssets: [{ symbol: "ETH", price: 3000 }],
      menu: null,
    }),
  );

// Moonwell on Ethereum: eth-open-interest's markets for the open account
// (the credit totals are worked from its balances at an 80% factor), and
// eth-liquidated-closed's recorded rows for the closed one.
const mwAt = (key) => MOONWELL_MARKET_BY_KEY[key].underlying;
const mwSupply = (key, symbol, decimals, amount) => ({
  market: key,
  symbol,
  address: mwAt(key),
  decimals,
  mTokens: amount * 50,
  mTokensRaw: String(Math.round(amount * 50 * 1e8)),
  principal: amount,
  current: amount,
});
const mwLine = (key, symbol, decimals, amount) => ({
  market: key,
  symbol,
  address: mwAt(key),
  decimals,
  amount,
  amountRaw: BigInt(Math.round(amount * 1e6)).toString() + "0".repeat(Math.max(0, decimals - 6)),
});
function mwView(o = {}) {
  return {
    wallet: "0x33a7ec1055edd4cc35ef289156c7a7a078043474",
    status: "open",
    supplies: [mwSupply("weth", "WETH", 18, 1.1327692491659564), mwSupply("cbbtc", "cbBTC", 8, 0.032385076874509054)],
    borrows: [
      { ...mwLine("usdc", "USDC", 6, 1179.459222), live: true },
      { ...mwLine("usdt", "USDT", 6, 3016.112004), live: true },
    ],
    peakSupplies: [mwLine("weth", "WETH", 18, 1.2), mwLine("cbbtc", "cbBTC", 8, 0.0324)],
    peakBorrows: [mwLine("usdc", "USDC", 6, 1200), mwLine("usdt", "USDT", 6, 3100)],
    liquidationCount: 0,
    txCount: 32,
    lastActivityAt: T0,
    priceByAddress: {
      [mwAt("weth")]: 2693.39,
      [mwAt("cbbtc")]: 85020.99107764,
      [mwAt("usdc")]: 1,
      [mwAt("usdt")]: 0.99964,
    },
    ...o,
  };
}
// 1.1328 WETH × $2,693.39 + 0.0324 cbBTC × $85,020.99 = $5,804.39 entered;
// 1,179.46 USDC + 3,016.11 USDT × $0.99964 = $4,194.48 owed.
const MW_COLL = 1.1327692491659564 * 2693.39 + 0.032385076874509054 * 85020.99107764;
const MW_DEBT = 1179.459222 + 3016.112004 * 0.99964;
/** An entered supply the oracle gives no price, as the reader answers it. */
const MW_UNPRICED = {
  markets: [{ entered: true, supplyUnderlying: 1, borrowUnderlying: 0, priceUsd: null }],
  liquidityUsd: null,
  shortfallUsd: null,
  collateralValueUsd: null,
  collateralCapacityUsd: null,
  healthFactor: null,
  gap: { kind: "no-price", symbols: ["WETH"] },
};
const mwChain = {
  wallet: "0x33a7ec1055edd4cc35ef289156c7a7a078043474",
  blockNumber: 26_099_776,
  blockTimestamp: T0,
  markets: [],
  liquidityUsd: MW_COLL * 0.8 - MW_DEBT,
  shortfallUsd: 0,
  collateralValueUsd: MW_COLL,
  collateralCapacityUsd: MW_COLL * 0.8,
  debtValueUsd: MW_DEBT,
  healthFactor: (MW_COLL * 0.8) / MW_DEBT,
  closeFactor: 0.5,
  liquidationIncentive: 1.1,
  entered: null,
  chainStale: false,
};
const MW_FLOWS = JSON.parse(readFileSync("scripts/verify/fixtures/moonwell-flows.json", "utf8")).fixtures;
function mwFlows(name, to = Infinity) {
  const f = MW_FLOWS.find((x) => x.name === name);
  const rows = moonwellFlowRows(
    f.events.filter((e) => e.blockNumber <= to),
    (m) => MOONWELL_MARKET_BY_KEY[m]?.mtoken ?? m,
    () => null,
  );
  const o = { vocab: { brand: "Moonwell", receipt: "mToken" }, now: 1_790_883_600, live: null };
  return { read: "done", timeline: ctokenFlowTimeline(rows, o), replay: ctokenFlowReplay(rows, o) };
}
/** Its peak lines over the whole history, one for each market of its rows. */
function mwLines(name) {
  const { replayed } = mwFlows(name).replay;
  const lines = (before, after) => {
    const most = new Map();
    for (const { ev } of replayed) {
      const v = Math.max(ev[before] ?? 0, ev[after] ?? 0);
      if (v > (most.get(ev.market)?.amount ?? 0))
        most.set(ev.market, mwLine(ev.market, ev.symbol, MOONWELL_MARKET_BY_KEY[ev.market].decimals, v));
    }
    return [...most.values()];
  };
  return {
    peakSupplies: lines("supplyBefore", "supplyAfter"),
    peakBorrows: lines("debtBefore", "debtAfter"),
  };
}
const MW_RATE = { supplyInterestUsd: null, debtInterestUsd: null, borrowRate: { pct: 6.2, avg: true } };
const mw = (v, live, flows = V2_UNREAD, history = undefined) =>
  draw(
    h(MoonwellFirstView, {
      v,
      live,
      captions: MW_RATE,
      flows,
      history,
      priceAssets: [{ symbol: "WETH", price: 2693.39 }],
      menu: null,
    }),
  );
// A loaded row, as far as the search for a debt reads one.
const rowOf = (blockNumber, data) => ({
  id: `r${blockNumber}`,
  blockNumber,
  timestamp: T0,
  txHash: `0x${blockNumber}`,
  context: { data },
});
const poolReserve = (symbol, address, decimals, debt) => ({
  symbol,
  address,
  decimals,
  supplyBalanceRaw: "0",
  debtBalanceRaw: String(debt) + "0".repeat(decimals),
});
const owedChain = { ...sparkChain, reserves: [poolReserve("USDC", USDC, 6, 12000)] };
const bothOwedChain = { ...owedChain, totalDebtUsd: 24000 };
const NO_USDC = { [WETH]: 3000, [DAI]: 1 };
const v2Owed = {
  ...v2Chain,
  markets: v2Chain.markets.map((m) => (m.market === "dai" ? { ...m, borrowBalanceRaw: "12000" + "0".repeat(18) } : m)),
};
const mwOwed = (market, symbol, decimals, owed, priceUsd, borrowApr) => ({
  market,
  symbol,
  underlying: mwAt(market),
  decimals,
  supplyUnderlying: 0,
  borrowUnderlying: owed,
  borrowBalanceRaw: String(Math.round(owed * 10 ** decimals)),
  priceUsd,
  borrowApr,
  supplyApr: 0.02,
  entered: false,
});
const morphoOwed = {
  ...morphoLive,
  borrowSharesRaw: "18000000000000000000000000",
  totalBorrowAssetsRaw: "18200000000000000000",
  totalBorrowSharesRaw: "18000000000000000000000000",
};
const mwLiq = MW_FLOWS.find((x) => x.name === "eth-liquidated-closed");

// Dolomite: the recorded accounts of scripts/verify/fixtures/dolomite-flows.json.
const { DolomiteFirstView } = await import("@/components/protocol/dolomite/dolomite-first-view");
const { dolomiteFlowRows, dolomiteFlowReplay, dolomiteFlowTimeline } = await import("@/lib/dolomite/flows");
const { dolomiteLifeOf } = await import("@/lib/dolomite/life");
const { dolomiteLiveView, dolomiteUnlistedDebts } = await import("@/lib/dolomite/live-view");
const { dolomiteLives } = await import("@/lib/dolomite/lives");
const { dolomiteLiquidationStories, withTokenPeaks } = await import("@/lib/dolomite/closed-record");
const { fromTimelineWire } = await import("@/lib/shared/timeline-wire");
const DL_FLOWS = JSON.parse(readFileSync("scripts/verify/fixtures/dolomite-flows.json", "utf8"));
const dlFixture = (name) => DL_FLOWS.fixtures.find((x) => x.name === name);
const dlEvents = (name) => fromTimelineWire(dlFixture(name).timeline).events;
const dlRows = (name) => dolomiteFlowRows(dlEvents(name), dlFixture(name).owner);
function dlFlowsOf(rows, price = 1) {
  const priced = rows.map((r) => ({ ...r, price }));
  const o = { now: DL_FLOWS.capturedAt, live: null };
  return { read: "done", timeline: dolomiteFlowTimeline(priced, o), replay: dolomiteFlowReplay(priced, o) };
}
/** A row's balances with ten times as much of each. */
const tenfold = (r) => ({ before: String(r.before * 10), after: String(r.after * 10) });
/** The rows again, `days` after their last, as a second life. */
const dlLater = (rows, days) => {
  const by = rows.at(-1).ts - rows[0].ts + days * 86400;
  return rows.map((r) => ({
    ...r,
    id: r.id.replace(/^(\w+:)/, "$1b"),
    tx: `${r.tx}b`,
    ts: r.ts + by,
    block: r.block + 1e7,
  }));
};
const dlLine = (marketId, symbol, decimals, amount) => ({
  marketId,
  symbol,
  decimals,
  token: undefined,
  par: amount,
  parRaw: String(Math.round(amount * 10 ** 6)).padEnd(1, "0"),
  current: amount,
  currentRaw: BigInt(Math.round(amount * 10 ** 6)).toString() + "0".repeat(decimals - 6),
});
function dlView(name, o = {}) {
  const f = dlFixture(name);
  return {
    owner: f.owner,
    accountNumber: f.accountNumber,
    accountLabel: "Borrow Position #0x1234",
    isDolomiteBalance: false,
    status: "open",
    everLiquidated: false,
    supplies: [dlLine(17, "USDC", 6, 4331.991491)],
    borrows: [dlLine(3, "USDT", 6, 2046.887458)],
    peakSupplies: [],
    peakBorrows: [],
    liquidationCount: 0,
    txCount: 9,
    lastActivityAt: dlEvents(name).at(-1).timestamp,
    priceByMarket: { 17: 1, 3: 1 },
    ...o,
  };
}
/** A closed account's view, its peaks from its rows as the page builds them. */
function dlEnded(name, o = {}) {
  const events = dlEvents(name);
  const markets = new Map(events.map((e) => [e.context.data.marketId, e.context.data]));
  const lines = [...markets.values()].map((d) => ({
    marketId: d.marketId,
    symbol: d.marketSymbol,
    decimals: d.decimals,
    amount: 0,
    amountRaw: "0",
    tokens: false,
  }));
  const liquidations = dolomiteLiquidationStories(events);
  return dlView(name, {
    status: "closed",
    supplies: [],
    borrows: [],
    priceByMarket: Object.fromEntries([...markets.keys()].map((m) => [m, 1])),
    peakSupplies: withTokenPeaks(lines, events, "supply").filter((l) => l.tokens),
    peakBorrows: withTokenPeaks(lines, events, "debt").filter((l) => l.tokens),
    everLiquidated: liquidations.length > 0,
    liquidationCount: liquidations.length,
    ...o,
  });
}
const DL_UNREAD = { read: "reading", timeline: null, replay: null };
const dl = (v, live, flows = DL_UNREAD, unlisted = undefined) =>
  draw(
    h(DolomiteFirstView, {
      v,
      live,
      unlisted,
      captions: { borrowRate: { pct: 5.4, avg: false, symbol: "USDT" } },
      flows,
      priceAssets: [],
      menu: null,
    }),
  );
/** The live read also finds 500 GHO owed, in a market with no event. */
function dlHidden(status, priceUsd = 1) {
  const { chain } = dlFixture("crossings");
  const wei = "500000000000000000000";
  const gho = { ...chain.balances[0], marketId: 77, symbol: "GHO", decimals: 18, wei: -500, weiRaw: `-${wei}` };
  const read = { ...chain, balances: [...chain.balances, { ...gho, parRaw: `-${wei}`, priceUsd }] };
  const view = dlView("crossings", { status });
  const unlisted = dolomiteUnlistedDebts(view, read, dlEvents("crossings"));
  return dl(dolomiteLiveView(view, read, 0, unlisted), read, DL_UNREAD, unlisted);
}
/** Two markets on each side, every line changed by `o`. */
const dlTwo = (o) => ({
  supplies: [dlLine(0, "WETH", 18, 2), dlLine(17, "USDC", 6, 40)].map((l) => ({ ...l, ...o })),
  borrows: [dlLine(3, "USDT", 6, 20), dlLine(5, "USD1", 18, 10)].map((l) => ({ ...l, ...o })),
  priceByMarket: { 0: 1500, 17: 1, 3: 1, 5: 1 },
});
const dlLiqRows = dlRows("liquidated-closed");
const dlRepaidRows = dlRows("closed-repaid");
const dlSay = (x) => ({ text: JSON.stringify(x), html: "" });
// Two rows of one log, the sale before the purchase.
const dlSwap = [
  { id: "deposit:a:1:self", ts: 10, market: "1", after: 5 },
  { id: "sell:b:2:taker", ts: 20, market: "1", after: 0 },
  { id: "sell:b:2:maker", ts: 20, market: "2", after: 7 },
  { id: "withdraw:c:3:self", ts: 30, market: "2", after: 1e-18 },
  { id: "withdraw:d:3:self", ts: 40, market: "2", after: 0 },
];

// Aave V4: composed rows on one spoke, WETH supplied and USDC borrowed, the
// card built and patched as the page does it.
const { AaveV4FirstView } = await import("@/components/protocol/aave-v4/aave-v4-first-view");
const { buildAaveV4SpokeCards } = await import("@/lib/aave-v4/spoke-cards");
const { patchSpokeCardWithChain } = await import("@/lib/aave-v4/apply-chain-truth");
const { computeOnchainUsd } = await import("@/lib/aave-v4/onchain-usd");
const V4_ME = "0x00000000000000000000000000000000000000aa";
const V4_DAY = 86_400;
const V4_T0 = Date.UTC(2026, 0, 1) / 1000;
const v4Ev = (day, eventType, data) => ({
  id: `0x${day}-1`,
  txHash: `0x${day}`,
  blockNumber: 1000 + day,
  timestamp: V4_T0 + day * V4_DAY,
  wallet: V4_ME,
  actionType: eventType,
  actionLabel: eventType,
  flows: [],
  context: { protocol: "aave-v4", data: { eventType, spokeName: "Main", balanceBasis: "chain", ...data } },
});
const v4At = (usd) => ({ usd, source: "iaave-oracle", block: 1 });
/** `after`: the reserve's balance, the snapshot's [WETH, USDC] beside it. */
const v4Snap = (weth, usdc) => ({
  allSupplies: weth > 0 ? [{ symbol: "WETH", amount: String(weth) }] : [],
  allDebts: usdc > 0 ? [{ symbol: "USDC", amount: String(usdc) }] : [],
});
const v4Coll = (day, eventType, amount, [weth, usdc], more = {}) =>
  v4Ev(day, eventType, {
    reserveId: 0,
    reserveSymbol: "WETH",
    amount: String(amount),
    supplyAfter: String(weth),
    price: v4At(2000),
    raw: { supplySharesAfter: String(weth * 1e18) },
    ...v4Snap(weth, usdc),
    ...more,
  });
const v4Debt = (day, eventType, amount, [weth, usdc], more = {}) =>
  v4Ev(day, eventType, {
    reserveId: 1,
    reserveSymbol: "USDC",
    amount: String(amount),
    debtAfter: String(usdc),
    price: v4At(1),
    raw: { drawnSharesAfter: String(usdc * 1e6) },
    ...v4Snap(weth, usdc),
    ...more,
  });
const v4Liq = (day, [weth, usdc]) =>
  v4Ev(day, "liquidation", {
    reserveId: 1,
    reserveSymbol: "USDC",
    collateralReserveId: 0,
    collateralSymbol: "WETH",
    liquidator: "0x00000000000000000000000000000000000000bb",
    liquidatedCollateralAmount: "0.5",
    debtToCover: "900",
    amount: "900",
    supplyAfter: String(weth),
    debtAfter: String(usdc),
    collateralPrice: v4At(1900),
    debtPrice: v4At(1),
    debtInterestSincePrevious: "3",
    raw: { supplySharesAfter: String(weth * 1e18), drawnSharesAfter: String(usdc * 1e6) },
    ...v4Snap(weth, usdc),
  });
// Ten days: 1 WETH in, $1,000 borrowed and repaid with $7 of interest, and
// 0.01 WETH earned.
const v4Repaid = (d) => [
  v4Coll(d, "supply", 1, [1, 0]),
  v4Debt(d + 1, "borrow", 1000, [1, 1000]),
  v4Debt(d + 8, "repay", 1007, [1, 0], { debtInterestSincePrevious: "7" }),
  v4Coll(d + 10, "withdraw", 1.01, [0, 0], { supplyInterestSincePrevious: "0.01" }),
];
// Twenty days: liquidated on the fifth, the rest withdrawn on the last.
const v4Taken = (d) => [
  v4Coll(d, "supply", 1, [1, 0]),
  v4Debt(d + 1, "borrow", 897, [1, 897]),
  v4Liq(d + 5, [0.5, 0]),
  v4Coll(d + 20, "withdraw", 0.5, [0, 0]),
];
const v4Open = [v4Coll(0, "supply", 1, [1, 0]), v4Debt(1, "borrow", 1000, [1, 1000], { borrowAPR: "0.05" })];
const v4Switch = (day, hub, enabled) =>
  v4Ev(day, "collateral_toggle", {
    reserveSymbol: "WETH",
    reserveId: hub === "core" ? 0 : 5,
    hub,
    enabled,
    ...v4Snap(2, 1000),
  });
// WETH on two hubs, on as collateral on one.
const v4Split = (primeOn) => [
  v4Coll(0, "supply", 1, [1, 0], { hub: "core" }),
  v4Coll(1, "supply", 1, [1, 0], { hub: "prime", reserveId: 5 }),
  v4Switch(2, "core", true),
  v4Switch(3, "prime", primeOn),
  v4Debt(4, "borrow", 1000, [2, 1000]),
];
const V4_PRICES = {
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": { symbol: "WETH", usd: 2000, source: "iaave-oracle" },
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { symbol: "USDC", usd: 1, source: "iaave-oracle" },
};
const [V4_WETH, V4_USDC] = Object.keys(V4_PRICES);
const v4Oracle = (prices = V4_PRICES) => ({ prices, blockNumber: 2000, blockTimestamp: null });
const V4_NO_ORACLE = { prices: {}, blockNumber: null, blockTimestamp: null, failed: true };
const v4Chain = (weth, usdc) => ({
  wallet: V4_ME,
  spoke: "main",
  spokeName: "Main",
  blockNumber: 2000,
  healthFactor: usdc > 0 ? (weth * 2000 * 0.8) / usdc : null,
  avgCollateralFactor: 0.8,
  riskPremiumRaw: null,
  supplyAssetCount: 1,
  debtAssetCount: usdc > 0 ? 1 : 0,
  chainStale: false,
  reserves: [
    {
      reserveId: 0,
      address: V4_WETH,
      symbol: "WETH",
      decimals: 18,
      supplyBalanceRaw: String(weth * 1e18),
      debtBalanceRaw: "0",
      isCollateral: true,
      hasBorrow: false,
      lt: 0.8,
    },
    {
      reserveId: 1,
      address: V4_USDC,
      symbol: "USDC",
      decimals: 6,
      supplyBalanceRaw: "0",
      debtBalanceRaw: String(usdc * 1e6),
      isCollateral: false,
      hasBorrow: usdc > 0,
      lt: 0.8,
    },
  ],
});
const v4 = (events, live, { oracleRead = v4Oracle(), whole = true, served } = {}) => {
  const prices = Object.fromEntries(Object.entries(oracleRead?.prices ?? {}).map(([a, p]) => [a, p.usd]));
  const card = buildAaveV4SpokeCards(events, undefined, prices, whole, served && { Main: served })[0];
  const chain = live && live !== "failed" ? live : null;
  const spoke = chain
    ? { ...patchSpokeCardWithChain(card, chain, prices), onchainUsd: computeOnchainUsd(chain, oracleRead), oracleRead }
    : { ...card, oracleRead };
  return draw(
    h(AaveV4FirstView, {
      spoke,
      live,
      events,
      historyComplete: whole,
      owner: V4_ME,
      priceAssets: [],
      menu: null,
    }),
  );
};

// The parts through the Aave family's slots, from each card's own rows: a
// probe draws the card's hook and keeps the overview's headlines.
function familyParts(useCard, props) {
  let slots = null;
  const Probe = () => {
    const card = useCard(props);
    slots = aaveFamilyFirstViewSlots({
      card,
      words: aaveFamilyFirstViewWords("SparkLend", null),
      hook: "probe",
      noun: "Account",
      empty: [],
      protocol: { icon: "spark", name: "SparkLend" },
      chain: null,
      figures: [],
      life: null,
      liquidated: false,
      priceAssets: [],
      menu: null,
    });
    return null;
  };
  renderToStaticMarkup(h(Probe));
  return slots.headlines.map((x) =>
    x.assetsPart
      ? {
          hook: x.hook,
          count: x.assetsPart.count,
          breakdown: x.assetsPart.breakdown != null,
          lead: x.assetsPart.lead ? draw(h(React.Fragment, null, x.assetsPart.lead.value)).text : null,
          besides: x.assetsPart.besides.map((b) => [b.id, draw(h(React.Fragment, null, b.body)).text]),
        }
      : { hook: x.hook, none: true },
  );
}
const severalProps = {
  v: sparkView({
    supplies: [reserve("WETH", WETH, 18, 10), reserve("wstETH", WSTETH, 18, 2), reserve("USDC", USDC, 6, 5000)],
    priceByAddress: { [WETH]: 3000, [WSTETH]: 3600, [USDC]: 1, [DAI]: 1 },
  }),
  chain: sparkChain,
  captions: RATE,
  notCollateral: new Set([USDC]),
  surface: "detail",
  exports: null,
};
// The index still lists the supplies a full seizure took.
const BEHIND = { healthFactor: 0 };
const bareChain = { ...sparkChain, ...POOL_NO_COLLATERAL };
// One collateral and a supply that backs no borrowing.
const oneCollProps = (extra) => ({
  v: sparkView({
    supplies: [reserve("WETH", WETH, 18, 1.5), reserve("USDC", USDC, 6, 5000)],
    priceByAddress: { [WETH]: 3000, [USDC]: 1, [DAI]: 1 },
    market: "core",
  }),
  notCollateral: new Set([USDC]),
  surface: "detail",
  exports: null,
  ...extra,
});

process.stdout.write(
  JSON.stringify({
    debtReceipts: {
      aaveAlone: debtReceipts(() => aaveOpen({ borrows: [] }, owedChain)),
      sparkAlone: debtReceipts(() => spark(sparkView({ borrows: [] }), owedChain)),
      aaveBoth: debtReceipts(() => aaveOpen({}, bothOwedChain)),
      sparkBoth: debtReceipts(() => spark(sparkView(), bothOwedChain)),
      aaveUnpriced: debtReceipts(() => aaveOpen({ priceByAddress: NO_USDC }, bothOwedChain)),
      sparkUnpriced: debtReceipts(() => spark(sparkView({ priceByAddress: NO_USDC }), bothOwedChain)),
    },
    assetsParts,
    waits,
    liveStates,
    compoundThrown: compound(compoundView(), "failed"),
    v4Live: v4(v4Open, v4Chain(1, 1000)),
    v4Reading: v4(v4Open, null),
    v4Failed: v4(v4Open, "failed"),
    v4PricesOut: v4(v4Open, v4Chain(1, 1000), { oracleRead: null }),
    v4PricesFailed: v4(v4Open, v4Chain(1, 1000), { oracleRead: V4_NO_ORACLE }),
    v4DebtUnpriced: v4(v4Open, v4Chain(1, 1000), { oracleRead: v4Oracle({ [V4_WETH]: V4_PRICES[V4_WETH] }) }),
    v4AllFailed: v4(v4Open, "failed", { oracleRead: V4_NO_ORACLE }),
    v4AllOut: v4(v4Open, null, { oracleRead: null }),
    v4Supplier: v4(v4Open.slice(0, 1), v4Chain(1, 0)),
    v4Survivor: v4(v4Taken(0).slice(0, 3), v4Chain(0.5, 0)),
    v4SurvivorRepaid: v4(
      [...v4Taken(0).slice(0, 3), v4Debt(10, "borrow", 100, [0.5, 100]), v4Debt(12, "repay", 100, [0.5, 0])],
      v4Chain(0.5, 0),
    ),
    v4SurvivorWindow: v4([...v4Taken(0).slice(1, 3), v4Debt(10, "borrow", 100, [0.5, 100])], v4Chain(0.5, 100), {
      whole: false,
    }),
    v4Repaid: v4(v4Repaid(0), v4Chain(0, 0)),
    // The hub was not read at the repayment: its amount leaves interest out.
    v4Unsettled: v4(
      v4Repaid(0).map((e, i) =>
        i === 2 ? { ...e, context: { ...e.context, data: { ...e.context.data, balanceBasis: undefined } } } : e,
      ),
      v4Chain(0, 0),
    ),
    v4SplitOut: v4(v4Split(false), null),
    v4SplitFailed: v4(v4Split(false), "failed"),
    v4BothOn: v4(v4Split(true), "failed"),
    // Its collateral came as shares from a liquidation: no event supplied it.
    v4Unsupplied: v4([v4Debt(1, "borrow", 1000, [0, 1000])], null),
    v4UnsuppliedFailed: v4([v4Debt(1, "borrow", 1000, [0, 1000])], "failed"),
    // Closed with a few shares left, worth nothing.
    v4Trace: v4(
      [
        v4Coll(0, "supply", 1, [1, 0], {
          raw: { supplySharesAfter: "1000000000000000000", amount: "1000000000000000000" },
        }),
        v4Coll(10, "withdraw", 1, [0, 0], { raw: { supplySharesAfter: "7", amount: "1000000000000000000" } }),
      ],
      null,
    ),
    v4RepaidFailed: v4(v4Repaid(0), "failed", { oracleRead: V4_NO_ORACLE }),
    v4Lent: v4([v4Repaid(0)[0], v4Repaid(0)[3]], v4Chain(0, 0)),
    v4Taken: v4(v4Taken(0), v4Chain(0, 0)),
    v4Reopened: v4([...v4Taken(0), ...v4Repaid(100)], v4Chain(0, 0)),
    v4Last: v4([...v4Repaid(0), ...v4Taken(100)], v4Chain(0, 0)),
    v4LastUnpriced: v4(
      [
        ...v4Repaid(0),
        ...v4Taken(100).map((e) => ({ ...e, context: { ...e.context, data: { ...e.context.data, price: null } } })),
      ],
      v4Chain(0, 0),
    ),
    v4Window: v4(v4Repaid(0).slice(1), v4Chain(0, 0), { whole: false }),
    v4Unstated: v4(
      v4Repaid(0).map((e, i) =>
        i === 1 ? { ...e, context: { ...e.context, data: { ...e.context.data, raw: {} } } } : e,
      ),
      v4Chain(0, 0),
    ),
    v4Unpriced: v4(
      v4Repaid(0).map((e) => ({ ...e, context: { ...e.context, data: { ...e.context.data, price: undefined } } })),
      v4Chain(0, 0),
    ),
    // A window whose liquidation is in it, by the index's word: closed.
    v4WindowClosed: v4(v4Taken(0).slice(1), v4Chain(0, 0), { whole: false, served: "closed" }),
    v4WindowTaken: v4(v4Taken(0).slice(1), v4Chain(0, 0), { whole: false, served: "liquidated" }),
    // The spoke holds nothing and the history's last withdrawal is not in yet.
    v4Unended: v4(v4Taken(0).slice(0, 3), v4Chain(0, 0)),
    // No read, no shares, no snapshot and no served status.
    ...Object.fromEntries(
      [
        ["v4Unknown", "failed"],
        ["v4UnknownReading", null],
      ].map(([k, live]) => [
        k,
        v4(
          v4Taken(0)
            .slice(1)
            .map((e) => {
              const { allSupplies: _s, allDebts: _d, ...data } = e.context.data;
              return { ...e, context: { ...e.context, data } };
            }),
          live,
          { whole: false },
        ),
      ]),
    ),
    dlLive: dl(dlView("crossings"), dlFixture("crossings").chain),
    ...Object.fromEntries(
      [
        ["dlDebtUnpriced", (b) => b.wei < 0],
        ["dlSupplyUnpriced", (b) => b.wei > 0],
      ].map(([k, side]) => {
        const { chain } = dlFixture("crossings");
        const balances = chain.balances.map((b) => (side(b) ? { ...b, priceUsd: null } : b));
        return [k, dl(dlView("crossings"), { ...chain, balances })];
      }),
    ),
    dlHidden: dlHidden("open"),
    dlHiddenUnpriced: dlHidden("open", null),
    dlReading: dl(dlView("crossings"), null),
    dlTwoUnread: dl(dlView("crossings", dlTwo({ current: null, currentRaw: null, indexUnread: true })), "failed"),
    dlTwoUnpriced: dl(dlView("crossings", { ...dlTwo({}), priceByMarket: {} }), "failed"),
    dlTwoPriced: dl(dlView("crossings", dlTwo({})), "failed"),
    dlFailed: dl(dlView("crossings"), "failed"),
    dlSupplier: dl(dlView("crossings", { borrows: [] }), null),
    dlSurvivor: dl(
      dlView("open-liquidated", { everLiquidated: true, liquidationCount: 3 }),
      dlFixture("open-liquidated").chain,
      dlFlowsOf(dlRows("open-liquidated")),
    ),
    ...(() => {
      // The index still calls the account closed; the core holds its balances.
      const { chain } = dlFixture("crossings");
      const behind = dlEnded("crossings");
      const at = (newest, c = chain) => dolomiteLiveView(behind, c, newest);
      const trace = {
        ...chain,
        balances: chain.balances.map((b, i) => ({ ...b, parRaw: "0", weiRaw: i === 0 ? "1" : "0", wei: 0 })),
      };
      const liq = dlEnded("liquidated-closed", { status: "liquidated" });
      const none = { ...chain, balances: chain.balances.map((b) => ({ ...b, parRaw: "0", weiRaw: "0", wei: 0 })) };
      return {
        dlIndexBehind: dl(at(chain.blockNumber), chain),
        // Its listed events end in the emptying; the core says it holds again.
        dlRefilled: dl(dolomiteLiveView(liq, chain, chain.blockNumber), chain, dlFlowsOf(dlLiqRows)),
        dlIndexBehindSays: dlSay({
          holds: at(chain.blockNumber).status,
          olderRead: at(chain.blockNumber + 1).status,
          empty: at(0, none).status,
          // The index's test is the stored par: a wei balance with none is nothing held.
          noPar: at(0, trace).status,
          failed: at(0, { ...chain, chainStale: true }).status,
        }),
      };
    })(),
    dlRepaid: dl(dlEnded("closed-repaid"), null, dlFlowsOf(dlRepaidRows)),
    dlRepaidNoPrices: dl(dlEnded("closed-repaid", { priceByMarket: {} }), null, dlFlowsOf(dlRepaidRows)),
    dlRepaidReading: dl(dlEnded("closed-repaid"), null),
    dlRepaidUnread: dl(dlEnded("closed-repaid"), null, { ...DL_UNREAD, read: "failed" }),
    dlUnpriced: dl(dlEnded("closed-repaid"), null, dlFlowsOf(dlRepaidRows, null)),
    dlLiquidated: dl(dlEnded("liquidated-closed", { status: "liquidated" }), null, dlFlowsOf(dlLiqRows)),
    // Liquidated and emptied, then filled again and closed by its owner; the
    // index's word before and after migration 564.
    ...Object.fromEntries(
      ["liquidated", "closed"].map((status) => [
        `dlReopened_${status}`,
        dl(
          dlEnded("liquidated-closed", { status }),
          null,
          dlFlowsOf([...dlLiqRows, ...dlLater(dlRepaidRows, 200).map((r) => ({ ...r, ts: r.ts + 20_000_000 }))]),
        ),
      ]),
    ),
    // The same account again: each market its last life held has a line.
    dlLast: dl(
      dlEnded("closed-repaid"),
      null,
      dlFlowsOf([...dlRepaidRows.map((r) => ({ ...r, exact: tenfold(r) })), ...dlLater(dlRepaidRows, 200)]),
    ),
    // The index says closed and the history leaves a balance.
    dlUnended: dl(
      dlEnded("liquidated-closed", { status: "liquidated" }),
      null,
      dlFlowsOf([...dlLiqRows, { ...dlLiqRows[0], id: "deposit:z:1:self", ts: dlLiqRows.at(-1).ts + 86400 }]),
    ),
    dlLives: dlSay({
      swap: dolomiteLives(dlSwap),
      trade: dolomiteLives(dlRows("trade")).length,
      liquidator: dolomiteLives(dlRows("liquidator")).length,
      counted: dolomiteLifeOf(dlFlowsOf(dlLiqRows)).life.liquidations,
      span: [dlLiqRows[0].ts, dlLiqRows.at(-1).ts],
      liquidated: dolomiteLifeOf(dlFlowsOf(dlRows("open-liquidated"))).liquidations.length,
    }),
    mwLive: mw(mwView(), mwChain),
    // One entered market backs the account: the tip lists its factor.
    mwOneMarket: mw(mwView(), {
      ...mwChain,
      markets: [
        {
          market: "weth",
          symbol: "WETH",
          underlying: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
          decimals: 18,
          mtokenBalanceRaw: "10750000000",
          exchangeRate: 0.02,
          supplyUnderlying: MW_COLL / 2693.39,
          borrowBalanceRaw: "0",
          borrowUnderlying: 0,
          priceUsd: 2693.39,
          collateralFactor: 0.8,
          entered: true,
          supplyApr: 0.01,
          borrowApr: null,
        },
      ],
    }),
    mwReading: mw(mwView(), null),
    mwFailed: mw(mwView(), "failed"),
    mwClosedUnread: mw(mwView({ status: "closed", supplies: [], borrows: [], peakBorrows: [] }), null, {
      ...V2_UNREAD,
      read: "failed",
    }),
    mwPeaksUnpriced: mw(
      mwView({ status: "closed", supplies: [], borrows: [], priceByAddress: {}, lastActivityAt: 1_768_953_600 }),
      null,
      { read: "done", timeline: null, replay: null },
    ),
    // The debt's market alone has no price.
    mwDebtUnpriced: mw(
      mwView({
        status: "closed",
        supplies: [],
        borrows: [],
        priceByAddress: { [mwAt("weth")]: 2693.39 },
        lastActivityAt: 1_768_953_600,
      }),
      null,
      { read: "done", timeline: null, replay: null },
    ),
    mwPriced: mw(mwView({ status: "closed", supplies: [], borrows: [], lastActivityAt: 1_768_953_600 }), null, {
      read: "done",
      timeline: null,
      replay: null,
    }),
    v2Unpriced: v2(v2Ended({ priceByMarket: {}, lastActivityAt: 1_768_953_600 }), null, {
      read: "done",
      timeline: null,
      replay: null,
    }),
    mwCount: { text: String(ctokenLife(mwFlows("eth-liquidated-closed")).liquidations), html: "" },
    mwLiquidated: mw(
      mwView({
        wallet: mwLiq.wallet,
        status: "liquidated",
        supplies: [],
        borrows: [],
        peakSupplies: [mwLine("cbbtc", "cbBTC", 8, 0.49999999)],
        peakBorrows: [mwLine("usdt", "USDT", 6, 29700)],
        liquidationCount: 1,
        liquidations: [
          {
            at: mwLiq.events.find((e) => e.context.data.eventType === "liquidation").timestamp,
            symbol: "USDT",
            repaid: 0,
            debtBefore: null,
          },
        ],
        lastActivityAt: mwLiq.events.at(-1).timestamp,
      }),
      null,
      mwFlows("eth-liquidated-closed"),
    ),
    // The same with a line for each market its last life held.
    mwLast: mw(
      mwView({
        wallet: mwLiq.wallet,
        status: "liquidated",
        supplies: [],
        borrows: [],
        ...mwLines("eth-liquidated-closed"),
        liquidationCount: 1,
        liquidations: [],
        lastActivityAt: mwLiq.events.at(-1).timestamp,
      }),
      null,
      mwFlows("eth-liquidated-closed"),
    ),
    v2Live: v2(v2View(), v2Chain),
    // Several assets, one with no oracle price: the read's totals leave it out.
    v2UnpricedSupply: v2(v2View(), {
      ...v2Chain,
      markets: [...v2Chain.markets, v2Market("wbtc", "WBTC", 8, 1, 0, null, 0.7, true)],
    }),
    // One not entered counts for nothing here.
    v2UnpricedApart: v2(v2View(), {
      ...v2Chain,
      markets: [...v2Chain.markets, v2Market("wbtc", "WBTC", 8, 1, 0, null, 0.7, false)],
    }),
    v2UnpricedDebt: v2(v2View(), {
      ...v2Chain,
      markets: v2Chain.markets.map((m) => (m.market === "dai" ? { ...m, priceUsd: null } : m)),
      debtValueUsd: 0,
    }),
    mwUnpriced: mw(mwView(), {
      ...mwChain,
      ...MW_UNPRICED,
    }),
    compoundUnpriced: compound(
      compoundView(),
      compoundLive({
        collateral: [
          { units: 10, price: 3000 },
          { units: 1, price: 0 },
        ],
      }),
    ),
    // Nothing owed.
    v2UnpricedNoDebt: v2(v2View({ borrows: [], peakBorrows: [] }), {
      ...v2Chain,
      markets: [v2Market("wbtc", "WBTC", 8, 1, 0, null, 0.7, true)],
      collateralValueUsd: 0,
      collateralCapacityUsd: 0,
      debtValueUsd: 0,
      healthReplica: null,
    }),
    mwUnpricedNoDebt: mw(mwView({ borrows: [], peakBorrows: [] }), {
      ...mwChain,
      ...MW_UNPRICED,
      debtValueUsd: 0,
      healthFactor: null,
    }),
    compoundUnpricedNoDebt: compound(
      compoundView({ baseAmount: 0 }),
      compoundLive({ borrow: 0, collateral: [{ units: 1, price: 0 }] }),
    ),
    compoundBaseUnpriced: compound(compoundView(), { ...compoundLive(), basePrice: 0, debtValue: 0 }),
    makerUnpricedNoDebt: maker(makerView({ priceUsd: null, collateralUsd: null, art: 0, debtDai: 0 })),
    morphoNoDebt: morpho(morphoView({ borrowed: 0, borrowSharesRaw: "0", currentDebt: null }), {
      ...morphoLive,
      borrowSharesRaw: "0",
      currentDebt: 0,
      ltv: null,
      healthFactor: null,
      healthy: null,
    }),
    // A debt the read finds that the events do not show, on each family.
    // The Pool read failed, and the account has an event after the index's balances.
    aaveDated: aaveOpen({ balancesAsOf: { block: 25_000_000 }, healthFactor: null, chainHfStale: true }, null),
    sparkDated: spark(sparkView({ balancesAsOf: { block: 25_000_000 }, healthFactor: null, chainHfStale: true }), null),
    morphoNoIndex: morpho(morphoView({ currentDebt: null, lastTs: 1_796_600_000 }), undefined),
    morphoStoredIndex: morpho(
      morphoView({
        currentDebt: {
          amount: 20.5,
          accruedAmount: 0.5,
          totalBorrowAssets: "1",
          totalBorrowShares: "1",
          index: { block: 25_000_000, readAt: "2026-12-07T00:00:00.000Z", stale: true },
        },
      }),
      undefined,
    ),
    aaveLaterEvent: aaveOpen({ indexTrails: LATER, healthFactor: null, chainHfStale: true }, null),
    aaveLaterEventClosed: aaveOpen(
      { status: "closed", supplies: [], borrows: [], indexTrails: LATER, healthFactor: null, chainHfStale: true },
      null,
    ),
    sparkLaterEvent: spark(sparkView({ indexTrails: LATER, healthFactor: null, chainHfStale: true }), null),
    sparkLaterEventClosed: spark(
      sparkView({
        status: "closed",
        supplies: [],
        borrows: [],
        indexTrails: LATER,
        healthFactor: null,
        chainHfStale: true,
      }),
      null,
    ),
    aaveUnlisted: aaveOpen({ borrows: [] }, owedChain),
    aaveUnlistedSecond: aaveOpen(
      {},
      { ...owedChain, reserves: [...owedChain.reserves, poolReserve("DAI", DAI, 18, 1)] },
    ),
    aaveUnlistedDust: aaveOpen({ borrows: [] }, { ...owedChain, totalDebtUsd: 0.004 }),
    // Dust of one asset beside a debt that is not; and of one with no price.
    aaveUnlistedDustBeside: aaveOpen(
      {},
      {
        ...owedChain,
        reserves: [poolReserve("DAI", DAI, 18, 12000), { ...poolReserve("USDC", USDC, 6, 0), debtBalanceRaw: "5000" }],
      },
    ),
    aaveUnlistedWei: aaveOpen(
      {},
      {
        ...owedChain,
        reserves: [{ ...poolReserve("wstETH", WSTETH, 18, 0), debtBalanceRaw: "3" }],
      },
    ),
    morphoUnlistedDust: morpho(morphoView(), { ...morphoOwed, borrowSharesRaw: "900000", currentDebt: 0.001 }, null, {
      indexOwes: false,
    }),
    compoundUnlistedWei: compound(cv3Ended({}), {
      ...compoundLive(),
      quoteUnit: "ETH",
      baseSymbol: "WETH",
      baseDecimals: 18,
      borrowBalanceRaw: "2",
    }),
    // A group that borrowed and does not say what it left owing.
    aaveUnlistedUntold: aaveOpen({ borrows: [] }, owedChain, undefined, {
      events: [],
      folders: [{ lastBlock: 24_399_000, stateAfter: { [`supply:${WETH}`]: "1" }, legs: [{ verb: "Borrowed" }] }],
    }),
    aaveUnlistedInRows: aaveOpen({ borrows: [] }, owedChain, undefined, {
      events: [rowOf(24_399_000, { reserve: USDC, debtAfter: "2000" })],
    }),
    aaveUnlistedRepaid: aaveOpen({ borrows: [] }, owedChain, undefined, {
      events: [
        rowOf(24_399_000, { reserve: USDC, debtAfter: "2000" }),
        rowOf(24_399_500, { reserve: USDC, debtAfter: "0" }),
      ],
    }),
    aaveUnlistedInGroup: aaveOpen({ borrows: [] }, owedChain, undefined, {
      events: [],
      folders: [{ lastBlock: 24_399_000, stateAfter: { [`debt:${USDC}`]: "2000000000" } }],
    }),
    aaveUnlistedLater: aaveOpen({ borrows: [] }, owedChain, undefined, {
      events: [rowOf(24_400_001, { reserve: WETH, supplyAfter: "10" })],
    }),
    sparkUnlisted: spark(sparkView({ borrows: [] }), owedChain),
    // 12,000 DAI by its events and 12,000 USDC by the read alone, priced and not.
    aaveUnlistedPriced: aaveOpen({}, bothOwedChain),
    sparkUnlistedPriced: spark(sparkView(), bothOwedChain),
    aaveUnlistedUnpriced: aaveOpen({ priceByAddress: NO_USDC }, bothOwedChain),
    sparkUnlistedUnpriced: spark(sparkView({ priceByAddress: NO_USDC }), bothOwedChain),
    sparkUnlistedClosed: spark(
      sparkView({ status: "closed", supplies: [], borrows: [], healthFactor: null }),
      owedChain,
      life(T0 - 86400 * 100, T0),
    ),
    // One side empty, or not known.
    v2OwesOnly: v2(v2View({ supplies: [] }), v2Chain),
    v2OwesOnlyFailed: v2(v2View({ supplies: [] }), "failed"),
    v2LegUnread: v2(v2View({ supplies: [{ ...v2Supply("eth", "ETH", 18, 10), unread: true }] }), v2Chain),
    v2DebtUnread: v2(v2View({ borrows: [], peakBorrows: [] }), "failed"),
    v2Neither: v2(v2View({ supplies: [], borrows: [], peakBorrows: [] }), {
      ...v2Chain,
      markets: [],
      collateralValueUsd: 0,
      collateralCapacityUsd: 0,
      debtValueUsd: 0,
      healthReplica: null,
    }),
    // An account with no state recorded.
    aaveNoState: aaveOpen({ status: "unread", supplies: [], borrows: [] }, null),
    mwNoState: mw(mwView({ status: "unread", supplies: [], borrows: [], peakBorrows: [] }), "failed"),
    mwOwesOnly: mw(mwView({ supplies: [] }), mwChain),
    mwOwesOnlyFailed: mw(mwView({ supplies: [] }), "failed"),
    dlOwesOnly: dl(dlView("crossings", { supplies: [] }), dlFixture("crossings").chain),
    dlOwesOnlyFailed: dl(dlView("crossings", { supplies: [] }), "failed"),
    dlLender: dl(dlView("crossings", { borrows: [] }), {
      ...dlFixture("crossings").chain,
      borrowValueUsd: 0,
    }),
    v4OwesOnly: v4([v4Debt(1, "borrow", 1000, [0, 1000])], v4Chain(0, 1000)),
    // Its live read finds no collateral, its events' prices still out.
    v4OwesOnlyPrices: v4([v4Debt(1, "borrow", 1000, [0, 1000])], v4Chain(0, 1000), { oracleRead: null }),
    v4SuppliedNotBacking: v4([v4Coll(0, "supply", 1, [1, 0])], v4Chain(1, 0)),
    compoundOwesOnly: compound(compoundView({ collateral: [] }), compoundLive({ collateral: [] })),
    compoundOwesOnlyFailed: compound(compoundView({ collateral: [] }), "failed"),
    morphoOwesOnly: morpho(morphoView({ collateral: 0 }), {
      ...morphoLive,
      collateral: 0,
      collateralRaw: "0",
      collateralValue: 0,
      healthFactor: 0,
    }),
    morphoOwesOnlyFailed: morpho(morphoView({ collateral: 0 }), undefined),
    makerOwesOnly: maker(makerView({ ink: 0, collateralUsd: 0 })),
    v2Unlisted: v2(v2View({ borrows: [], peakBorrows: [] }), v2Owed),
    v2UnlistedClosed: v2(v2Ended({ peakBorrows: [] }), v2Owed),
    mwUnlisted: mw(mwView({ borrows: [], peakBorrows: [] }), {
      ...mwChain,
      markets: [mwOwed("usdc", "USDC", 6, 1179.459222, 1, 0.05)],
    }),
    compoundUnlisted: compound(cv3Ended({}), compoundLive()),
    compoundUnlistedInRows: compound(cv3Ended({}), compoundLive(), null, "failed", {
      events: [rowOf(24_399_000, { baseAfter: "-12000" })],
    }),
    compoundUnlistedInGroup: compound(cv3Ended({}), compoundLive(), null, "failed", {
      events: [],
      folders: [{ lastBlock: 24_399_000, stateAfter: { "base:usdc": "-12000000000" } }],
    }),
    morphoUnlisted: morpho(morphoView(), morphoOwed, null, { indexOwes: false }),
    morphoUnlistedInRows: morpho(morphoView(), morphoOwed, null, {
      indexOwes: false,
      history: { events: [rowOf(24_399_000, { debtAfter: "18.2" })] },
    }),
    morphoUnlistedInGroup: morpho(morphoView(), morphoOwed, null, {
      indexOwes: false,
      history: { events: [], folders: [{ lastBlock: 24_399_000, stateAfter: { debt: "18200000000000000000" } }] },
    }),
    morphoFailed: morpho(morphoView(), { ...morphoLive, chainStale: true }),
    // Repaid since the index's row, with an unpriced supply.
    v2Repaid: v2(v2View(), {
      ...v2Chain,
      markets: [v2Market("wbtc", "WBTC", 8, 1, 0, null, 0.7, true)],
      collateralValueUsd: 0,
      collateralCapacityUsd: 0,
      debtValueUsd: 0,
      healthReplica: null,
    }),
    mwRepaid: mw(mwView(), {
      ...mwChain,
      ...MW_UNPRICED,
      debtValueUsd: 0,
      healthFactor: null,
    }),
    compoundRepaid: compound(compoundView(), compoundLive({ borrow: 0, collateral: [{ units: 1, price: 0 }] })),
    morphoSeized: morpho(morphoView(), { ...morphoLive, collateral: 0, healthFactor: 0 }),
    morphoRepaid: morpho(morphoView(), { ...morphoLive, currentDebt: 0, ltv: null, healthFactor: null, healthy: null }),
    makerUnpriced: maker(makerView({ priceUsd: null, collateralUsd: null })),
    morphoUnpriced: morpho(morphoView(), { ...morphoLive, ltv: null, healthFactor: null, collateralValue: 0 }),
    v2Reading: v2(v2View(), null),
    v2Failed: v2(v2View(), "failed"),
    v2Lender: v2(v2View({ borrows: [], peakBorrows: [] }), {
      ...v2Chain,
      markets: v2Chain.markets.filter((m) => m.market !== "dai"),
      debtValueUsd: 0,
      healthReplica: null,
    }),
    v2Closed: v2(
      v2Ended({
        peakSupplies: [v2Peak("eth", "ETH", 18, 714.07)],
        peakBorrows: [v2Peak("dai", "DAI", 18, 100000)],
        lastActivityAt: V2_FLOWS.find((x) => x.name === "closed-repaid-transfers").events.at(-1).timestamp,
      }),
      null,
      v2Flows("closed-repaid-transfers"),
    ),
    // The peaks are since it was last opened.
    v2ClosedLast: v2(
      v2Ended({
        peakSupplies: [v2Peak("eth", "ETH", 18, 714.07)],
        peakBorrows: [v2Peak("dai", "DAI", 18, 100000)],
        lastActivityAt: V2_FLOWS.find((x) => x.name === "closed-repaid-transfers").events.at(-1).timestamp,
      }),
      null,
      {
        ...v2Flows("closed-repaid-transfers"),
        told: {
          read: "done",
          life: ctokenLife(v2Flows("closed-repaid-transfers")),
          endedInLiquidation: false,
          lastPeaks: true,
        },
      },
    ),
    v2Withheld: v2(v2Ended({ peakSupplies: [], peakBorrows: [], peakWithheld: true }), null, {
      read: "done",
      timeline: null,
      replay: null,
    }),
    // The same account with a liquidation in its first life (Jun 2021): the
    // note dates it, and the outcome is the last life's.
    v2ClosedLiqBefore: v2(
      v2Ended({
        everLiquidated: true,
        liquidationCount: 1,
        liquidations: [{ at: V2_FLOWS.find((x) => x.name === "closed-repaid-transfers").events[0].timestamp + 3600 }],
        peakSupplies: [v2Peak("eth", "ETH", 18, 714.07)],
        peakBorrows: [v2Peak("dai", "DAI", 18, 100000)],
        lastActivityAt: V2_FLOWS.find((x) => x.name === "closed-repaid-transfers").events.at(-1).timestamp,
      }),
      null,
      v2Flows("closed-repaid-transfers"),
    ),
    // An account emptied and filled again an hour later: two lives. One
    // seized empty and filled again in the same block: the seizure stays with
    // the life it ended.
    ctokenRestart: {
      text: JSON.stringify({
        hour: ctokenLives(
          ctRows([
            [T0, 1, "supply", 10, 0],
            [T0 + 100, 2, "redeem", 0, 0],
            [T0 + 3700, 3, "supply", 5, 0],
          ]),
        ).length,
        block: (({ from, liquidations, reopened }) => ({ from: from - T0, liquidations, reopened }))(
          ctLife([
            [T0, 1, "supply", 10, 5],
            [T0 + 600, 2, "liquidation", 0, 0],
            [T0 + 600, 2, "supply", 3, 0],
          ]),
        ),
      }),
      html: "",
    },
    // eth-era-liquidated: two liquidations, in two transactions.
    ctokenCount: {
      text: String(ctokenLife({ read: "done", replay: v2Flows("eth-era-liquidated").replay }).liquidations),
      html: "",
    },
    // liquidated-protocol-share: the liquidation left its USDT debt at dust
    // and 29.77 DAI supplied, so it is open with no debt.
    v2Survivor: v2(
      v2View({
        everLiquidated: true,
        liquidationCount: 1,
        supplies: [v2Supply("dai", "DAI", 18, 29.767412112123754)],
        borrows: [],
        peakSupplies: [v2Peak("dai", "DAI", 18, 1000)],
        peakBorrows: [v2Peak("usdt", "USDT", 6, 600)],
        liquidations: [{ at: 1_773_920_831, symbol: "USDT", repaid: 0, debtBefore: null }],
        priceByMarket: { dai: 0.99990116, usdt: 0.99964 },
      }),
      {
        ...v2Chain,
        markets: [v2Market("dai", "DAI", 18, 29.767412112123754, 0, 0.99990116, 0.77, true)],
        collateralValueUsd: 29.76,
        collateralCapacityUsd: 22.92,
        debtValueUsd: 0,
        liquidityUsd: 22.92,
        healthReplica: null,
      },
      v2Flows("liquidated-protocol-share"),
    ),
    v2ClosedUnread: v2(v2Ended({ peakSupplies: [v2Peak("eth", "ETH", 18, 10)], peakBorrows: [] }), null, {
      ...V2_UNREAD,
      read: "failed",
      told: { read: "failed", life: null, endedInLiquidation: false, peaks: null, ask: () => {} },
    }),
    // An event page opened by place, where nothing asks for the life; and a
    // history read in the place of the server's sum.
    ...Object.fromEntries(
      [
        ["Unasked", { asked: false, waited: false }],
        ["Instead", { asked: true, waited: false }],
        ["Waited", { asked: true, waited: true }],
      ].flatMap(([k, how]) => {
        const flows = {
          read: "reading",
          timeline: null,
          replay: null,
          told: { read: "reading", life: null, endedInLiquidation: false, ask: () => {}, ...how },
        };
        const once = { everLiquidated: true, liquidationCount: 1 };
        return [
          [`v2Closed${k}`, v2(v2Ended(once), null, flows)],
          [`v2Open${k}`, v2(v2View(once), v2Chain, flows)],
        ];
      }),
    ),
    v2ClosedReading: v2(v2Ended({ peakSupplies: [v2Peak("eth", "ETH", 18, 10)], peakBorrows: [] }), null),
    sparkParts: familyParts(useSparkCardSlots, severalProps),
    sparkBareParts: familyParts(useSparkCardSlots, {
      ...severalProps,
      v: { ...severalProps.v, ...BEHIND },
      chain: bareChain,
    }),
    aaveBareParts: familyParts(useAaveV3CardSlots, {
      ...severalProps,
      v: { ...severalProps.v, ...BEHIND, market: "core" },
      receipts: true,
      chain: bareChain,
    }),
    sparkOneCollParts: familyParts(useSparkCardSlots, oneCollProps({ chain: sparkChain, captions: RATE })),
    aaveOneCollParts: familyParts(useAaveV3CardSlots, oneCollProps({ receipts: true })),
    sparkTrailing,
    compoundLive: compound(compoundView(), compoundLive()),
    compoundLender: compound(
      compoundView({ baseAmount: 50000, collateral: [], peak: { collateral: [], lentBase: 50000, borrowedBase: 0 } }),
      compoundLive({ collateral: [], borrow: 0, supply: 50000 }),
    ),
    // An absorb left the account lending: open, no debt, the note says how
    // its borrowing ended; borrowed again and repaid, or on a history not
    // read, the note dates the absorb.
    ...Object.fromEntries(
      [
        ["compoundSurvivor", cv3Replay("usdt-unlogged")],
        ["compoundSurvivorRepaid", cv3Later(cv3Replay("usdt-unlogged"), [-100, 9])],
        ["compoundSurvivorUnread", null],
      ].map(([k, replay]) => [
        k,
        compound(
          compoundView({
            baseAmount: 50000,
            collateral: [],
            everLiquidated: true,
            liquidationCount: 1,
            lastLiquidationAt: T0 - 86400 * 30,
            peak: { collateral: [cv3Weth(20)], lentBase: 50000, borrowedBase: 40000 },
          }),
          compoundLive({ collateral: [], borrow: 0, supply: 50000 }),
          replay,
        ),
      ]),
    ),
    endedBorrowing: {
      text: JSON.stringify({
        v2: ctokenEndedInLiquidation(v2Flows("liquidated-protocol-share")),
        // Its liquidation at block 25602701 left debt, which its owner repaid.
        moonwell: ctokenEndedInLiquidation(mwFlows("eth-liquidated-closed", 25_602_701)),
        moonwellThenRepaid: ctokenEndedInLiquidation(mwFlows("eth-liquidated-closed")),
        partThenRepaid: ctokenEndedInLiquidation({
          read: "done",
          replay: ctRows([
            [1, 1, "borrow", 9, 5],
            [2, 2, "liquidation", 7, 3],
            [3, 3, "repay", 7, 1],
          ]),
        }),
        reading: ctokenEndedInLiquidation({ read: "reading", replay: null }),
      }),
      html: "",
    },
    compoundPastPoint: compound(compoundView({ baseAmount: -27000 }), compoundLive({ borrow: 27000 })),
    compoundReading: compound(compoundView(), null),
    compoundFailed: compound(compoundView(), {
      ...compoundLive({ collateral: [], borrow: 0 }),
      borrowCapacity: 0,
      liquidationCapacity: 0,
      chainStale: true,
    }),
    compoundClosed: compound(cv3Ended({}), null, cv3Replay("usdc-repaid")),
    compoundLiquidated: compound(
      cv3Ended({
        status: "liquidated",
        everLiquidated: true,
        liquidationCount: 1,
        peak: { collateral: [cv3Weth(27.5)], lentBase: 5000, borrowedBase: 40000 },
      }),
      null,
      cv3Replay("usdc-absorbed"),
    ),
    // Emptied by the absorption, by a later row of its block, and later that day.
    ...Object.fromEntries(
      Object.entries({ compoundAbsorbedLast: null, compoundAbsorbedSameBlock: 0, compoundAbsorbedSameDay: 60 }).map(
        ([state, gap]) => {
          const replay = cv3Replay("usdc-absorbed");
          const at = replay.replayed.findLastIndex((r) => r.ev.kind === "absorb_debt");
          const absorb = replay.replayed[at];
          const empty = (r, o) => ({ ...r, base: 0, legs: [], ev: { ...r.ev, ...o } });
          const held = { ...absorb, base: gap == null ? 0 : absorb.base || 5 };
          const replayed = [...replay.replayed.slice(0, at), held];
          if (gap != null) replayed.push(empty(absorb, { id: "later", ts: absorb.ev.ts + gap, kind: "withdraw" }));
          return [
            state,
            compound(cv3Ended({ status: "liquidated", everLiquidated: true, liquidationCount: 1 }), null, {
              ...replay,
              replayed,
            }),
          ];
        },
      ),
    ),
    compoundClosedUnread: compound(cv3Ended({}), null, null),
    compoundClosedFailed: compound(cv3Ended({}), null, null, "failed"),
    // The card's panel rows on each lane: Ethereum's page reads the rate and
    // holds the risk rows; Base's draws as before.
    cv3Lanes: {
      text: JSON.stringify(
        Object.fromEntries(
          ["compound", "compound-base", "compound-v3-arbitrum"].map((session) => {
            const panel = (live) => {
              let card;
              function Probe() {
                card = useCompoundCardSlots({ v: compoundView(), surface: "detail", live, session, exports: null });
                return null;
              }
              renderToStaticMarkup(h(Probe));
              return card.panel[1].map((r) => r.id);
            };
            return [session, { out: panel(null), answered: panel(compoundLive()) }];
          }),
        ),
      ),
      html: "",
    },
    compoundClosedReading: compound(cv3Ended({}), null, null, "reading"),
    // weth-repaid: emptied, then a second life opened and closed on 1 Oct 2026.
    compoundLast: (() => {
      const replay = cv3Replay("weth-repaid");
      return compound(cv3Ended({ ...cv3Lines("weth", replay) }), null, replay);
    })(),
    compoundReopened: compound(cv3Ended({}), null, cv3Replay("weth-repaid")),
    // usdt-unlogged: the index says liquidated; the replay keeps 9.53 USDT
    // after the absorb, so no event ends its life.
    compoundUnended: compound(
      cv3Ended({ status: "liquidated", everLiquidated: true, liquidationCount: 1, lastLiquidationAt: T0 - 86400 * 30 }),
      null,
      cv3Replay("usdt-unlogged"),
    ),
    sparkHeading: sparkHeading(),
    makerLive: maker(makerView()),
    // A view with no rho read: the debt counts the fee up to the last drip.
    makerNoRho: maker(makerView({ drip: null })),
    makerWalletStored: makerWallet(null),
    makerWalletHead: makerWallet(makerView()),
    makerClosed: maker(
      makerView({ status: "closed", ink: 0, art: 0, debtDai: 0, collateralUsd: 0, lastActivityAt: T0 + 86400 * 14 }),
      makerReplayed,
    ),
    makerUrn: maker(makerUrn),
    makerUrnNotice: notice(makerUrn, 1.25),
    makerMoved: notice(makerView(), 1.45),
    makerCeilingBinds: makerCeiling(5_000),
    makerCeilingFull: makerCeiling(0),
    makerCeilingClear: makerCeiling(20_000),
    makerSystemBinds: maker(
      makerView({ lineDai: 2e6, ilkDebtDai: 1e6, systemLineDai: 5_000_004_000, systemDebtDai: 5e9 }),
    ),
    makerUnread: maker(makerView({ source: "api", matRatio: undefined, stabilityFeeApr: undefined })),
    makerNoDebtUnread: maker(makerView({ ...NO_DEBT, source: "api" })),
    makerAuctionsOff: notice(makerView({ auction: { stopped: 1 } }), 1.5),
    makerNoDebtAuctionsOff: notice(makerView({ ...NO_DEBT, auction: { stopped: 3 } }), 1.45),
    makerNoDebtQuiet: notice(makerView(NO_DEBT), 1.45),
    makerReturned: maker(makerEnded, makerGrabbed, auction()),
    makerShort: maker(makerEnded, makerGrabbed, auction({ leftoverInk: "0", shortfallDai: "640.5" })),
    makerRunning: maker(makerEnded, makerGrabbed, auction({ settled: false })),
    makerOldAuction: maker(makerEnded, makerGrabbed, new Map([[GRAB_TX, { kind: "not-read", txHash: GRAB_TX }]])),
    makerMovedOut: ended("closed", [OPENED, mrow(1, T0, -10, -9000, 0, 0, "fork")]),
    makerEmptiedAfter: ended("liquidated", [OPENED, PART_GRAB, mrow(2, T0, -6, 0, 0, 0)]),
    makerMovedAfter: ended("liquidated", [OPENED, PART_GRAB, mrow(2, T0, -6, 0, 0, 0, "fork")]),
    makerReturnedTaken: ended(
      "liquidated",
      [
        OPENED,
        { ...mrow(1, T0 - 86400 * 30, -10, -9000, 0, 0, "grab"), tx: GRAB_TX },
        { ...mrow(2, T0, 2.5, 0, 2.5, 0), returned: true },
        mrow(3, T0, -2.5, 0, 0, 0),
      ],
      auction(),
    ),
    // A second life its owner closed, after a liquidation ended the first.
    makerReopened: ended("liquidated", [...REOPENED, mrow(3, T0, -5, -1000, 0, 0)], auction()),
    // The second life ended in a liquidation too.
    makerReopenedSeized: ended(
      "liquidated",
      [...REOPENED, { ...mrow(3, T0, -5, -1000, 0, 0, "grab"), tx: GRAB_TX_2 }],
      TWO_AUCTIONS,
    ),
    makerReopenedOpen: maker(makerView({ everLiquidated: true }), replayRows(REOPENED), auction()),
    makerSeizedTwice: ended("liquidated", SEIZED_TWICE, TWO_AUCTIONS),
    makerSeizedTwiceOpen: maker(
      makerView({ everLiquidated: true }),
      replayRows([...SEIZED_TWICE, mrow(3, T0, 5, 1000, 5, 1000)]),
      TWO_AUCTIONS,
    ),
    // No minimum with the auction: the collateral type's at the block, or none.
    makerMinimumAtBlock: maker(
      makerEnded,
      makerGrabbed,
      auction({ mat: null }),
      new Map([[24_000_001, { block: 24_000_001, mat: 1.7 }]]),
    ),
    makerMinimumUnread: maker(makerEnded, makerGrabbed, auction({ mat: null })),
    makerWaiting: notice(makerEnded, null, 2.5),
    makerNotWaiting: notice(makerEnded, null, 0),
    // A trace under the status's dust line is an emptied vault.
    makerTrace: ended("closed", [OPENED, mrow(1, T0, -10, -9000, 1e-7, 0)]),
    makerLiquidatedUnread: maker(makerEnded),
    makerLedgerReading: ledger("reading"),
    makerLedgerFailed: ledger("failed"),
    makerQuiet: notice(makerView(), 1.5),
    makerUnder: maker(makerView({ priceUsd: 1400, collateralUsd: 14000 })),
    makerCapped: maker(makerView({ priceCap: { capUsd: 3000, oracleUsd: 3500 } })),
    polarisLive: await polaris("sample", "usdp", "2420"),
    polarisWait: await polaris("sample", "usdp", "2420", true),
    polarisUnread: await polaris("unread", "usdp", "2420"),
    polarisBelow: await polaris("below", "usdp", "2420"),
    polarisOther: await polaris("other-minimum", "usdp", "2420"),
    polarisOwed: await polaris("owed", "usdp", "2420"),
    polarisLiquidated: await polaris("liquidated", "usdp", "31477"),
    makerNoDebt: maker(makerView(NO_DEBT)),
    makerLiquidated: maker(
      makerView({ status: "liquidated", ink: 0, art: 0, debtDai: 0, collateralUsd: 0, everLiquidated: true }),
      makerGrabbed,
    ),
    makerClosedUnread: maker(
      makerView({ status: "closed", ink: 0, art: 0, debtDai: 0, collateralUsd: 0, lastActivityAt: T0 + 86400 * 14 }),
    ),
    morphoLedgerReading: morphoLedger("reading"),
    morphoLedgerFailed: morphoLedger("failed"),
    sparkLive: spark(sparkView(), sparkChain),
    // Two supplies back the debt and a third does not: the Collateral press
    // opens both and the one that is not collateral under its own label.
    sparkUnpriced: spark(sparkView(SEVERAL_UNPRICED), sparkChain),
    aaveUnpriced: aaveOpen(SEVERAL_UNPRICED),
    aavePriced: aaveOpen({}),
    // The price read failed: the Pool's totals stand.
    aavePricesFailed: aaveOpen({ ...SEVERAL_UNPRICED, priceByAddress: {} }),
    aaveUnread: aaveOpen({}, null),
    aaveUnpricedNoDebt: aaveOpen({ ...SEVERAL_UNPRICED, borrows: [] }, { ...sparkChain, ...POOL_NO_DEBT }),
    aaveUnpricedDebt: aaveOpen({ priceByAddress: { [WETH]: 3000 } }, { ...sparkChain, totalDebtUsd: 0 }),
    aaveRepaid: aaveOpen({}, { ...sparkChain, ...POOL_NO_DEBT }),
    // The Pool counts nothing behind the debt and still lists a supply row: the
    // events' collateral stands, or the supply shown is not collateral.
    ...Object.fromEntries(
      [
        ["aaveSeized", undefined],
        ["aaveUnbacked", new Set([WETH.toLowerCase()])],
      ].map(([name, notCollateral]) => [
        name,
        aaveOpen({ healthFactor: 0 }, { ...sparkChain, ...POOL_DUST_LEFT }, notCollateral),
      ]),
    ),
    aaveEmptied: aaveOpen({ healthFactor: null }, { ...sparkChain, ...POOL_NO_DEBT, totalCollateralUsd: 0 }),
    sparkEmptied: spark(sparkView({ healthFactor: null }), { ...sparkChain, ...POOL_NO_DEBT, totalCollateralUsd: 0 }),
    sparkUnpricedNoDebt: spark(sparkView({ ...SEVERAL_UNPRICED, borrows: [] }), { ...sparkChain, ...POOL_NO_DEBT }),
    sparkSeveral: spark(
      sparkView({
        supplies: [reserve("WETH", WETH, 18, 10), reserve("wstETH", WSTETH, 18, 2), reserve("USDC", USDC, 6, 5000)],
        priceByAddress: { [WETH]: 3000, [WSTETH]: 3600, [USDC]: 1, [DAI]: 1 },
      }),
      sparkChain,
      null,
      { notCollateral: new Set([USDC]) },
    ),
    // A closed account that supplied two assets at its peak: their peaks open
    // from the headline.
    sparkClosedPeaks: spark(
      sparkView({
        status: "closed",
        supplies: [],
        borrows: [],
        healthFactor: null,
        chainHfStale: true,
        peakSupplies: [reserve("WETH", WETH, 18, 12), reserve("wstETH", WSTETH, 18, 3)],
        priceByAddress: { [WETH]: 3000, [WSTETH]: 3600, [DAI]: 1 },
      }),
      null,
      life(T0 - 86400 * 100, T0),
    ),
    // The Pool read is out: the health factor waits, the glance dims.
    sparkReading: spark(sparkView({ chainHfStale: true, hfRead: "reading", healthFactor: null }), null),
    // The Pool read failed or came back stale: the page passes no chain.
    sparkUnread: spark(sparkView({ chainHfStale: true, hfRead: "unread", healthFactor: null }), null, null, {
      captions: null,
    }),
    // Closed, with two supplies at their peaks and one debt.
    sparkPeaks: spark(
      sparkView({
        status: "closed",
        supplies: [],
        borrows: [],
        healthFactor: null,
        chainHfStale: true,
        peakSupplies: [reserve("WETH", WETH, 18, 12), reserve("USDC", USDC, 6, 2500)],
      }),
      null,
    ),
    sparkTransferred: spark(
      sparkView({ status: "closed", supplies: [], borrows: [], healthFactor: null, chainHfStale: true }),
      null,
      null,
      { ended: positionText("ended_transfer_out") },
    ),
    // No debt: the debt side and the debt's figures drop out.
    sparkNoDebt: spark(sparkView({ borrows: [], healthFactor: null }), {
      ...sparkChain,
      totalDebtUsd: 0,
      healthFactor: null,
      debtAssetCount: 0,
    }),
    // A supply that backs no borrowing beside one that does, and alone.
    sparkApart: spark(
      sparkView({ supplies: [reserve("WETH", WETH, 18, 10), reserve("USDC", USDC, 6, 2500)] }),
      sparkChain,
      null,
      {
        notCollateral: new Set([USDC]),
      },
    ),
    sparkApartSeveral: spark(
      sparkView({
        supplies: [reserve("WETH", WETH, 18, 10), reserve("USDC", USDC, 6, 2500), reserve("DAI", DAI, 18, 2700)],
      }),
      sparkChain,
      null,
      { notCollateral: new Set([USDC, DAI]) },
    ),
    sparkSuppliedOnly: spark(
      sparkView({ supplies: [reserve("USDC", USDC, 6, 2500)], borrows: [], healthFactor: null }),
      { ...sparkChain, totalCollateralUsd: 0, totalDebtUsd: 0, healthFactor: null, availableBorrowsUsd: 0 },
      null,
      { notCollateral: new Set([USDC]) },
    ),
    // Closed, its rows grouped: no lives, the first event's date alone.
    sparkClosedUnread: spark(
      sparkView({ status: "closed", supplies: [], borrows: [], healthFactor: null, chainHfStale: true }),
      null,
      null,
      { openedAt: T0 - 86400 * 214 },
    ),
    morphoLive: morpho(morphoView(), morphoLive),
    // A 4.76% fall to the line: one place under 10%, as the event card states it.
    morphoNearLine: morpho(morphoView(), { ...morphoLive, healthFactor: 1.05 }),
    morphoAtLine: morpho(morphoView(), { ...morphoLive, healthFactor: 1.0004 }),
    morphoNoDebt: morpho(morphoView({ borrowed: 0, borrowSharesRaw: "0", currentDebt: null }), {
      ...morphoLive,
      borrowSharesRaw: "0",
      currentDebt: 0,
      ltv: 0,
      healthFactor: null,
    }),
    // The live read ended with nothing fresh.
    morphoLiveEmpty: morpho(morphoViewFromLive(morphoNothing, "0xm", morphoView()), morphoNothing, null, {
      liveEmpty: true,
    }),
    // A row open for its supply alone, and an empty read from before its newest event.
    morphoReadBehind: morpho(morphoViewFromLive(morphoNothing, "0xm", morphoView()), morphoNothing),
    morphoUnread: morpho(morphoView(), undefined),
    // Past the line, and liquidated twice before.
    morphoPast: morpho(
      morphoView({ everLiquidated: true }),
      {
        ...morphoLive,
        oraclePrice: 0.95,
        collateralValue: 19,
        maxBorrow: 17.955,
        ltv: 18.2 / 19,
        healthFactor: 0.9865,
      },
      null,
      { liquidationCount: 2 },
    ),
    // The whole history read: the last one is dated.
    morphoPastDated: morpho(
      morphoView({ everLiquidated: true }),
      morphoLive,
      morphoLife({ from: T0 - 86400 * 400, to: null, seizures: 3, seizedAt: T0 - 86400 * 200 }),
      { liquidationCount: 3 },
    ),
    // Liquidated before, on a page that does not hold the whole history.
    morphoOnceLiquidated: morpho(morphoView({ everLiquidated: true }), undefined),
    morphoPt: morpho(morphoView({ collateralSymbol: "PT-sUSDE-27MAR2025" }), morphoLive),
    morphoLiquidated: morpho(morphoView({ ...morphoEnded, status: "liquidated", everLiquidated: true }), undefined),
    // Each way a position ends: the rows after the last seizure say which.
    ...Object.fromEntries(
      Object.entries({
        morphoEmptied: ["liquidation"],
        morphoLiqRepaid: ["liquidation", "repay", "withdraw_collateral"],
        morphoLiqWithdrew: ["liquidation", "withdraw_collateral"],
        morphoLiqClosed: ["liquidation", "repay"],
      }).map(([state, kinds]) => [
        state,
        morpho(morphoView({ ...morphoEnded, status: "liquidated", everLiquidated: true }), undefined, null, {
          events: kinds.map(morphoRow),
          liquidationCount: 1,
        }),
      ]),
    ),
    // Liquidated 200 days before the owner closed it, the whole history read.
    morphoLiqLater: morpho(
      morphoView({ ...morphoEnded, status: "liquidated", everLiquidated: true }),
      undefined,
      morphoLife({ from: T0 - 86400 * 400, seizures: 3, seizedAt: T0 - 86400 * 200 }),
      { events: ["liquidation", "repay", "withdraw_collateral"].map(morphoRow), liquidationCount: 3 },
    ),
    // The rows in hand hold no liquidation, and the lives are not read.
    morphoLiqUndated: morpho(
      morphoView({ ...morphoEnded, status: "liquidated", everLiquidated: true }),
      undefined,
      null,
      { events: ["repay", "withdraw_collateral"].map(morphoRow) },
    ),
    morphoNeverBorrowed: morpho(morphoView({ ...morphoEnded, status: "closed", peakBorrowed: 0 }), undefined),
    morphoClosedOwed: morpho(morphoView({ ...morphoEnded, status: "closed", peakDebtOwed: 21.4 }), undefined),
    morphoCostReceipt: morphoBorrowRateAndCostProv(0.04, {
      debt: 18.2,
      cost: 18.2 * Math.expm1(0.04),
      loanSymbol: "WETH",
    }),
    morphoClosed: morpho(
      morphoView({ status: "closed", collateral: 0, borrowed: 0, borrowSharesRaw: "0", currentDebt: null }),
      null,
      morphoLife(),
    ),
    morphoClosedUnread: morpho(morphoView({ ...morphoEnded, status: "closed" }), undefined, morphoLife()),
    morphoClosedRead: morpho(
      morphoView({ ...morphoEnded, status: "closed" }),
      { ...morphoLive, collateral: 0, currentDebt: 0, maxBorrow: 0, ltv: null, healthFactor: null, currentSupply: 0 },
      morphoLife(),
    ),
    // Liquidated, emptied, opened again, then repaid.
    morphoReopened: morpho(
      morphoLastLifeView(
        morphoView({ ...morphoEnded, status: "liquidated", everLiquidated: true, peakCollateral: 90 }),
        morphoLife({ reopened: true, before: { seizures: 2, last: T0 - 86400 * 200 } }),
      ),
      { ...morphoLive, collateral: 0, currentDebt: 0, maxBorrow: 0, ltv: null, healthFactor: null, currentSupply: 0 },
      morphoLife({ reopened: true, before: { seizures: 2, last: T0 - 86400 * 200 } }),
      { liquidationCount: 2 },
    ),
    morphoReopenedOpen: morpho(
      morphoView({ everLiquidated: true }),
      morphoLive,
      morphoLife({ to: null, reopened: true, before: { seizures: 1, last: T0 - 86400 * 200 } }),
      { liquidationCount: 1 },
    ),
    morphoSupplyOnly: morphoSupplies(null),
    morphoSupplyRepaid: morphoSupplies(morphoView({ ...morphoEnded, status: "closed", peakDebtOwed: 21.4 })),
    morphoSupplyLiquidated: morphoSupplies(
      morphoView({ ...morphoEnded, status: "liquidated", everLiquidated: true, peakDebtOwed: 21.4, badDebt: 3 }),
      morphoLife({ seizures: 1 }),
      [morphoRow("liquidation", 0)],
    ),
    // The index's row is open for the supply alone.
    morphoSupplyRowOpen: morphoSupplies(morphoView({ ...morphoEnded, peakDebtOwed: 21.4 })),
    morphoSupplyRowOpenUnread: morpho(morphoView(morphoEnded), undefined, morphoLife()),
    morphoSupplyUnlisted: morphoSupplies(morphoView(), morphoLife({ to: null })),
    aaveLive: aaveLive(),
    // Every supply seized, 6.86 DAI still owed; and reads that say otherwise.
    ...Object.fromEntries(
      [
        ["Bare", NO_COLLATERAL, POOL_NO_COLLATERAL],
        ["BareUnread", { ...NO_COLLATERAL, healthFactor: null, chainHfStale: true }, null],
        ["BareStale", { ...NO_COLLATERAL, chainHfStale: true }, { ...POOL_NO_COLLATERAL, chainStale: true }],
        // The index's rows trail the Pool: a supply not accrued yet, and one it still lists.
        ["AheadSafe", { ...NO_COLLATERAL, healthFactor: 1.5 }, { ...POOL_AHEAD, healthFactor: 1.5 }],
        ["AheadPast", { ...NO_COLLATERAL, healthFactor: 0.9 }, { ...POOL_AHEAD, healthFactor: 0.9 }],
        ["BareBehind", { healthFactor: 0 }, POOL_NO_COLLATERAL],
      ].flatMap(([name, o, pool]) => {
        const read = pool && { ...sparkChain, ...pool };
        return [
          [`spark${name}`, spark(sparkView(o), read)],
          [`aave${name}`, aaveOpen(o, read && { ...read, pool: "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2" })],
        ];
      }),
    ),
    aaveClosed: aaveClosed(T0 - 86400 * 214),
    aaveClosedUnread: aaveClosed(null),
    sparkClosed: spark(
      sparkView({ status: "closed", supplies: [], borrows: [], healthFactor: null, chainHfStale: true }),
      null,
      life(T0 - 86400 * 100, T0),
    ),
    // Opened twice and closed by its owner; liquidated the first time.
    sparkReopened: spark(
      sparkView({
        status: "closed",
        supplies: [],
        borrows: [],
        healthFactor: null,
        chainHfStale: true,
        liquidationCount: 1,
      }),
      null,
      life(T0 - 86400 * 100, T0, { opened: 2 }),
      { liquidations: [{ at: T0 - 86400 * 300 }] },
    ),
    // Its lives not read, liquidated at some point: the served word either way.
    ...Object.fromEntries(
      ["closed", "liquidated"].map((status) => [
        `sparkUnreadLives_${status}`,
        spark(
          sparkView({
            status,
            supplies: [],
            borrows: [],
            healthFactor: null,
            chainHfStale: true,
            liquidationCount: 2,
          }),
          null,
          null,
        ),
      ]),
    ),
    // Liquidated within its last life, then emptied by its owner.
    sparkLiquidatedThenClosed: spark(
      sparkView({
        status: "liquidated",
        supplies: [],
        borrows: [],
        healthFactor: null,
        chainHfStale: true,
        liquidationCount: 1,
      }),
      null,
      life(T0 - 86400 * 100, T0, { liquidatedAt: T0 - 86400 * 5 }),
      { liquidations: [{ at: T0 - 86400 * 5 }] },
    ),
    // Open again after a liquidation.
    sparkReopenedOpen: spark(sparkView({ liquidationCount: 1 }), sparkChain, null, {
      liquidations: [{ at: T0 - 86400 * 300 }],
    }),
  }),
);
