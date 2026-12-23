// What LlamaLend's listing hands the table for a loan's collateral, for
// llamalend-listing-collateral.test.mjs. Run through tsx, because the table's
// file imports through `@/`.
const { LLAMALEND_POSITIONS_TABLE } = await import("@/components/protocol/llamalend/positions-table");
const [side] = LLAMALEND_POSITIONS_TABLE.sides;
const row = { collateral: 2, collateralSymbol: "wstETH", borrowedSymbol: "crvUSD", stored: { supplyUsd: 9000 } };
const of = (r) => ({
  held: side.held(r).map((h) => [h.symbol, h.amount]),
  note: side.held(r)[0]?.note,
  usd: side.value.of(r),
  missing: side.value.missing(r),
});
process.stdout.write(
  JSON.stringify({
    whole: of(row),
    part: of({ ...row, convertedAtEvent: 500 }),
    counted: of({ ...row, convertedAtEvent: 500, storedCountsConverted: true }),
    all: of({ ...row, collateral: 0, convertedAtEvent: 500 }),
    unstated: of({ ...row, collateral: null }),
  }),
);
