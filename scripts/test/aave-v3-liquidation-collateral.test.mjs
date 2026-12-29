// Aave V3's and SparkLend's liquidation price reads the collateral alone: a supply that backs
// no borrowing neither names the price nor hides it, on the card's read, the
// one-token rule and the Markdown export
// (lib/aave-family/liquidation-read.ts).
// The account is a recorded answer (scripts/fixtures/liquidation-next-aave/
// arbitrum-0x2012.json: WBTC collateral, a USDT supply that is not collateral,
// a USDC debt). Each case that changes it says what it changed. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { aaveV3LiquidationRead } = await import("../../lib/aave-v3/chain-truth-tower.ts");
const { sparkLiquidationRead } = await import("../../lib/spark/economics.ts");
const { aaveV3Levels } = await import("../../lib/aave-v3/flows-health.ts");
const { aaveV3NotCollateral } = await import("../../lib/aave-v3/collateral-split.ts");
const { aaveV3SameAsset } = await import("../../lib/aave-v3/same-asset.ts");
const { sparkPositionToMarkdown } = await import("../../lib/spark/position-to-markdown.ts");
const { aaveV3PositionToMarkdown } = await import("../../lib/aave-v3/position-to-markdown.ts");

const RAW = JSON.parse(
  readFileSync(new URL("../fixtures/liquidation-next-aave/arbitrum-0x2012.json", import.meta.url), "utf8"),
);
const USDC = "0xaf88d065e77c8cc2239327c5edb3a432268e5831";
const WBTC = "0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f";
const USDT = "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9";
const TOKEN = { [USDC]: ["USDC", 6], [WBTC]: ["WBTC", 8], [USDT]: ["USDT", 6] };
/** WBTC at the price its balance and the Pool's collateral total give. */
const PRICES = { [WBTC]: RAW.totalCollateralUsd / 0.02987096, [USDC]: 1, [USDT]: 1 };

/** The recorded answer with symbols, each reserve through `edit`. */
const answer = (edit = (r) => r) => ({
  ...RAW,
  chainStale: false,
  reserves: RAW.reserves.map((r) => edit({ ...r, symbol: TOKEN[r.address][0], decimals: TOKEN[r.address][1] })),
});
const side = (chain, key) =>
  chain.reserves
    .filter((r) => r[key] !== "0")
    .map((r) => ({
      symbol: r.symbol,
      address: r.address,
      decimals: r.decimals,
      amountRaw: r[key],
      amount: Number(r[key]) / 10 ** r.decimals,
    }));
const viewOf = (chain, prices = PRICES) => ({
  wallet: RAW.wallet,
  market: "arbitrum",
  status: "open",
  supplies: side(chain, "supplyBalanceRaw"),
  borrows: side(chain, "debtBalanceRaw"),
  peakSupplies: [],
  peakBorrows: [],
  liquidationCount: 0,
  txCount: 1,
  lastActivityAt: 0,
  priceByAddress: prices,
  healthFactor: chain.healthFactor,
  chainHfStale: false,
});
/** The USDT supply raised to this many dollars (derived). */
const usdtOf = (usd) => answer((r) => (r.symbol === "USDT" ? { ...r, supplyBalanceRaw: String(usd * 1e6) } : r));

const WBTC_LIQ = PRICES[WBTC] / RAW.healthFactor;
const DROP = (1 - 1 / RAW.healthFactor) * 100;
const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 0.005, `${a} against ${b}`);
/** The recorded answer with these balances in token units (derived). */
const having = (balances) =>
  answer((r) => {
    const b = balances[r.symbol] ?? {};
    const raw = (n) => String(Math.round(n * 10 ** r.decimals));
    return {
      ...r,
      ...(b.supply != null && { supplyBalanceRaw: raw(b.supply) }),
      ...(b.debt != null && { debtBalanceRaw: raw(b.debt) }),
      ...(b.collateral != null && { isCollateral: b.collateral }),
    };
  });
const oneToken = (usdt) => having({ WBTC: { debt: 0.02 }, USDC: { debt: 0 }, USDT: { supply: usdt } });

