// What came in, plus interest, less what left reaches what is held, asset by
// asset, or the tower says which asset does not (lib/aave-v3/chain-truth-tower.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import "tsx";
import "../verify/lib/server-only-hook.mjs";

const get = async (p) => {
  const m = await import(p);
  return { ...(m.default ?? {}), ...m };
};
const { computeAaveV3Economics } = await get("../../lib/aave-v3/chain-truth-tower.ts");
const { aaveV3EconomicsExplanation } = await get("../../lib/aave-v3/economics-explanation.tsx");
const { interestFromSeries, valueInterest } = await get("../../lib/aave-v3/interest-at-events.ts");

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const E18 = "000000000000000000";
/** 100 WETH supplied and 105 withdrawn, each at $2,000; 10 earned, 5 held at $3,000. */
const view = {
  wallet: "0x0000000000000000000000000000000000000003",
  market: "core",
  status: "open",
  supplies: [{ symbol: "WETH", address: WETH, decimals: 18, amount: 5, amountRaw: `5${E18}` }],
  borrows: [],
  peakSupplies: [],
  peakBorrows: [],
  priceByAddress: { [WETH]: 3000 },
  healthFactor: null,
};
const at = (amount) => ({ amount, usd: amount * 2000 });
const flows = [
  {
    symbol: "WETH",
    address: WETH,
    supplied: 100,
    withdrawn: 105,
    borrowed: 0,
    repaid: 0,
    liquidatedCollateral: 0,
    liquidatedDebt: 0,
    writtenOff: 0,
    atEvent: { supplied: at(100), withdrawn: at(105) },
  },
];
const lane = {
  market: "aave-v3-core",
  reserve: WETH,
  axis: "supply",
  balance: `5${E18}`,
  net: `-5${E18}`,
  interest: `10${E18}`,
  block: 1,
};
const tower = (lanes, days) => computeAaveV3Economics(view, [], undefined, flows, lanes, { days });
const past = (o) => new Map([[`supply:${WETH}`, { amount: 0, usd: 0, unpriced: 0, ...o }]]);

test("a supply that withdrew more than it put in keeps its interest, and the sum holds", () => {
  const { collateral, unexplained, interestUnpriced } = tower([lane], past({ amount: 10, usd: 20_000 }));
  assert.deepEqual(
    collateral.earned.map((l) => [l.symbol, l.amount, l.usd]),
    [["WETH", 10, 20_000]],
  );
  // 200,000 in + 20,000 interest − 210,000 out = 10,000; 5 WETH now is 15,000.
  assert.equal(collateral.priceChange.usd, 5_000);
  assert.equal(interestUnpriced, undefined);
  assert.equal(unexplained, undefined);
});

test("an asset whose events do not reach what is held is named, with no price change", () => {
  const short = [{ ...flows[0], supplied: 1, withdrawn: 0, atEvent: { supplied: at(1) } }];
  const { collateral, unexplained } = computeAaveV3Economics(view, [], undefined, short, []);
  assert.equal(collateral.priceChange, null);
  assert.deepEqual(unexplained, [{ side: "supply", symbol: "WETH", amount: 4 }]);
});

const words = (data) => renderToStaticMarkup(aaveV3EconomicsExplanation(data)).replace(/<[^>]+>/g, "");

test("interest on several assets is one list, and an amount under half a dollar stands in its token", () => {
  const data = tower([lane], past({ amount: 10, usd: 20_000 }));
  const [weth] = data.collateral.earned;
  const line = (symbol, amount, usd) => ({ ...weth, symbol, amount, usd });
  data.collateral.earned = [weth, line("USDC", 500, 500), line("USDT", 0.0002, 0.0002)];
  assert.match(words(data), /of interest \(\$20K on WETH, \$500 on USDC and 0\.0002 USDT\)/);
});

test("interest with no price near its event is named in tokens, left out of the dollars, and the side states no price change", () => {
  const data = tower([lane], past({ amount: 6, usd: 12_000, unpriced: 4 }));
  assert.equal(data.collateral.earned[0].usd, 12_000);
  assert.deepEqual(data.interestUnpriced, [
    { side: "supply", symbol: "WETH", amount: 4, why: "no-near", withheld: true },
  ]);
  assert.equal(data.collateral.priceChange, null);
  assert.match(
    words(data),
    /The dollar figures leave out 4 WETH of interest: no price is stored within 7 days of it\. Without it, no change in price is given for the supply\./,
  );
});

