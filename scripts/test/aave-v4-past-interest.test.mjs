// Aave V4's interest is valued at the prices it built up at, and the text
// names it apart from price moves (ui-jobs 1262).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import "tsx";
import "../verify/lib/server-only-hook.mjs";

const require = createRequire(import.meta.url);
require("./yaml-require.cjs");
globalThis.React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { v4PastInterest, v4LifetimeInterest, v4InterestAtEvents } = require("../../lib/aave-v4/past-interest.ts");
const { priceKeyFor } = require("../../lib/aave/prices.ts");
const { computeAaveV4InterestPnl, V4_INTEREST_NOT_COUNTED } = require("../../lib/aave-v4/spoke-cards.ts");
const { interestBullet } = require("../../components/protocol/aave-v4/aave-v4-position-lines.tsx");
const { AaveV4FlowsText } = require("../../components/protocol/aave-v4/aave-v4-flows-text.tsx");

/** 100 WETH at $2,000 grew to 105, then 50 left at $2,500; 58 held at $3,000.
 *  1,000 USDC borrowed, now 1,020. */
const series = {
  days: [
    [
      0,
      2,
      "both",
      [],
      [
        ["collateral", "weth", 100, 1],
        ["debt", "usdc", 1000, 1],
      ],
      [
        ["weth", 2000, 1],
        ["usdc", 1, 1],
      ],
    ],
    [100, 3, "supply", [], [["collateral", "weth", 55, 1.05]], [["weth", 2500, 2]]],
  ],
  prices: {},
  assets: {},
};
const row = (o) => ({
  supplied: 0,
  withdrawn: 0,
  liquidatedCollateral: 0,
  borrowed: 0,
  repaid: 0,
  liquidatedDebt: 0,
  currentSupplied: 0,
  currentBorrowed: 0,
  ...o,
});
const weth = row({ symbol: "WETH", supplied: 100, withdrawn: 50, currentSupplied: 58 });
const usdc = row({ symbol: "USDC", borrowed: 1000, currentBorrowed: 1020 });
const prices = { [priceKeyFor("WETH")]: 3000, [priceKeyFor("USDC")]: 1 };
const of = (o = {}) =>
  v4LifetimeInterest({ reserves: [weth, usdc], prices, past: v4PastInterest(series), complete: true, ...o });

test("interest up to the last event takes its events' prices, and since then the price now", () => {
  // 5 WETH at $2,500 and 3 at $3,000; all 20 USDC since the borrow.
  const got = of();
  assert.ok(Math.abs(got.supply - (5 * 2500 + 3 * 3000)) < 1e-6);
  assert.ok(Math.abs(got.debt - 20) < 1e-6);
});

test("no figure where the events do not account for a balance, or the day rows were not read", () => {
  assert.deepEqual(of({ past: null }), { supply: null, debt: null });
  assert.deepEqual(of({ complete: false }), { supply: null, debt: null });
  assert.equal(of({ reserves: [{ ...weth, supplied: 0 }, usdc] }).supply, null);
  assert.equal(of({ reserves: [{ ...weth, currentSupplied: 40 }, usdc] }).supply, null);
  assert.equal(of({ reserves: [{ ...weth, currentSupplied: 40 }, usdc] }).debt, 20);
  // Day rows that state no indexes: the 5 WETH have no price of their own.
  const bare = {
    ...series,
    days: series.days.map((d) =>
      d.with(
        4,
        d[4].map((b) => b.slice(0, 3)),
      ),
    ),
  };
  assert.equal(of({ past: v4PastInterest(bare) }).supply, null);
});

test("a balance gone keeps its interest at the events' prices", () => {
  const closed = {
    ...series,
    days: [series.days[0], [100, 3, "supply", [], [["collateral", "weth", 0, 1.05]], [["weth", 2500, 2]]]],
  };
  const gone = row({ symbol: "WETH", supplied: 100, withdrawn: 105 });
  assert.ok(Math.abs(of({ reserves: [gone], past: v4PastInterest(closed) }).supply - 12_500) < 1e-6);
});

test("the card's interest has no dollars where a part has no price", () => {
  const pnl = {
    assets: [{ symbol: "WETH", supplyInterest: 8, borrowInterest: 0, supplyInterestUsd: 24_000, borrowInterestUsd: 0 }],
    netUsd: 24_000,
    unattributed: false,
  };
  assert.equal(v4InterestAtEvents(pnl, [weth], prices, v4PastInterest(series), true).netUsd, 21_500);
  const unread = v4InterestAtEvents(pnl, [weth], prices, null, true);
  assert.equal(unread.netUsd, null);
  assert.equal(unread.assets[0].supplyGap, "not-read");
  assert.equal(unread.assets[0].supplyInterest, 8);
});

const bullet = (pnl) =>
  renderToStaticMarkup(React.createElement("p", null, interestBullet(pnl))).replace(/<[^>]+>/g, "");
const past = v4PastInterest(series);