/** What each account's read states: "price", "drop", "one token" or nothing. */
const CASES = [
  ["the recorded account: WBTC collateral, a USDT supply that is not", answer(), "price"],
  ["one collateral and no other supply", having({ USDT: { supply: 0 } }), "price"],
  ["a supply that is not collateral, over half as large as the collateral", usdtOf(1_000), "price"],
  ["a supply that is not collateral, 99.5% of what is supplied or more", usdtOf(1_000_000), "price"],
  ["the same supply switched on as collateral", having({ USDT: { supply: 1_000, collateral: true } }), "drop"],
  ["one token on both sides", oneToken(0), "one token"],
  ["one token on both sides, a supply that is not collateral beside it", oneToken(1_000), "one token"],
  // Its price moves both sides, so neither its price nor a fall is stated.
  ["the collateral's token borrowed beside another", having({ WBTC: { debt: 0.005 } }), null],
  ["one of two collaterals borrowed", having({ USDT: { supply: 1_000, collateral: true, debt: 100 } }), null],
  ["dust of the borrowed token as collateral", having({ USDC: { supply: 1, collateral: true } }), "price"],
  ["a supply that is not collateral, also borrowed", having({ USDT: { supply: 1_000, debt: 100 } }), "price"],
  ["no debt", { ...having({ USDC: { debt: 0 } }), healthFactor: null }, null],
  ["a health factor under 1", { ...answer(), healthFactor: 0.98 }, null],
  ["a health factor of 100 or over", { ...answer(), healthFactor: 240 }, null],
  ["the split not read", answer(), null, { unread: true }],
  ["the split not read, one supply", having({ USDT: { supply: 0 } }), null, { unread: true }],
  ["the split not read, one token on both sides", oneToken(0), "one token", { unread: true }],
];
const FAMILIES = { "Aave V3": aaveV3LiquidationRead, SparkLend: sparkLiquidationRead };

for (const [name, chain, states, { unread } = {}] of CASES)
  test(`${name}: ${states ?? "no figure"}`, () => {
    for (const read of Object.values(FAMILIES)) {
      const r = read(viewOf(chain), unread ? null : aaveV3NotCollateral(chain));
      assert.equal(r.single?.symbol ?? null, states === "price" ? "WBTC" : null);
      assert.equal(r.sameAsset?.symbol ?? null, states === "one token" ? "WBTC" : null);
      if (states === "price") near(r.single.liqPrice, WBTC_LIQ);
      if (states === "price" || states === "drop") near(r.dropPct, DROP);
      else assert.equal(r.dropPct, null);
    }
  });

test("the cases are what they say: the split, and the 99.5%", () => {
  assert.deepEqual([...aaveV3NotCollateral(answer())], [USDT]);
  assert.ok(1_000_000 / (1_000_000 + RAW.totalCollateralUsd) >= 0.995);
  assert.equal(aaveV3SameAsset(oneToken(1_000))?.symbol, "WBTC");
});

test("a supply that is not collateral needs no price of its own", () => {
  const chain = usdtOf(1_000);
  const view = viewOf(chain, { [WBTC]: PRICES[WBTC], [USDC]: 1 });
  for (const read of Object.values(FAMILIES)) near(read(view, aaveV3NotCollateral(chain)).single.liqPrice, WBTC_LIQ);
});

const export_ = (toMarkdown, chain, view = viewOf(chain), events = []) =>
  toMarkdown({
    wallet: RAW.wallet,
    marketName: "Arbitrum",
    view,
    chain,
    captions: null,
    events,
    generatedAt: new Date(0),
  });
const EXPORTS = { "Aave V3": aaveV3PositionToMarkdown, SparkLend: sparkPositionToMarkdown };
const FIGURE = /Liquidation (price|buffer)|Debt price at liquidation/;

