// Run by scripts/test/listing-native-eth.test.mjs through tsx: the icon each
// listing draws for native ETH, on an open row and an ended one, and for WETH.
import { h, markup } from "./market-loaders.mjs";

const { PositionsTable } = await import("@/components/shared/positions-table");
const { LIQUITY_V1_POSITIONS_TABLE } = await import("@/components/protocol/liquity-v1/positions-table");
const { COMPOUND_V2_POSITIONS_TABLE } = await import("@/components/protocol/compound-v2/positions-table");
const { FLUID_POSITIONS_TABLE } = await import("@/components/protocol/fluid/positions-table");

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
const icons = (parts, row) =>
  Object.fromEntries(
    ["open", "closed"].map((status) => {
      const html = markup(h(PositionsTable, { rows: [row(status)], parts, hrefFor: () => "/x", keyFor: () => "1" }));
      return [status, [...new Set([...html.matchAll(/\/(w?eth)\.png/g)].map((m) => m[1]))]];
    }),
  );
process.stdout.write(
  `${JSON.stringify({
    liquityV1: icons(LIQUITY_V1_POSITIONS_TABLE, trove),
    compoundV2: icons(COMPOUND_V2_POSITIONS_TABLE, ctoken),
    fluid: icons(FLUID_POSITIONS_TABLE, fluid("ETH")),
    fluidWeth: icons(FLUID_POSITIONS_TABLE, fluid("WETH")),
  })}\n`,
  () => process.exit(0),
);
