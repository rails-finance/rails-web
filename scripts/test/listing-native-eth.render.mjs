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

const { CompoundV2EventCard } = await import("@/components/protocol/compound-v2/compound-v2-event-card");
const compoundRows = JSON.parse(
  readFileSync(new URL("../fixtures/compound-v2-position-page/sample.json", import.meta.url), "utf8"),
).timeline.events.filter((e) => e.context.data.marketSymbol === "ETH");
const cEthCards = compoundRows.map((event) => markup(h(CompoundV2EventCard, { event, siblings: compoundRows })));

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
    cEthCards: marks(cEthCards.join("")),
    fluidWeth: icons(FLUID_POSITIONS_TABLE, fluid("WETH")),
  })}\n`,
  () => process.exit(0),
);