for (const [family, toMarkdown] of Object.entries(EXPORTS))
  test(`${family}'s Markdown export states the card's figure, and none where the Pool was not read`, () => {
    for (const chain of [answer(), usdtOf(1_000), usdtOf(1_000_000)])
      assert.match(export_(toMarkdown, chain), /Liquidation price:\*\* \S+ \/ WBTC /);
    assert.match(export_(toMarkdown, oneToken(1_000)), /collateral and debt are both WBTC/);
    for (const chain of [null, { ...usdtOf(1_000_000), chainStale: true }])
      assert.doesNotMatch(export_(toMarkdown, chain, viewOf(usdtOf(1_000_000))), FIGURE);
    // The debt is WBTC but for a cent of USDC, and WBTC is the collateral.
    assert.doesNotMatch(export_(toMarkdown, having({ WBTC: { debt: 0.02 }, USDC: { debt: 0.01 } })), FIGURE);
    // A WBTC debt against USDT alone (derived) keeps the debt's price.
    const wbtcOwed = having({
      WBTC: { supply: 0, debt: 0.02 },
      USDC: { debt: 0 },
      USDT: { supply: 2_000, collateral: true },
    });
    assert.match(export_(toMarkdown, wbtcOwed), /Debt price at liquidation:\*\* \S+ \/ WBTC /);
  });

for (const [family, toMarkdown] of Object.entries(EXPORTS))
  test(`${family}'s liquidation row names the collateral seized and the debt repaid`, () => {
    const data = {
      eventType: "liquidation",
      reserveSymbol: "DAI",
      collateralSymbol: "WETH",
      debtToCover: "18000",
      liquidatedCollateralAmount: "8.67",
      assetsDelta: "-8.67",
      side: "supply",
    };
    const protocol = family === "SparkLend" ? "spark" : "aave-v3";
    const row = (d) => {
      const event = { id: "e", protocol, timestamp: 0, txHash: "0x1", flows: [], context: { protocol, data: d } };
      return export_(toMarkdown, answer(), undefined, [event]).match(/Liquidation[^|]* \| ([^|]+ \| [^|]+) \|/)[1];
    };
    assert.equal(row(data), "WETH / DAI | 8.67 seized / 18,000 repaid");
    // SparkLend's page draws the collateral from the signed change, which every row has.
    if (protocol === "spark")
      assert.equal(
        row({ ...data, liquidatedCollateralAmount: undefined, assetsDelta: "-8.5" }),
        "WETH / DAI | 8.5 seized / 18,000 repaid",
      );
  });

test("the chart's level is the card's price, with a supply that is not collateral beside it", () => {
  const line = (asset, coll, lt, debt = 0) => ({ asset, coll, lt, debt, price: PRICES[asset] });
  const levels = aaveV3Levels(
    [line(WBTC, 0.02987096, 0.82), line(USDT, 1_000_000, 0), line(USDC, 0, 0, 1238.915009)],
    RAW.healthFactor,
  );
  near(levels.get(WBTC), WBTC_LIQ);
  assert.equal(levels.has(USDT), false);
});

test("the chart leaves its price-over-health-factor level where the card does: the collateral also borrowed", () => {
  const price = PRICES[WBTC];
  const lines = [
    { asset: WBTC, coll: 0.02987096, lt: 0.82, debt: 0.005, price },
    { asset: USDC, coll: 0, lt: 0, debt: 900, price: 1 },
  ];
  const hf = (0.02987096 * 0.82 * price) / (0.005 * price + 900);
  // At the level itself the health factor is 1, with WBTC on both sides.
  const level = aaveV3Levels(lines, hf).get(WBTC);
  near((0.02987096 * 0.82 * level) / (0.005 * level + 900), 1);
  // Price over health factor stops short of it.
  assert.ok(price / hf > level * 1.01);
});

// The indexed figure stands in only where the Pool was not read (ui-jobs 1325).
for (const [family, toMarkdown] of Object.entries(EXPORTS))
  test(`${family}'s Markdown export prints no earlier health factor once the Pool's read finds no debt`, () => {
    const chain = oneToken(1_000);
    const view = { ...viewOf(chain), healthFactor: 1.62 };
    assert.doesNotMatch(
      export_(toMarkdown, { ...chain, healthFactor: null, chainStale: false }, view),
      /Health factor:/,
    );
    assert.match(export_(toMarkdown, null, view), /Health factor:\*\* 1\.62/);
    assert.match(export_(toMarkdown, { ...chain, healthFactor: 250 }, view), /Health factor:\*\* >100/);
  });