test("interest whose price was not read is never valued at today's price", () => {
  const data = tower([lane]);
  assert.equal(data.collateral.earned[0].usd, 0);
  assert.deepEqual(data.interestUnpriced, [
    { side: "supply", symbol: "WETH", amount: 10, why: "not-read", withheld: true },
  ]);
  assert.match(words(data), /leave out 10 WETH of interest: the price it built up at was not read\./);
});

test("a flow with no price at its event is in tokens and says why, and never at today's price", () => {
  const { atEvent, ...bare } = flows[0];
  const data = computeAaveV3Economics(view, [], undefined, [bare], []);
  assert.equal(data.valued, false);
  assert.deepEqual(data.priceNotRead, ["WETH"]);
  assert.match(data.collateral.exited[0].prov.summary, /the WETH price at an event in it was not read\.$/);
  assert.match(words(data), /in tokens because the price at an event of WETH was not read\./);
  assert.doesNotMatch(words(data), /\$|latest price/);
});

test("a side of several tokens with no price is said to be left out, beside a side that is stated or not", () => {
  const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
  const { atEvent, ...weth } = flows[0];
  const usdc = { ...weth, symbol: "USDC", address: USDC, supplied: 7, withdrawn: 7 };
  const said = (rows) => words(computeAaveV3Economics(view, [], undefined, rows, []));
  const alone = said([{ ...weth, supplied: 1, withdrawn: 0 }, usdc]);
  assert.match(
    alone,
    /The lifetime total for supply is left out because the price at an event of WETH and USDC was not read\./,
  );
  assert.match(alone, /unexplained, so its lifetime amounts don(&#x27;|')t add up\./);
  assert.doesNotMatch(alone, /these amounts/i);
  const beside = said([{ ...weth, borrowed: 3, repaid: 3 }, usdc]);
  assert.match(beside, /this position borrowed 3\.00 WETH/);
  assert.match(
    beside,
    /These amounts are in tokens because .* was not read\. The lifetime total for supply is left out\./,
  );
});

test("the day rows reach the api's interest on a saved account, at each stretch's price", () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${f}.json`, import.meta.url), "utf8"));
  const page = read("lifetime-flows-aave-v3-fb93");
  const series = read("lifetime-flows-series-fb93-indexed");
  const days = interestFromSeries(series);
  for (const l of page.laneInterest) {
    const total = Number(l.interest) / 10 ** series.assets[l.reserve].decimals;
    const found = days.get(`${l.axis}:${l.reserve}`);
    // One stretch of 0.0006 LINK opened and closed inside a day, whose price is known.
    if (total < 0.001) assert.ok(found.amount === 0 && found.dayPrices[0] > 0);
    else assert.ok(Math.abs(found.amount - total) <= total * 1e-3, `${l.axis} ${l.reserve}`);
  }
  const wbtc = days.get("supply:0x2260fac5e5542a773aa44fbcfedf7c193bc2c599");
  assert.ok(Math.abs(wbtc.usd - 509.91) < 0.01);
  assert.equal(
    interestFromSeries({
      ...series,
      days: series.days.map((d) =>
        d.with(
          4,
          d[4].map((b) => b.slice(0, 3)),
        ),
      ),
    }),
    undefined,
  );
});

test("interest inside a day takes that day's price, where the days it can be in agree", () => {
  const zero = { amount: 0, usd: 0, unpriced: 0 };
  const v = (amount, dayPrices) =>
    valueInterest({ amount, toLast: amount, rows: undefined, days: { ...zero, dayPrices }, rowsWhole: false, now: 1 });
  assert.deepEqual(v(3, [2000, 2000]), { usd: 6_000 });
  // Between $97,000 and $107,000, a trace is right to the dollar; three whole tokens are not.
  assert.deepEqual(v(0.00001, [97_000, 107_000]), { usd: 1.02 });
  assert.deepEqual(v(3, [97_000, 107_000]).unpriced, { amount: 3, why: "not-read" });
  assert.deepEqual(v(3, null).unpriced, { amount: 3, why: "not-read" });
});

test("interest left out is still named where the price change stands without it", () => {
  // 0.005 WETH, $15 now, beside a price change of about $5,000.
  const data = tower([lane], past({ amount: 9.995, usd: 19_990, unpriced: 0.005 }));
  assert.equal(Math.round(data.collateral.priceChange.usd), 5_010);
  assert.equal(data.interestUnpriced[0].withheld, undefined);
  assert.match(words(data), /leave out 0\.005 WETH of interest: no price is stored within 7 days of it\./);
  assert.doesNotMatch(words(data), /Without it/);
});

test("a reserve with no row on the page still states its interest", () => {
  const closed = { ...view, supplies: [] };
  const gone = { ...lane, balance: "0", net: `-10${E18}` };
  const out = [{ ...flows[0], withdrawn: 110, atEvent: { supplied: at(100), withdrawn: at(110) } }];
  const of = (assets) =>
    computeAaveV3Economics(closed, [], undefined, out, [gone], { days: past({ amount: 10, usd: 20_000 }), assets });
  assert.equal(of({ [WETH]: { decimals: 18 } }).collateral.earned[0].usd, 20_000);
  assert.equal(of({ [WETH]: { decimals: 18 } }).unexplained, undefined);
  assert.equal(of(undefined).unexplained[0].amount, 10);
});

/** 100 WETH supplied, 40 of it used to repay a 40 WETH debt, and 60 held at $3,000. */
const used = (over = {}) => ({
  ...flows[0],
  withdrawn: 0,
  borrowed: 50,
  repaid: 50,
  usedToRepay: 40,
  atEvent: { supplied: at(100), borrowed: at(50), repaid: at(50), usedToRepay: at(40) },
  ...over,
});
const sixty = { ...view, supplies: [{ ...view.supplies[0], amount: 60, amountRaw: `60${E18}` }] };

test("supply used to repay is on both sides: a way out of the supply, and part of what was repaid", () => {
  const data = computeAaveV3Economics(sixty, [], undefined, [used()], []);
  const out = data.collateral.exited;
  assert.deepEqual(
    out.map((l) => [l.flowLabel, l.amount, l.usd]),
    [["Used to repay", 40, 80_000]],
  );
  assert.match(out[0].prov.summary, /used to repay debt in the same asset/);
  assert.equal(data.unexplained, undefined);
  // 200,000 in − 80,000 out = 120,000; 60 WETH now is 180,000.
  assert.equal(data.collateral.priceChange.usd, 60_000);
  const said = words(data);
  assert.match(said, /supplied \$200K; \$80K used to repay debt\. Price moves added \$60K, leaving \$180K supplied\./);
  assert.match(said, /Borrowed \$100K, then \$100K repaid \(\$80K of it from its supply\)/);
});

test("repaid from supply alone, and beside a debt swap", () => {
  const of = (o) => words(computeAaveV3Economics(sixty, [], undefined, [used(o)], []));
  const all = { borrowed: 40, repaid: 40 };
  const legs = { supplied: at(100), borrowed: at(40), repaid: at(40), usedToRepay: at(40) };
  assert.match(of({ ...all, atEvent: legs }), /then \$80K repaid from its supply, leaving nothing owed/);
  const swap = { repaid: 45, repaidBySwap: 5 };
  const both = { ...used().atEvent, repaid: at(45), repaidBySwap: at(5) };
  assert.match(of({ ...swap, atEvent: both }), /\(\$80K of it from its supply and \$10K by debt swaps\)/);
});

test("the page's rows and the route's sums give the same supply used to repay", async () => {
  const { reduceAaveFamilyLifetime } = await get("../../lib/aave-v3/chain-truth-tower.ts");
  const { lifetimeFromSeries } = await get("../../lib/aave-v3/flows-timeline.ts");
  const repay = {
    protocol: "aave-v3",
    timestamp: 1,
    blockNumber: 1,
    flows: [{ token: WETH, tokenDecimals: 18 }],
    context: {
      protocol: "aave-v3",
      data: { eventType: "repay", useATokens: true, reserveSymbol: "WETH", amount: "40", price: { usd: 2000 } },
    },
  };
  const [row] = reduceAaveFamilyLifetime([repay]).values();
  const [route] = lifetimeFromSeries({
    assets: { [WETH]: { symbol: "WETH", decimals: 18 } },
    lifetime: [
      ["repaid", WETH, 40, 80_000],
      ["usedToRepay", WETH, 40, 80_000],
    ],
  });
  for (const r of [row, route]) {
    assert.equal(r.usedToRepay, 40);
    assert.equal(r.repaid, 40);
    assert.equal(r.atEvent.usedToRepay.usd, 80_000);
  }
});

test("a supply that came by transfer alone has its own sentence", () => {
  const r = { ...flows[0], supplied: 0, withdrawn: 40, transferredIn: 100 };
  const data = computeAaveV3Economics(
    sixty,
    [],
    undefined,
    [{ ...r, atEvent: { transferredIn: at(100), withdrawn: at(40) } }],
    [],
  );
  assert.match(words(data), /this position received \$200K by transfer; \$80K withdrawn\. Price moves added \$60K/);
});

test("a long SparkLend history: each stretch at its own day's price, with the one that has none left out", async () => {
  const { computeSparkEconomics } = await get("../../lib/spark/economics.ts");
  const { sparkEconomicsExplanation } = await get("../../lib/spark/economics-explanation.tsx");
  const day = (d, amount, index, usd) => [
    d,
    1,
    1,
    "supply",
    [["collateral", WETH, amount, index]],
    usd ? [[WETH, usd, 1]] : [],
  ];
  // 5 WETH at $2,000, 10.4 at the $2,500 of five days before, and 2.288 with nothing nearer than 20 days.
  const days = interestFromSeries({
    days: [day(0, 100, 1, 2000), day(100, 104, 1.05, 2000), day(300, 114.4, 1.155), day(500, 116.688, 1.1781)],
    prices: {
      [WETH]: {
        obs: [
          [295, 2500],
          [480, 2900],
        ],
      },
    },
  });
  const held = { ...view, supplies: [{ ...view.supplies[0], amount: 116.688, amountRaw: `116688${E18.slice(3)}` }] };
  const long = [{ ...flows[0], supplied: 100, withdrawn: 1, atEvent: { supplied: at(100), withdrawn: at(1) } }];
  const laneOf = [
    {
      ...lane,
      market: "sparklend",
      balance: `116688${E18.slice(3)}`,
      net: `99${E18}`,
      interest: `17688${E18.slice(3)}`,
    },
  ];
  const data = computeSparkEconomics(held, [], long, laneOf, { days });
  assert.ok(Math.abs(data.collateral.earned[0].usd - 36_000) < 0.01, "today's $3,000 would give 53,064");
  assert.ok(Math.abs(data.interestUnpriced[0].amount - 2.288) < 1e-6);
  assert.equal(data.collateral.priceChange, null);
  const said = renderToStaticMarkup(sparkEconomicsExplanation(data)).replace(/<[^>]+>/g, "");
  assert.match(said, /leave out 2\.288 WETH of interest: no price is stored within 7 days of it\./);
});

test("interest: what has built up since the last event is at today's price, the rest is not", () => {
  const p = { amount: 10, usd: 20_000, unpriced: 0 };
  const v = (o) =>
    valueInterest({ amount: 12, toLast: 10, rows: undefined, days: p, rowsWhole: false, now: 3000, ...o });
  assert.deepEqual(v({}), { usd: 26_000 });
  // The page's rows, where they reach the api's sum and the day rows do not.
  assert.deepEqual(v({ rows: p, days: { amount: 5, usd: 1, unpriced: 0 } }), { usd: 26_000 });
  assert.deepEqual(v({ days: { amount: 5, usd: 10_000, unpriced: 0 } }), {
    usd: 16_000,
    unpriced: { amount: 5, why: "not-read" },
  });
  // No sum from the api: whole rows leave only the time since; others are not read.
  assert.deepEqual(v({ toLast: null, days: undefined, rows: p, rowsWhole: true }), { usd: 26_000 });
  assert.equal(v({ toLast: null, days: undefined, rows: p }).unpriced.why, "not-read");
  assert.equal(v({ now: null }).usd, null);
});
