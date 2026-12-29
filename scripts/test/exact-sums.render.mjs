// Run by scripts/test/exact-sums.test.mjs through tsx: each family's saved
// events as one group, with the sums its card's receipts state and the sums of
// the integers its events hold; and Alchemix's Economics lists. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
const h = React.createElement;
// Every element a render makes, so a card's receipts are read whether or not
// its panes are open.
let made = [];
const runtime = require("react/jsx-runtime");
for (const k of ["jsx", "jsxs"]) {
  const make = runtime[k];
  runtime[k] = (...args) => {
    const el = make(...args);
    made.push(el);
    return el;
  };
}
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
// The rows' builders sit beside the server's reads, which none of this makes.
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));
const data = (e) => e.context.data;

const { formatUnitsExact } = await import("@/lib/utils/format");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
/** The elements of components named `name` that drawing `node` makes. */
const drawn = (node, name) => {
  made = [];
  renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "exact-sums" } }, node));
  return made.filter((el) => el.type?.name === name).map((el) => el.props);
};
/** The receipts a group's card states its sums with. */
const receiptsOf = (node) => [
  ...new Map(
    drawn(node, "Prov")
      .filter((p) => p.info.formula?.startsWith("Σ"))
      .map((p) => [`${p.info.formula} ${p.symbol}`, p]),
  ).values(),
];
const said = (p) => ({
  formula: p.info.formula,
  symbol: p.symbol,
  value: p.value.replace(/,/g, ""),
  approximate: p.info.summary.includes("last digits are approximate"),
});

const out = {};
/** Each saved history's events that one of the family's kinds takes, as one
 *  group. `moves` names an event's moves: its sums' unit, integer, decimals. */
const add = (family, specs, histories, moves) => {
  for (const events of histories)
    for (const s of specs) {
      const run = events.filter((e) => s.match(e));
      if (run.length < 2) continue;
      const meta = { isLast: false, children: [], eventNumbers: [], landingId: null };
      const sums = {};
      for (const e of run)
        for (const [symbol, raw, decimals] of moves(e, run)) {
          const n = BigInt(raw);
          const at = (sums[symbol] ??= { raw: 0n, decimals });
          at.raw += n < 0n ? -n : n;
        }
      (out[family] ??= []).push({
        receipts: receiptsOf(s.render(run, meta)).map(said),
        sums: Object.values(sums)
          .filter((x) => x.raw > 0n)
          .map((x) => formatUnitsExact(String(x.raw), x.decimals)),
      });
    }
};
const flowsOf = (e) => (e.flows ?? []).map((f) => [f.tokenSymbol, f.amount, f.tokenDecimals]);
const eventsOf = (name) => saved(name).fixtures.map((f) => f.events ?? f.timeline.events);
/** The places a decimal string's integer was moved by: the integer's trailing
 *  zeros are dropped from the string. */
const placesOf = (text, raw) => {
  for (let d = 0; d <= 18; d++) if (formatUnitsExact(raw, d) === text) return d;
  throw new Error(`${raw} is not ${text}`);
};

const { MORPHO_LIQUIDATION_RUNS } = await import("@/lib/morpho/timeline-runs");
// No saved history holds two liquidations: every one of them, together.
add("morpho", MORPHO_LIQUIDATION_RUNS, [eventsOf("morpho-flows").flat()], flowsOf);

const { COMPOUND_V2_LIQUIDATION_RUNS } = await import("@/lib/compound-v2/timeline-runs");
add("compoundV2", COMPOUND_V2_LIQUIDATION_RUNS, eventsOf("compound-v2-flows"), (e) =>
  // The collateral summed is what left the account, the protocol's part included.
  data(e).eventType === "liquidation" ? flowsOf(e).slice(0, 1) : data(e).eventType === "seize_out" ? flowsOf(e) : [],
);

const { FLUID_LIQUIDATION_RUNS } = await import("@/lib/fluid/timeline-runs");
add("fluid", FLUID_LIQUIDATION_RUNS, eventsOf("fluid-flows"), flowsOf);

