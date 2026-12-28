// Run by scripts/test/listing-native-eth.test.mjs through tsx: the icon each
// listing, and Compound V2's and Fluid's position cards, draw for native ETH, on an open row and an ended one, and for WETH.
import { A, h, markup } from "./market-loaders.mjs";

const { PositionsTable } = await import("@/components/shared/positions-table");
const { LIQUITY_V1_POSITIONS_TABLE } = await import("@/components/protocol/liquity-v1/positions-table");
const { COMPOUND_V2_POSITIONS_TABLE } = await import("@/components/protocol/compound-v2/positions-table");
const { FLUID_POSITIONS_TABLE } = await import("@/components/protocol/fluid/positions-table");
const compoundCard = await import("@/components/protocol/compound-v2/compound-v2-position-card");
const fluidCard = await import("@/components/protocol/fluid/fluid-position-card");

const who = `0x${"ab".repeat(20)}`;
const trove = (status) => ({
  wallet: who,
  status,
  collateral: 2,
  debt: 0,
  peakCollateral: 2,
  peakDebt: 0,
  icr: null,
  redemptionCount: 0,
});
const line = { market: "eth", symbol: "ETH", amount: 2, current: 2 };
const ctoken = (status) => ({
  wallet: who,
  status,
  supplies: [line],
  borrows: [],
  peakSupplies: [line],
  peakBorrows: [],
});
const fluid = (supplySymbol) => (status) => ({
  owner: who,
  status,
  nftId: "1",
  supplySymbol,
  borrowSymbol: "USDC",
  colNet: "2",
  debtNet: "0",
  peakCol: "2",
  peakDebt: "0",
});
const cards = (Card, row, more) =>
  Object.fromEntries(
    ["open", "closed"].map((status) => [status, marks(markup(h(Card, { ...more(row(status)), surface: "detail" })))]),
  );
const marks = (html) => [...new Set([...html.matchAll(/\/(w?eth)\.png/g)].map((m) => m[1]))];
const icons = (parts, row) =>
  Object.fromEntries(
    ["open", "closed"].map((status) => {
      const html = markup(h(PositionsTable, { rows: [row(status)], parts, hrefFor: () => "/x", keyFor: () => "1" }));
      return [status, marks(html)];
    }),
  );

