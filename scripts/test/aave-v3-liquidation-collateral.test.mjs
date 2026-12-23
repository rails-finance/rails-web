// Aave V3's and SparkLend's liquidation price reads the collateral alone: a supply that backs
// no borrowing neither names the price nor hides it, on the card's read, the
// one-token rule and the Markdown export
// (lib/aave-v3/chain-truth-tower.ts `aaveV3LiquidationRead`,
// lib/spark/economics.ts `sparkLiquidationRead`).
// The account is a recorded answer (scripts/fixtures/liquidation-next-aave/
// arbitrum-0x2012.json: WBTC collateral, a USDT supply that is not collateral,
// a USDC debt). Each case that changes it says what it changed. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { aaveV3LiquidationRead, aaveV3SameAssetOfView } = await import("../../lib/aave-v3/chain-truth-tower.ts");
const { sparkLiquidationRead } = await import("../../lib/spark/economics.ts");
const { aaveV3Levels } = await import("../../lib/aave-v3/flows-health.ts");
const { aaveV3NotCollateral } = await import("../../lib/aave-v3/collateral-split.ts");
const { aaveV3SameAsset } = await import("../../lib/aave-v3/same-asset.ts");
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
const read = (chain, prices) => aaveV3LiquidationRead(viewOf(chain, prices), aaveV3NotCollateral(chain));
/** The USDT supply raised to this many dollars (derived). */
const usdtOf = (usd) => answer((r) => (r.symbol === "USDT" ? { ...r, supplyBalanceRaw: String(usd * 1e6) } : r));

const WBTC_LIQ = PRICES[WBTC] / RAW.healthFactor;
const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 0.005, `${a} against ${b}`);
const isWbtc = (r) => {
  assert.equal(r.single?.symbol, "WBTC");
  near(r.single.liqPrice, WBTC_LIQ);
};

test("the recorded account: WBTC names the price, its USDT backs no borrowing", () => {
  assert.deepEqual([...aaveV3NotCollateral(answer())], [USDT]);
  isWbtc(read(answer()));
});

test("a supply that is not collateral does not hide the one collateral's price", () => {
  isWbtc(read(usdtOf(1_000)));
});

test("a supply that is not collateral never names the price, at 99.5% of what is supplied or more", () => {
  const chain = usdtOf(1_000_000);
  const [btc, usdt] = [RAW.totalCollateralUsd, 1_000_000];
  assert.ok(usdt / (usdt + btc) >= 0.995);
  isWbtc(read(chain));
});

test("a supply that is not collateral needs no price of its own", () => {
  isWbtc(read(usdtOf(1_000), { [WBTC]: PRICES[WBTC], [USDC]: 1 }));
});

test("the same supply switched on as collateral: the fall of the whole collateral, no price", () => {
  const chain = answer((r) =>
    r.symbol === "USDT" ? { ...r, supplyBalanceRaw: String(1_000 * 1e6), isCollateral: true } : r,
  );
  const r = read(chain);
  assert.equal(r.single, null);
  near(r.dropPct, (1 - 1 / RAW.healthFactor) * 100);
});

test("the split not read: neither a price nor a drop is stated, one supply or several", () => {
  for (const chain of [
    answer(),
    usdtOf(1_000_000),
    answer((r) => ({ ...r, ...(r.symbol === "USDT" && { supplyBalanceRaw: "0" }) })),
  ]) {
    const r = aaveV3LiquidationRead(viewOf(chain), null);
    assert.equal(r.single, null);
    assert.equal(r.sameAsset, null);
    assert.equal(r.dropPct, null);
  }
});

test("the split not read, one token supplied and borrowed: the one-token rule still holds", () => {
  const chain = answer((r) => ({
    ...r,
    supplyBalanceRaw: r.symbol === "WBTC" ? r.supplyBalanceRaw : "0",
    debtBalanceRaw: r.symbol === "WBTC" ? "2000000" : "0",
  }));
  const r = aaveV3LiquidationRead(viewOf(chain), null);
  assert.equal(r.sameAsset?.symbol, "WBTC");
  assert.equal(r.dropPct, null);
});

test("one token as collateral and debt, beside a supply that is not collateral: no price can liquidate it", () => {
  // Derived: the debt is WBTC.
  const chain = answer((r) =>
    r.symbol === "USDC"
      ? { ...r, debtBalanceRaw: "0" }
      : r.symbol === "WBTC"
        ? { ...r, debtBalanceRaw: "2000000" }
        : { ...r, supplyBalanceRaw: String(1_000 * 1e6) },
  );
  assert.equal(aaveV3SameAsset(chain)?.symbol, "WBTC");
  assert.equal(aaveV3SameAssetOfView(viewOf(chain), aaveV3NotCollateral(chain))?.symbol, "WBTC");
  const r = read(chain);
  assert.equal(r.sameAsset?.symbol, "WBTC");
  assert.equal(r.single, null);
});

test("the Markdown export states the card's price, and none where the Pool was not read", () => {
  const md = (chain, view) =>
    aaveV3PositionToMarkdown({
      wallet: RAW.wallet,
      marketName: "Arbitrum",
      view,
      chain,
      captions: null,
      events: [],
      generatedAt: new Date(0),
    });
  for (const chain of [answer(), usdtOf(1_000), usdtOf(1_000_000)]) {
    const line = md(chain, viewOf(chain))
      .split("\n")
      .find((l) => l.includes("Liquidation price"));
    assert.match(line ?? "", /\/ WBTC /);
  }
  for (const chain of [null, { ...usdtOf(1_000_000), chainStale: true }]) {
    const out = md(chain, viewOf(usdtOf(1_000_000)));
    assert.doesNotMatch(out, /Liquidation price/);
    assert.doesNotMatch(out, /Liquidation buffer/);
  }
});

test("SparkLend's read keeps the same rule", () => {
  for (const chain of [answer(), usdtOf(1_000), usdtOf(1_000_000)]) {
    isWbtc(sparkLiquidationRead(viewOf(chain), aaveV3NotCollateral(chain)));
    assert.deepEqual(sparkLiquidationRead(viewOf(chain), null), { dropPct: null, single: null });
  }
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