const { DOLOMITE_LIQUIDATION_RUNS } = await import("@/lib/dolomite/timeline-runs");
add("dolomite", DOLOMITE_LIQUIDATION_RUNS, eventsOf("dolomite-flows"), (e) => [
  [data(e).marketSymbol, data(e).raw.weiDelta, data(e).decimals],
]);

const { LLAMALEND_LIQUIDATION_RUNS } = await import("@/lib/llamalend/timeline-runs");
add("llamalend", LLAMALEND_LIQUIDATION_RUNS, eventsOf("llamalend-flows"), ({ context: { data: d } }) => [
  [d.borrowedSymbol, d.raw.debtDelta, placesOf(d.debtDelta, d.raw.debtDelta)],
  [d.collateralSymbol, d.raw.collateralDelta, placesOf(d.collateralDelta, d.raw.collateralDelta)],
]);

const { MAKERDAO_LIQUIDATION_RUNS } = await import("@/lib/makerdao/timeline-runs");
add("makerdao", MAKERDAO_LIQUIDATION_RUNS, eventsOf("makerdao-flows"), (e) => flowsOf(e).slice(0, 1));

const { AAVE_V4_TIMELINE_RUNS } = await import("@/lib/aave-v4/timeline-runs");
add(
  "aaveV4",
  AAVE_V4_TIMELINE_RUNS,
  saved("aave-v4-flow-legs").cases.map((c) => c.events),
  ({ context: { data: d } }) => [
    [d.reserveSymbol, d.raw.amount, placesOf(d.debtToCover, d.raw.amount)],
    [
      d.collateralSymbol,
      d.raw.liquidatedCollateralAmount,
      placesOf(d.liquidatedCollateralAmount, d.raw.liquidatedCollateralAmount),
    ],
  ],
);

const { LIQUITY_TIMELINE_RUNS } = await import("@/lib/liquity/timeline-runs");
add(
  "liquityV2",
  LIQUITY_TIMELINE_RUNS.slice(0, 1),
  [saved("liquity-flows-v2-redeemed").events],
  ({ context: { data: d } }) => [
    ["debt", d.troveOperation.raw.debtChangeFromOperation, 18],
    ["collateral", d.troveOperation.raw.collChangeFromOperation, 18],
  ],
);

const { buildMapleTimeline } = await import("@/lib/sources/api/maple-timeline");
const { MAPLE_QUEUE_FILL_RUNS } = await import("@/lib/maple/timeline-runs");
add(
  "maple",
  MAPLE_QUEUE_FILL_RUNS,
  saved("maple-flows").fixtures.map((f) => buildMapleTimeline(f.rows, f.wallet).events),
  flowsOf,
);

// The Aave V3 family's rows state a log's integer as a double: the sums are the integers.
const metasOf = (tokens) =>
  new Map(
    Object.entries(tokens).map(([address, t]) => [
      address,
      { address, symbol: t.symbol, decimals: t.decimals, lt: null },
    ]),
  );
const reserveOf = (e) => {
  const d = data(e);
  if (d.eventType === "liquidation")
    return [
      [`repaid ${d.reserveSymbol}`, d.origin.debtToCover.raw, d.origin.debtToCover.scale],
      [
        `seized ${d.collateralSymbol}`,
        d.origin.liquidatedCollateralAmount.raw,
        d.origin.liquidatedCollateralAmount.scale,
      ],
    ];
  return [[`${d.eventType} ${d.reserveSymbol}`, d.raw.amount, e.flows[0].tokenDecimals]];
};
const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
const { AAVE_V3_TIMELINE_RUNS } = await import("@/lib/aave-v3/timeline-runs");
const v3 = saved("aave-v3-flow-legs");
add(
  "aaveV3",
  AAVE_V3_TIMELINE_RUNS,
  v3.cases.map((c) => aaveV3RowsToEvents(c.rows, c.wallet, metasOf(v3.tokens)).events),
  reserveOf,
);
const { sparkRowsToEvents } = await import("@/lib/sources/api/spark-timeline");
const { SPARK_TIMELINE_RUNS } = await import("@/lib/spark/timeline-runs");
const spark = saved("spark-flow-legs");
add(
  "sparkLend",
  SPARK_TIMELINE_RUNS,
  spark.cases.map((c) => sparkRowsToEvents(c.rows, c.wallet, metasOf(spark.tokens)).events),
  reserveOf,
);

