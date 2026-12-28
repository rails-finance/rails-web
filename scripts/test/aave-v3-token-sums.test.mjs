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

test("interest with no price near its event is named in tokens, left out of the dollars, and the side states no price change", () => {
  const data = tower([lane], past({ amount: 6, usd: 12_000, unpriced: 4 }));
  assert.equal(data.collateral.earned[0].usd, 12_000);
  assert.deepEqual(data.interestUnpriced, [{ side: "supply", symbol: "WETH", amount: 4, why: "no-near" }]);
  assert.equal(data.collateral.priceChange, null);
  assert.match(
    words(data),
    /The dollar figures leave out 4 WETH of interest: no price is stored within 7 days of it\./,
  );
});

test("interest whose price was not read is never valued at today's price", () => {
  const data = tower([lane]);
  assert.equal(data.collateral.earned[0].usd, 0);
  assert.deepEqual(data.interestUnpriced, [{ side: "supply", symbol: "WETH", amount: 10, why: "not-read" }]);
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

test("the day rows reach the api's interest on a saved account, at each stretch's price", () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${f}.json`, import.meta.url), "utf8"));
  const page = read("lifetime-flows-aave-v3-fb93");
  const series = read("lifetime-flows-series-fb93-indexed");
  const days = interestFromSeries(series);
  for (const l of page.laneInterest) {
    const total = Number(l.interest) / 10 ** series.assets[l.reserve].decimals;
    const found = days.get(`${l.axis}:${l.reserve}`);
    // One stretch of 0.0006 LINK opened and closed inside a day.
    if (total < 0.001) assert.equal(found, undefined);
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
