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
    fluidWeth: icons(FLUID_POSITIONS_TABLE, fluid("WETH")),
  })}\n`,
  () => process.exit(0),
);