/** A plain decimal's integer at 18 places. */
const wei = (text) => {
  const [int, frac = ""] = text.split(".");
  return `${int}${frac.padEnd(18, "0")}`;
};
const { FRANKENCOIN_AUCTION_RUNS } = await import("@/lib/frankencoin/timeline-runs");
add("frankencoin", FRANKENCOIN_AUCTION_RUNS, eventsOf("frankencoin-flows"), ({ context: { data: d } }) =>
  d.acquiredCollateral == null
    ? []
    : [
        [d.collateralSymbol, wei(d.acquiredCollateral), 18],
        ["ZCHF", wei(d.bid), 18],
      ],
);
const { COMPOUND_LIQUIDATION_RUNS } = await import("@/lib/compound/timeline-runs");
// An absorb pays the debt off and leaves any credit past it as a lent balance.
add("compoundV3", COMPOUND_LIQUIDATION_RUNS, eventsOf("compound-v3-flows"), (e) => {
  const d = data(e);
  if (d.eventType === "absorb_collateral") return flowsOf(e);
  const credit = d.baseAfter.startsWith("-") ? 0n : BigInt(wei(d.baseAfter));
  return [[d.assetSymbol, String(BigInt(wei(d.assetsDelta)) - credit), 18]];
});

const { LIQUITY_V1_REDEMPTION_RUNS } = await import("@/lib/liquity-v1/timeline-runs");
add(
  "liquityV1",
  LIQUITY_V1_REDEMPTION_RUNS,
  [saved("liquity-flows-v1-redeemed").events],
  ({ context: { data: d } }) => [
    ["debt", wei(d.debtDelta), 18],
    ["collateral", wei(d.collDelta), 18],
  ],
);

const { liquityForkTimelineRuns } = await import("@/lib/shared/liquity-fork-timeline-runs");
const { buildEbisuTimeline } = await import("@/lib/sources/api/ebisu-timeline");
const { isEbisuEvent } = await import("@/lib/shared/types/event-shape");
const trove = saved("liquity-flows-ebisu-redist");
add(
  "liquityForks",
  liquityForkTimelineRuns({ is: isEbisuEvent, debtSymbol: "ebUSD" }),
  [buildEbisuTimeline(trove.rows, trove.collateralType, trove.troveId).events],
  ({ context: { data: d } }) => [
    ["debt", wei(d.operation.debtFromOperation), 18],
    ["collateral", wei(d.operation.collFromOperation), 18],
  ],
);

const { MOONWELL_ACTIVITY_RUNS } = await import("@/lib/moonwell/timeline-runs");
// A liquidation's repayment is also a repay row, and counts once.
add("moonwell", MOONWELL_ACTIVITY_RUNS, eventsOf("moonwell-flows"), ({ context: { data: d }, txHash }, run) => {
  if (d.eventType === "repay") return [[d.marketSymbol, wei(d.assetsDelta), 18]];
  if (d.eventType === "liquidation") return [[`seized ${d.collateralSymbol}`, wei(d.seizeTokens), 18]];
  const seizure = run.some((e) => e.txHash === txHash && data(e).eventType === "liquidation");
  const counted = d.eventType === "transfer_in" || (d.eventType === "transfer_out" && !seizure);
  return counted ? [[d.eventType + d.marketSymbol, wei(d.mTokensDelta), 18]] : [];
});