test("the card states dollars only where the text does", () => {
  const at = (reserves, complete = true, p = prices) =>
    v4InterestAtEvents(computeAaveV4InterestPnl(reserves, p), reserves, p, past, complete);
  // More left than its events put in: neither the text nor the card has the side's dollars.
  const short = row({ symbol: "USDC", supplied: 10, currentSupplied: 4 });
  const got = at([weth, short, usdc]);
  assert.equal(of({ reserves: [weth, short, usdc] }).supply, null);
  assert.equal(got.assets[0].supplyInterestUsd, null);
  assert.equal(got.assets[0].supplyGap, "unaccounted");
  assert.equal(got.netUsd, null);
  assert.ok(Math.abs(got.assets[1].borrowInterestUsd - 20) < 1e-6);
  assert.equal(at([weth, usdc], false).assets[0].supplyGap, "unaccounted");
  // No price now.
  const bare = at([weth], true, {});
  assert.equal(bare.assets[0].supplyGap, "no-price");
  assert.equal(bare.assets[0].supplyInterest, 8);
});

test("a balance with no event of its own is blamed only for its own interest", () => {
  const came = row({ symbol: "WBTC", currentSupplied: 1 });
  const reserves = [weth, came];
  const all = { ...prices, [priceKeyFor("WBTC")]: 60_000 };
  // The live shares never match where a balance came with no event.
  const pnl = computeAaveV4InterestPnl(reserves, all);
  assert.match(
    bullet(v4InterestAtEvents(pnl, reserves, all, past, false)),
    /^Leaving out the part opened through a swap aggregator, the supply has earned \$21\.5K of interest\.$/,
  );
  const unread = /^Leaving out the part opened through a swap aggregator, the supply has earned 8 WETH of interest\.$/;
  assert.match(bullet(v4InterestAtEvents(pnl, reserves, all, null, false)), unread);
  assert.match(bullet(computeAaveV4InterestPnl(reserves, {})), unread);
  assert.match(bullet(computeAaveV4InterestPnl([came], all)), /cannot be worked out/);
  assert.equal(
    bullet(V4_INTEREST_NOT_COUNTED),
    "Interest so far is not counted: it needs every event, and this page holds only the newest.",
  );
});

const timeline = {
  days: [{ cum: { deposited: 200_000, withdrawn: 125_000, borrowed: 1000 }, legs: [] }],
  live: { collateralUsd: 174_000, debtUsd: 1020, assets: [] },
};
const words = (interest) =>
  renderToStaticMarkup(
    React.createElement(AaveV4FlowsText, { timeline, liveRead: true, interest, liqNet: null, gasEth: 0, peaks: null }),
  )
    .replace(/<\/li>/g, "\n")
    .replace(/<[^>]+>/g, "");

test("the text names interest apart from price moves, and joins the two where it cannot", () => {
  const apart = words({ supply: 21_500, debt: 20 });
  assert.match(apart, /supplied \$200[^;]* and earned \$22K of interest; /);
  assert.match(apart, /Price moves added \$78K/);
  assert.match(apart, /borrowed \$1\.0K and accrued \$20 of interest, leaving \$1\.0K owed\./);
  assert.doesNotMatch(apart, /Price moves and interest/);
  const joined = words({ supply: null, debt: 20 });
  assert.match(joined, /Price moves and interest added \$99/);
  assert.match(joined, /accrued \$20/);
});

test("a balance the api closes without an index takes the hub's at that hour", () => {
  // Closed at noon of day 100: half way from 1.04 at the last close to 1.06.
  const closed = {
    ...series,
    days: [series.days[0], [100, 3, "supply", [], [["collateral", "weth", 0]], [["weth", 2500, 100.5 * 86_400]]]],
    indexes: {
      basis: "hub-state",
      assets: {
        weth: [
          [98, 1.02, null],
          [99, 1.04, null],
          [100, 1.06, null],
        ],
      },
    },
  };
  const usd = (s) => {
    const gone = row({ symbol: "WETH", supplied: 100, withdrawn: 105 });
    return of({ reserves: [gone], past: v4PastInterest(s) }).supply;
  };
  assert.ok(Math.abs(usd(closed) - 12_500) < 1e-6);
  // No close on the day: the day before's pace carries on.
  const open = { ...closed, indexes: { ...closed.indexes, assets: { weth: closed.indexes.assets.weth.slice(0, 2) } } };
  assert.ok(Math.abs(usd(open) - 12_500) < 1e-6);
  assert.equal(usd({ ...closed, indexes: undefined }), null);
});

test("lifetime amounts that did not load are said, and nothing while they load", () => {
  const said = (failed) =>
    renderToStaticMarkup(
      React.createElement(AaveV4FlowsText, {
        timeline: null,
        failed,
        liveRead: true,
        interest: { supply: null, debt: null },
        liqNet: null,
        gasEth: 0,
        peaks: null,
      }),
    );
  assert.match(said(true), /supplied and borrowed over its life did not load/);
  assert.doesNotMatch(said(false), /did not load/);
});
