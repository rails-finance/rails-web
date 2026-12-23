// The verifiers `npm test` runs (scripts/test/replays.test.mjs) and run-all.mjs
// leaves out: they need no server, browser or network, and none covers only a
// paused chain.
export const IN_NPM_TEST = [
  "verify-aave-v3-account-cells.ts",
  "verify-aave-v3-flow-legs.ts",
  "verify-aave-v4-flow-legs.ts",
  "verify-alchemix-flows.ts",
  "verify-compound-lifetime-bigint.mjs",
  "verify-compound-v2-flows.ts",
  "verify-compound-v3-flows.ts",
  "verify-date-month-names.ts",
  "verify-dolomite-flows.ts",
  "verify-fluid-flows.ts",
  "verify-fluid-threshold-history.ts",
  "verify-frankencoin-flows.ts",
  "verify-fx-flows.ts",
  "verify-group-rule.ts",
  "verify-group-window.ts",
  "verify-lifetime-flows-state.ts",
  "verify-liquity-flows.ts",
  "verify-llamalend-flows.ts",
  "verify-makerdao-flows.ts",
  "verify-maple-flows.ts",
  "verify-market-note-placement.mjs",
  "verify-moonwell-flows.ts",
  "verify-morpho-flows.ts",
  "verify-polaris-flows.ts",
  "verify-polaris-sp-loan-flows.ts",
  "verify-price-series.ts",
  "verify-pwn-flows.ts",
  "verify-redemption-pace.ts",
  "verify-spark-flow-legs.ts",
  "verify-threshold-at-block.ts",
  "verify-usd-display.ts",
];

// These also compare their fixture with rails-server's copy where that checkout
// sits beside this one. That holds only while both are level, so `npm test`
// skips the comparison and the suite makes it.
export const SUITE_TOO = ["verify-aave-v3-flow-legs.ts", "verify-aave-v4-flow-legs.ts", "verify-spark-flow-legs.ts"];
