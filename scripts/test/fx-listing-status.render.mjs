// The word f(x)'s listing table gives a closed position, for
// fx-listing-status.test.mjs. Run through tsx, because the table imports
// through `@/`.
const { FX_POSITIONS_TABLE } = await import("@/components/protocol/fx/positions-table");
const word = (more) => FX_POSITIONS_TABLE.status({ status: "closed", everLiquidated: true, ...more }).word;
process.stdout.write(
  JSON.stringify({
    earlier: word({ lastLoanLiquidated: false }),
    last: word({ lastLoanLiquidated: true }),
    absent: word({}),
    never: word({ everLiquidated: false }),
    open: word({ status: "open", lastLoanLiquidated: false }),
  }),
);