// f(x): what the pool's rebalances took, from the position's reads at each block.
{
  const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
  const { FX_TICK_REBALANCE_RUNS } = await import("@/lib/fx/timeline-runs");
  const { FxSocializedReadsContext } = await import("@/lib/fx/socialized-reads");
  for (const f of saved("fx-flows").fixtures) {
    const events = buildFxTimeline(f.resp).events.filter((e) => f.reads[e.blockNumber] && f.reads[e.blockNumber - 1]);
    for (const s of FX_TICK_REBALANCE_RUNS) {
      const run = events.filter((e) => s.match(e));
      if (run.length < 2) continue;
      const took = (key) =>
        [...new Set(run.map((e) => e.blockNumber))].reduce(
          (n, b) => n + BigInt(f.reads[b - 1][key]) - BigInt(f.reads[b][key]),
          0n,
        );
      const node = s.render(run, { isLast: false, children: [], eventNumbers: [], landingId: null });
      (out.fx ??= []).push({
        receipts: receiptsOf(h(FxSocializedReadsContext.Provider, { value: { reads: f.reads } }, node)).map(said),
        sums: [took("colls"), took("debts")].filter((n) => n > 0n).map((n) => formatUnitsExact(String(n), 18)),
      });
    }
  }
}

// No vault history is saved: two deposits, each a wei past a double's digits.
{
  const { aaveVaultTimelineRuns } = await import("@/lib/aave-vaults/timeline-runs");
  const rows = [1n, 2n].map((n) => ({
    id: `v${n}`,
    txHash: `0x${n}`,
    kind: "deposit",
    sharesDelta: String(1000000000000000000000n + n),
    assets: String(2000000000000000000000n + n),
  }));
  const specs = aaveVaultTimelineRuns(new Map(rows.map((r) => [r.id, r])), {
    shareUnit: "stkGHO",
    assetSymbol: "GHO",
    shareDecimals: 18,
    assetDecimals: 18,
  });
  const events = rows.map((r) => ({
    id: r.id,
    txHash: r.txHash,
    actionType: r.kind,
    timestamp: 1_700_000_000,
    row: r,
  }));
  add("vaults", specs, [events], ({ row }) => [
    ["shares", row.sharesDelta, 18],
    ["assets", row.assets, 18],
  ]);
}

// A folder the index sums: its legs are integers already.
{
  const { folderAggregates } = await import("@/lib/shared/timeline-folder");
  const { TimelineRunCard } = await import("@/components/shared/timeline-run-card");
  const amount = "123456789012345678901234";
  const leg = {
    verb: "Repaid",
    asset: "0x1",
    assetKeyKind: "tokenAddress",
    amount,
    symbol: "GHO",
    decimals: 18,
    count: 3,
  };
  const aggregates = folderAggregates({ legs: [{ ...leg, provWhat: "Debt repaid" }] });
  const card = { count: 3, memberNoun: "repayment", aggregates, firstTimestamp: 1, lastTimestamp: 2 };
  out.served = [{ receipts: receiptsOf(h(TimelineRunCard, card)).map(said), sums: [formatUnitsExact(amount, 18)] }];
}

// ── The lifetime figures of Alchemix V2 and the Transmuter ── No history of
// either is saved, so each is made up, with amounts past a double's digits.
{
  const { computeAlchemixV2Economics } = await import("@/lib/alchemix/v2-economics");
  const { computeTransmuterEconomics } = await import("@/lib/alchemix/transmuter-economics");
  const values = ({ collateral, debt }) =>
    [collateral, debt].flatMap((side) => [
      ...(side.lifetimeInflowExact ? [["in", side.lifetimeInflowExact]] : []),
      ...side.exited.map((l) => [l.flowLabel, l.exact]),
      ...side.current.map((l) => [l.symbol, l.exact]),
    ]);
  const amount = (raw) => ({ raw, formatted: Number(raw) / 1e18 });
  const log = (eventType, raw) => ({
    context: { protocol: "alchemix-v2", data: { eventType, raw } },
  });
  const held = (address) => ({
    yieldToken: { address: `${address}y`, symbol: "yvDAI", decimals: 18 },
    shares: { ...amount("1"), asOfBlock: 1 },
    underlying: { address: "0xda", symbol: "DAI", decimals: 18, ...amount("1234567890123456789012"), perShareRaw: "1" },
    readStale: false,
  });
  out.lists = {
    alchemixV2: values(
      computeAlchemixV2Economics(
        {
          syntheticSymbol: "alUSD",
          frozenAtBlock: 1,
          frozenDebt: { ...amount("1000000000000000000003"), sign: "debt", asOfBlock: 1 },
          collateral: [held("0x1"), held("0x2")],
        },
        [
          log("mint", { amount: "3000000000000000000007" }),
          log("mint", { amount: "1000000000000000000001" }),
          log("burn", { amount: "2000000000000000000004" }),
          log("repay", { credit: "1000000000000000000001" }),
        ],
        { chainId: 1, lineKey: "alusd", account: "0x1" },
      ),
    ),
    transmuter: values(
      computeTransmuterEconomics(
        {
          syntheticSymbol: "alUSD",
          mytSymbol: "myt",
          status: "claimed",
          staked: { ...amount("5000000000000000000009"), symbol: "alUSD" },
          maturity: { startBlock: 1, maturationBlock: 10 },
          claim: {
            blockNumber: 20,
            claimer: null,
            claimed: { ...amount("4000000000000000000005"), unit: "myt-shares", symbol: "myt" },
            unclaimed: { ...amount("1000000000000000000002"), symbol: "alUSD" },
          },
        },
        { stake: { txHash: "0x1", blockNumber: 1 }, claim: null },
      ),
    ),
  };
}

