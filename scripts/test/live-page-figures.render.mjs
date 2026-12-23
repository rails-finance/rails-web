// Run by scripts/test/live-page-figures.test.mjs through tsx.
const { flowPriceSeries } = await import("@/lib/shared/flows-price");
const { formatFlowUsd, spokenUsd, livePriced } = await import("@/lib/shared/flows-timeline");
const { COMPOUND_FOLDER_REGISTER } = await import("@/lib/compound/folder-register");
const { COMPOUND_V2_FOLDER_REGISTER } = await import("@/lib/compound-v2/folder-register");
const { ownerShapeLabel } = await import("@/lib/shared/owner-run-folders");

const A = "0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9";
const series = (assets) => {
  const [s] = flowPriceSeries({
    today: 101,
    days: [{ day: 100, balances: [{ asset: A, symbol: "AAVE", side: "collateral", amount: 1 }] }],
    dailyPrices: {
      [A]: [
        [100, 80, 10],
        [101, 90.95, 20],
      ],
    },
    live: { collateralUsd: 0, debtUsd: 0, assets },
  });
  return { points: s.points, now: s.now };
};
const held = (over = {}, priced = {}) => [
  {
    side: "collateral",
    symbol: "AAVE",
    amount: 1,
    usd: 90,
    priced: { ...livePriced(90.48, 26, 0), ...priced },
    ...over,
  },
];
const run = (flows, collateral) =>
  COMPOUND_FOLDER_REGISTER({
    kind: "owner_run",
    shape: ["withdraw", "withdraw", "withdraw", "supply_collateral"],
    cycles: 2,
    counts: [],
    legs: [],
    flows: flows && [
      { key: "usdc", decimals: 6, epoch: null, legs: flows },
      { key: "weth", decimals: 18, epoch: null, legs: collateral ?? {} },
    ],
  }).shapeLabel;

console.log(
  JSON.stringify({
    live: series(held()),
    none: series(undefined),
    carried: series(held({}, { carried: true })),
    face: series(held({}, { face: true })),
    empty: series(held({ amount: 0 })),
    otherToken: series(held({ symbol: "WETH" })),
    usd: [0, 1e-9, 0.004, -0.003, -0.007, 0.17, 0.2, -0.17, 0.999, 363, 5500].map((v) => formatFlowUsd(v)),
    spoken: [0.17, -0.17, -0.007].map((v) => spokenUsd(v)),
    borrows: run({ borrowed: "3550000000000", withdrawn: "0" }),
    besideCollateral: run({ borrowed: "10", withdrawn: "0" }, { withdrawn: "7", deposited: "3" }),
    withdrawals: run(null),
    mixed: run({ borrowed: "10", withdrawn: "5" }),
    once: ownerShapeLabel(["mint", "transfer"], (a) => ({ mint: "deposit", transfer: "share transfer" })[a]),
    countKeys: [COMPOUND_FOLDER_REGISTER, COMPOUND_V2_FOLDER_REGISTER].map((r) => r({ kind: "liquidation" }).countKey),
  }),
);