// What the position pages draw: the chip an ETH amount of the zero address (Uniswap V4, Lido) or
// of WETH gets, Liquity V1's pool sheets, and the address a cETH row names.
const { TokenChipIcon } = await import("@/components/shared/token-chip-icon");
const { EventSheetView } = await import("@/components/shared/event-sheet");
const { spDepositSheet } = await import("@/components/protocol/liquity/v1-sp-sheet");
const { stStakeSheet } = await import("@/components/protocol/liquity/v1-staking-sheet");
const { compoundV2FlowRows } = await import("@/lib/compound-v2/flows");
const { readFileSync } = await import("node:fs");
const rowsOf = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v1-pool-pages/${name}.json`, import.meta.url), "utf8")).timeline
    .rows;
const sheets = (rows, sheetOf) =>
  marks(rows.map((r) => markup(h(EventSheetView, { sheet: sheetOf(r), breakdown: true }))).join(""));
const chip = (address) => marks(markup(h(TokenChipIcon, { symbol: "ETH", address })));
const [cEth] = compoundV2FlowRows(
  [
    {
      id: "1",
      timestamp: 1,
      blockNumber: 1,
      txHash: "0x1",
      context: {
        protocol: "compound-v2",
        data: { eventType: "mint", market: "eth", marketSymbol: "ETH", side: "supply" },
      },
    },
  ],
  null,
);

// A group's closed row and opened sums, from the index's sums and from its members' own.
const { TimelineRunCard } = await import("@/components/shared/timeline-run-card");
const { folderAggregates } = await import("@/lib/shared/timeline-folder");
const { compoundV2ServedFolder } = await import("@/lib/sources/api/compound-folder-wire");
const { COMPOUND_V2_LIQUIDATION_RUNS } = await import("@/lib/compound-v2/timeline-runs");
const { LIQUITY_V1_REDEMPTION_RUNS } = await import("@/lib/liquity-v1/timeline-runs");
const { FLUID_LIQUIDATION_RUNS } = await import("@/lib/fluid/timeline-runs");
const group = (aggregates, tone) =>
  marks(
    markup(
      h(TimelineRunCard, {
        count: 2,
        memberNoun: "event",
        ...(tone ? { tone, spineIcon: "warning" } : {}),
        aggregates,
        firstTimestamp: 1,
        lastTimestamp: 2,
        summedByIndex: true,
      }),
    ),
  );
const leg = (verb, asset, assetKeyKind, more) => ({
  verb,
  asset,
  assetKeyKind,
  amount: "2000000000000000000",
  count: 2,
  provWhat: verb,
  symbol: "ETH",
  decimals: 18,
  ...more,
});
const folder = (l) => ({ legs: [l], flows: [], counts: [], count: 2 });
const v2 = (verb) => folderAggregates(compoundV2ServedFolder(folder(leg(verb, "eth", "marketKey"))));
const run = (protocol, data) =>
  [1, 2].map((n) => ({ id: `${n}`, txHash: `0x${n}`, timestamp: n, context: { protocol, data } }));
const drawn = ([spec], events) => marks(markup(spec.render(events, { isLast: true, children: [] })));
const v2Run = (eventType) =>
  drawn(
    COMPOUND_V2_LIQUIDATION_RUNS,
    run("compound-v2", { eventType, market: "eth", marketSymbol: "ETH", assetsDelta: "-2", cTokensDelta: "-2" }),
  );
const { CompoundV2EventCard } = await import("@/components/protocol/compound-v2/compound-v2-event-card");
const compoundRows = JSON.parse(
  readFileSync(new URL("../fixtures/compound-v2-position-page/sample.json", import.meta.url), "utf8"),
).timeline.events.filter((e) => e.context.data.marketSymbol === "ETH");
const cEthCards = compoundRows.map((event) => markup(h(CompoundV2EventCard, { event, siblings: compoundRows })));

// Fluid's event cards and rows, whose saved flows name no address, and the Lifetime flows' book.
const { FluidEventCard } = await import("@/components/protocol/fluid/fluid-event-card");
const { fluidFlowEvents, fluidFlowTimeline } = await import("@/lib/fluid/flows");
const { legAddresses } = await import("@/components/protocol/fluid/fluid-sheet");
const { buildCompoundV2LiqForensics } = await import("@/lib/compound-v2/liquidation-forensics");
const fluidRows = JSON.parse(
  readFileSync(new URL("../fixtures/fluid-position-page/reopened.json", import.meta.url), "utf8"),
).events;
const fluidEventCards = (symbol) =>
  marks(
    fluidRows
      .slice(0, 12)
      .map((e) => ({
        ...e,
        flows: e.flows.map((f) => (f.tokenSymbol === "ETH" ? { ...f, tokenSymbol: symbol } : f)),
        context: { ...e.context, data: { ...e.context.data, supplySymbol: symbol } },
      }))
      .map((event) => markup(h(FluidEventCard, { event })))
      .join(""),
  );

// The titles of the event pages, each family's own.
const { EventPageTitle } = await import("@/components/shared/event-page-aside");
const { NATIVE } = await import("@/lib/shared/asset-roster");
const { compoundV2EventTitle } = await import("@/lib/compound-v2/explorer");
const { fluidEventTitle } = await import("@/lib/fluid/explorer");
const { liquityV1EventTitle } = await import("@/lib/liquity-v1/explorer");
const { cowTradeTitle } = await import("@/lib/cow/explorer");
const { pendleEventTitle } = await import("@/lib/pendle/explorer");
const { aaveV3EventTitle } = await import("@/lib/aave-v3/explorer");
const heading = (title) => marks(markup(h(EventPageTitle, { title })));
const event = (protocol, data) => ({ ...run(protocol, data)[0], actionLabel: "Moved", flows: [], wallet: who });
const fluidTitle = (supplySymbol) =>
  heading(fluidEventTitle(event("fluid", { eventType: "operate", supplySymbol, borrowSymbol: "USDC", colDelta: "2" })));
const cowLeg = (symbol) => ({ address: A(3), symbol, decimals: 18 });
const cowTitle = (placedBy) =>
  heading(
    cowTradeTitle(
      { sellAmount: "2000000000000000000", buyAmount: "3000000000000000000", placedBy },
      { ...cowLeg("WETH"), address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2" },
      cowLeg("COW"),
    ),
  );

// The rows a wallet's page and Compound V2's market list draw.
const { LIQUITY_V1_WALLET_TABLES } = await import("@/components/wallet/tables/liquity-v1");
const pendingEth = (kind) =>
  LIQUITY_V1_WALLET_TABLES.find((t) => t.kind === kind)
    .parts.sides.find((s) => s.label === "Pending ETH")
    .peak.held({ card: { kind, row: { eth_gain_raw: "2000000000000000000" } } })[0].address;
const { comptrollerMarketModel } = await import("@/lib/comptroller/product");
const { CETH_ADDRESS } = await import("@/lib/compound-v2/asset-catalog");
const cEthMarket = {
  key: CETH_ADDRESS,
  market: CETH_ADDRESS,
  marketSymbol: "cETH",
  underlying: null,
  symbol: "ETH",
  decimals: 18,
  priceHasFeed: true,
};
const marketAsset = comptrollerMarketModel({
  family: "compound-v2",
  blockNumber: 1,
  readBy: null,
  markets: [cEthMarket],
  failed: false,
}).data.reserves.rows[0].asset;

// A Liquity V1 owner's claim of the collateral a closed Trove left.
const { CollSurplusClaimCard } = await import("@/components/protocol/liquity-family/coll-surplus-claim-card");
const { collSurplusClaimEvent } = await import("@/lib/shared/liquity-coll-surplus-claim");
const claimCard = (address) =>
  marks(
    markup(
      h(CollSurplusClaimCard, {
        event: collSurplusClaimEvent({
          source: {
            surplus: 2,
            surplusRaw: "2000000000000000000",
            pool: A(4),
            claimed: { txHash: "0x1", logIndex: 1, block: 2, timestamp: 2, paidRaw: "2000000000000000000" },
          },
          family: "liquity-v1",
          protocolName: "Liquity V1",
          chainId: 1,
          symbol: "ETH",
          address,
          owner: who,
          creditTx: "0x2",
          creditKind: "redemption",
          creditAt: 1,
        }),
      }),
    ),
  );

// The prices beside an Aave V3 swap that bought ETH.
const { useAaveV3EventBody } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-detail");
const { EventPriceRow } = await import("@/components/shared/event-price-row");
const swapPrice = (receivedAsset, receivedSymbol) => {
  const Prices = () => {
    const { prices } = useAaveV3EventBody({
      ctx: {
        eventType: "swap",
        amount: "2",
        reserveSymbol: "USDC",
        swap: {
          kind: "withdraw_and_swap",
          receivedAction: "trade",
          receivedAmount: "2",
          receivedSymbol,
          receivedAsset,
          receivedPrice: { usd: 2000, source: "oracle" },
          raw: {},
        },
      },
      txHash: "0x1",
      blockNumber: 1,
      wallet: who,
    });
    return h(EventPriceRow, { price: { gas: null, prices } });
  };
  return marks(markup(h(Prices)));
};

// The icons drawn from a printed name alone: /start's, and a price's unit.
const { StartCard } = await import("@/components/start/start-card");
const { PriceUnitMark } = await import("@/components/assets/price-unit-mark");
const startCard = (symbol) =>
  marks(markup(h(StartCard, { href: "/start", title: symbol, line: "", tone: "page", icons: [symbol] })));

process.stdout.write(
  `${JSON.stringify({
    liquityV1: icons(LIQUITY_V1_POSITIONS_TABLE, trove),
    compoundV2: icons(COMPOUND_V2_POSITIONS_TABLE, ctoken),
    fluid: icons(FLUID_POSITIONS_TABLE, fluid("ETH")),
    compoundV2Card: cards(compoundCard.CompoundV2PositionCard, ctoken, (r) => ({
      v: { ...r, everLiquidated: false, liquidationCount: 0, txCount: 1, lastActivityAt: 1 },
    })),
    fluidCard: cards(fluidCard.FluidPositionCard, fluid("ETH"), (r) => ({ v: r })),
    fluidWethCard: cards(fluidCard.FluidPositionCard, fluid("WETH"), (r) => ({ v: r })),
    zeroAddress: chip(`0x${"0".repeat(40)}`),
    wrapped: chip("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"),
    v1Deposit: sheets(rowsOf("deposit-open"), spDepositSheet),
    v1Stake: sheets(rowsOf("stake-open"), stStakeSheet),
    cEth: chip(cEth.underlying),
    groupServed: group(v2("Supplied")),
    groupServedCTokens: group(v2("Sent")),
    groupServedRepaid: group(v2("Repaid"), "critical"),
    groupServedWeth: group(
      folderAggregates(folder(leg("Supplied", "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", "tokenAddress"))),
    ),
    // A key that names no token leaves the symbol's mark.
    groupUnsaid: group(folderAggregates(folder(leg("Supplied", "collateral", "position")))),
    groupRepaid: v2Run("liquidation"),
    groupSeized: v2Run("seize_out"),
    groupFluid: drawn(
      FLUID_LIQUIDATION_RUNS,
      run("fluid", {
        eventType: "liquidated",
        supplySymbol: "ETH",
        borrowSymbol: "USDC",
        colDelta: "-2",
        debtDelta: "-3",
      }),
    ),
    groupV1: drawn(
      LIQUITY_V1_REDEMPTION_RUNS,
      run("liquity-v1", { eventType: "redemption", collDelta: "-2", debtDelta: "-3" }),
    ),
    fluidEventCards: fluidEventCards("ETH"),
    fluidWethEventCards: fluidEventCards("WETH"),
    fluidSheetBook: chip(legAddresses(fluidRows).ETH),
    fluidFlowBook: chip(
      fluidFlowTimeline(fluidFlowEvents(fluidRows), {
        collSymbol: "ETH",
        debtSymbol: "USDC",
        now: 1_790_000_000,
        open: false,
        live: null,
        daily: null,
      }).addresses?.ETH,
    ),
    cEthPill: chip(
      buildCompoundV2LiqForensics(
        {
          eventType: "liquidation",
          market: "usdc",
          marketSymbol: "USDC",
          collateralMarket: "eth",
          collateralSymbol: "ETH",
          priceNumeraire: "USD",
          raw: { seizeTokens: "100000000", amount: "1000000" },
          collateralPriceNative: "2000000000000000000000",
          debtPriceNative: "1000000000000000000000000000000",
          collateralExchangeRate: "200000000000000000000000000",
          incentive: "1080000000000000000",
        },
        { txHash: "0x1", blockNumber: 20_000_000 },
      ).pricePills.find((p) => p.symbol === "ETH").address,
    ),
    titleCompoundV2: heading(
      compoundV2EventTitle(
        event("compound-v2", { eventType: "mint", market: "eth", marketSymbol: "ETH", assetsDelta: "2" }),
      ),
    ),
    titleFluid: fluidTitle("ETH"),
    titleFluidWeth: fluidTitle("WETH"),
    titleV1: heading(
      liquityV1EventTitle(event("liquity-v1", { eventType: "openTrove", collDelta: "2", debtDelta: "0" })),
    ),
    titleCow: cowTitle("ethflow"),
    titleCowWeth: cowTitle(null),
    titlePendle: heading(
      pendleEventTitle(
        {
          kind: "buy_pt",
          event: "Swap",
          txHash: "0x1",
          logIndex: 1,
          block: 1,
          timestamp: 1,
          legs: [{ leg: "token", token: `0x${"0".repeat(40)}`, amount: "2000000000000000000" }],
        },
        null,
        { [`0x${"0".repeat(40)}`]: { symbol: "ETH", decimals: 18 } },
        who,
      ),
    ),
    titleAaveV3: heading(
      aaveV3EventTitle(
        event("aave-v3", {
          eventType: "swap",
          amount: "2",
          reserveSymbol: "USDC",
          swap: { kind: "withdraw_and_swap", receivedAmount: "2", receivedSymbol: "ETH", receivedAsset: NATIVE },
        }),
        "ethereum",
      ),
    ),
    swapPrice: swapPrice(NATIVE, "ETH"),
    swapPriceWeth: swapPrice("0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", "WETH"),
    startEth: startCard("ETH"),
    startWeth: startCard("WETH"),
    unitEth: marks(markup(h(PriceUnitMark, { unit: "eth" }))),
    unitWeth: marks(markup(h(PriceUnitMark, { unit: "WETH" }))),
    walletDeposit: chip(pendingEth("liquity-v1-deposit")),
    walletStake: chip(pendingEth("liquity-v1-stake")),
    cEthMarket: chip(marketAsset.address),
    v1Claim: claimCard(NATIVE),
    cEthCards: marks(cEthCards.join("")),
    fluidWeth: icons(FLUID_POSITIONS_TABLE, fluid("WETH")),
  })}\n`,
  () => process.exit(0),
);