{
  const { addToSum, NO_SUM, rowAmount } = await import("@/lib/shared/run-aggregates");
  const one = addToSum(addToSum(NO_SUM, "9007199254740993"), "-0.000000000000000001");
  const mixed = addToSum(one, 2);
  const { TimelineRunCard } = await import("@/components/shared/timeline-run-card");
  const aggregates = [
    { verb: "Repaid", ...addToSum(addToSum(one, null), "n/a"), symbol: "GHO", provWhat: "Debt repaid" },
  ];
  const card = { count: 4, memberNoun: "repayment", aggregates, firstTimestamp: 1, lastTimestamp: 2 };
  const { MAKERDAO_LIQUIDATION_RUNS } = await import("@/lib/makerdao/timeline-runs");
  // Two liquidations of one collateral.
  const grabs = eventsOf("makerdao-flows")
    .flat()
    .filter((e) => data(e).eventType === "grab" && data(e).collateralSymbol === "BAT")
    .slice(0, 2);
  // The same group with one event's collateral not read.
  const short = grabs.map((e, i) =>
    i ? e : { ...e, context: { ...e.context, data: { ...data(e), dink: undefined } } },
  );
  const formulas = (events) =>
    receiptsOf(
      MAKERDAO_LIQUIDATION_RUNS[0].render(events, { isLast: false, children: [], eventNumbers: [], landingId: null }),
    ).map((p) => p.info.formula);
  out.price = { whole: formulas(grabs), short: formulas(short) };
  const odd = { count: 2, memberNoun: "repayment", firstTimestamp: 1, lastTimestamp: 2 };
  out.noDecimal = receiptsOf(
    h(TimelineRunCard, {
      ...odd,
      aggregates: [{ verb: "Repaid", value: 2.5, digits: "2.5e0", symbol: "GHO", provWhat: "Debt repaid" }],
    }),
  ).map(said);
  // A SparkLend run of transfers with a liquidation's fee among them.
  const withFee = {
    ...{ ...card, count: 6, memberNoun: "transfer", spineIcon: "custody", tone: "neutral" },
    named: { n: 5, also: { n: 1, noun: "liquidation fee" }, other: 0 },
  };
  out.withFee = receiptsOf(h(TimelineRunCard, withFee))[0].info;
  out.withFeeAndOther = receiptsOf(
    h(TimelineRunCard, { ...withFee, count: 8, named: { ...withFee.named, other: 2 } }),
  )[0].info;
  out.rule = {
    said: receiptsOf(h(TimelineRunCard, card))[0].info.summary,
    one,
    mixed,
    after: addToSum(mixed, "1"),
    unread: addToSum(addToSum(one, null), "n/a"),
    plain: typeof rowAmount("1.5"),
    noRaw: rowAmount("1.5", { scale: 18 }),
  };
}

console.log(JSON.stringify(out));
