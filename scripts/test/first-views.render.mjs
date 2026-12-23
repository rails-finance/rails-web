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
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { SparkFirstView } = await import("@/components/protocol/spark/spark-first-view");
const { useSparkCardSlots } = await import("@/components/protocol/spark/spark-position-card");
const { positionSegments } = await import("@/lib/shared/position-name");
const { MorphoFirstView, MorphoSupplyFirstView } = await import("@/components/protocol/morpho/morpho-first-view");
const { AaveV3FirstView } = await import("@/components/protocol/aave-v3/aave-v3-first-view");
const { positionText } = await import("@/lib/spark/event-templates");
const { sparkClosedLives } = await import("@/lib/spark/lives");
const { MakerdaoFirstView } = await import("@/components/protocol/makerdao/makerdao-first-view");
const { makerVaultNotice } = await import("@/components/protocol/makerdao/makerdao-vault-lines");
const { MakerLedgerProvider } = await import("@/components/protocol/makerdao/makerdao-ledger");
const { MakerFlowsSettledContext } = await import("@/lib/makerdao/flow-prices");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { LedgerCell } = await import("@/components/shared/event-ledger");
const { replayMaker } = await import("@/lib/makerdao/flows");
const { firstViewFromCard } = await import("@/components/shared/first-view/slots");
const { useAaveV3CardSlots } = await import("@/components/protocol/aave-v3/aave-v3-position-card");
const { aaveFamilyFirstViewSlots } = await import("@/components/protocol/aave-family/aave-family-first-view");
const { aaveFamilyFirstViewWords } = await import("@/lib/aave-family/first-view-words");
const { MorphoLedgerProvider } = await import("@/components/protocol/morpho/morpho-ledger");
const { MorphoFlowsSettledContext } = await import("@/lib/morpho/timeline-neighbours");
const h = React.createElement;

const draw = (el) => {
  const html = renderToStaticMarkup(el);
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return { text, html };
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
const spark = (v, chain, lives = null, more = {}) =>
  draw(
    h(SparkFirstView, {
      v,
      chain,
      lives,
      captions: RATE,
      priceAssets: [{ symbol: "WETH", price: 3000 }],
      menu: null,
      ...more,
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
      lives: null,
      openedAt,
      priceAssets: [],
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

// A Maker ETH-A vault read live at a 150% minimum.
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
    rate: "1.1",
    debtDai: 9900,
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
// A card's Collateral cell with no flows model, the read out or finished.
const ledger = (settled) =>
  draw(
    h(
      FlowFocusContext.Provider,
      { value: { store: { subscribe: () => () => {}, get: () => null }, model: null, events: [] } },
      h(
        MakerFlowsSettledContext.Provider,
        { value: settled },
        h(
          MakerLedgerProvider,
          { eventId: "x", eventTs: T0 },
          h(LedgerCell, { label: "Collateral", side: "collateral" }, "10 ETH"),
        ),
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

// A Morpho card's Collateral cell with no flows model, the read out or finished.
const morphoLedger = (settled) =>
  draw(
    h(
      FlowFocusContext.Provider,
      { value: { store: { subscribe: () => () => {}, get: () => null }, model: null, events: [] } },
      h(
        MorphoFlowsSettledContext.Provider,
        { value: settled },
        h(
          MorphoLedgerProvider,
          { eventId: "x", eventTs: T0 },
          h(LedgerCell, { label: "Collateral", side: "collateral" }, "10 ETH"),
        ),
      ),
    ),
  );

// A SparkLend account opened, emptied, then touched again two days on with
// nothing in it (a collateral toggle on an empty reserve): one life.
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
 *  no heading and no ⋯. */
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
const sparkTrailing = sparkClosedLives([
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
  panel: [[], [{ id: "not-collateral", label: "Supplied, not collateral", value: "$5,000" }]],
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
        besides: x.assetsPart.besides.map((b) => [b.id, b.label, b.body]),
      }
    : { hook: x.hook, none: true },
);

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
      protocol: { icon: "spark", name: "SparkLend" },
      chain: null,
      figures: [],
      lives: null,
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
    assetsParts,
    sparkParts: familyParts(useSparkCardSlots, severalProps),
    sparkOneCollParts: familyParts(useSparkCardSlots, oneCollProps({ chain: sparkChain, captions: RATE })),
    aaveOneCollParts: familyParts(useAaveV3CardSlots, oneCollProps({ receipts: true })),
    sparkTrailing,
    sparkHeading: sparkHeading(),
    makerLive: maker(makerView()),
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
    makerLedgerReading: ledger(false),
    makerLedgerFailed: ledger(true),
    makerQuiet: notice(makerView(), 1.5),
    makerUnder: maker(makerView({ priceUsd: 1400, collateralUsd: 14000 })),
    makerCapped: maker(makerView({ priceCap: { capUsd: 3000, oracleUsd: 3500 } })),
    makerNoDebt: maker(makerView(NO_DEBT)),
    makerLiquidated: maker(
      makerView({ status: "liquidated", ink: 0, art: 0, debtDai: 0, collateralUsd: 0, everLiquidated: true }),
      makerGrabbed,
    ),
    makerClosedUnread: maker(
      makerView({ status: "closed", ink: 0, art: 0, debtDai: 0, collateralUsd: 0, lastActivityAt: T0 + 86400 * 14 }),
    ),
    morphoLedgerReading: morphoLedger(false),
    morphoLedgerFailed: morphoLedger(true),
    sparkLive: spark(sparkView(), sparkChain),
    // Two supplies back the debt and a third does not: the Collateral press
    // opens both and the one that is not collateral under its own label.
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
      [{ from: T0 - 86400 * 100, to: T0 }],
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
    aaveClosed: aaveClosed(T0 - 86400 * 214),
    aaveClosedUnread: aaveClosed(null),
    sparkClosed: spark(
      sparkView({ status: "closed", supplies: [], borrows: [], healthFactor: null, chainHfStale: true }),
      null,
      [
        { from: T0 - 86400 * 400, to: T0 - 86400 * 300 },
        { from: T0 - 86400 * 100, to: T0 },
      ],
    ),
  }),
);
