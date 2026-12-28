// Run by scripts/test/listing-native-eth.test.mjs through tsx: the icon each
// listing, and Compound V2's and Fluid's position cards, draw for native ETH, on an open row and an ended one, and for WETH.
import { h, markup } from "./market-loaders.mjs";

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
    cEthCards: marks(cEthCards.join("")),
    fluidWeth: icons(FLUID_POSITIONS_TABLE, fluid("WETH")),
  })}\n`,
  () => process.exit(0),
);
