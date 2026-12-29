// SparkLend's and Aave V3's balances where the account has an event after the
// index row they come from (lib/aave-family/index-lag.ts, ui-jobs 1270): a fresh
// borrow never goes missing without a word. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { indexLag, laterEventLine } = await import("../../lib/aave-family/index-lag.ts");
const { sparkPageView } = await import("../../lib/spark/chain-position-view.ts");
const { v3IndexLag, v3PageView } = await import("../../lib/aave-v3/chain-position-view.ts");

const event = (protocol, eventType, blockNumber) => ({
  blockNumber,
  timestamp: blockNumber * 12,
  context: { protocol, data: { eventType } },
});
const USDS = { symbol: "USDS", address: "0xd", decimals: 0 };
const ROW = {
  status: "open",
  supplies: [{ symbol: "WETH", address: "0xe", decimals: 0, amount: 10, amountRaw: "10" }],
  borrows: [{ ...USDS, amount: 100, amountRaw: "100" }],
  peakSupplies: [],
  peakBorrows: [],
  liquidationCount: 0,
  indexBlock: 1000,
};
const pool = (supply, debt) => ({
  blockNumber: 1100,
  healthFactor: 2,
  chainStale: false,
  reserves: [
    { symbol: "WETH", address: "0xe", decimals: 0, supplyBalanceRaw: supply, debtBalanceRaw: "0" },
    { ...USDS, supplyBalanceRaw: "0", debtBalanceRaw: debt },
  ],
});
const FAMILIES = {
  spark: {
    lag: (view, events, folders) => indexLag(view.indexBlock, events, folders),
    page: sparkPageView,
  },
  "aave-v3": { lag: v3IndexLag, page: v3PageView },
};

for (const [family, { lag, page }] of Object.entries(FAMILIES)) {
  const e = (type, block) => event(family, type, block);
  const later = (view = ROW, type = "borrow") => lag(view, [e("supply", 1000), e(type, 1050)], null);

  test(`${family}: a borrow after the row's block is a later event, with its block and time`, () => {
    assert.deepEqual(later(), { indexBlock: 1000, tailBlock: 1050, tailAt: 12_600, liquidatedSince: false });
    assert.equal(lag(ROW, [e("supply", 900), e("borrow", 1000)], []), null);
    assert.equal(lag({ ...ROW, indexBlock: undefined }, [e("borrow", 1050)], []), null);
    const folder = { lastBlock: 1070, lastAt: 12_840, kind: "liquidation" };
    assert.deepEqual(lag(ROW, [e("borrow", 1050)], [folder]), {
      indexBlock: 1000,
      tailBlock: 1070,
      tailAt: 12_840,
      liquidatedSince: true,
    });
  });

  test(`${family}: while the Pool read is out the row's balances are held back`, () => {
    const held = page(ROW, null, false, later());
    assert.equal(held.figuresHeld, true);
    assert.deepEqual([held.supplies, held.borrows], [[], []]);
    assert.equal(laterEventLine(held).length, 1);
    // An account closed by its row can have borrowed since.
    assert.equal(page({ ...ROW, status: "closed" }, null, false, later()).status, "open");
  });

  test(`${family}: a failed read keeps the row's balances and names both blocks`, () => {
    const view = page(ROW, null, true, later());
    assert.deepEqual(view.indexTrails, { indexBlock: 1000, tailBlock: 1050, tailAt: 12_600 });
    assert.equal(view.borrows[0].amount, 100);
    assert.match(laterEventLine(view)[0], /up to block 1,000\. It has a later one, at block 1,050/);
  });

  test(`${family}: the read's balances replace the row's`, () => {
    const view = page(ROW, pool("10", "150"), true, later());
    assert.deepEqual([view.status, view.borrows[0].amountRaw, view.atBlock], ["open", "150", 1100]);
    assert.equal(view.indexTrails, undefined);
    const reopened = page({ ...ROW, status: "closed", borrows: [] }, pool("10", "150"), true, later());
    assert.deepEqual([reopened.status, reopened.borrows.length], ["open", 1]);
    assert.equal(page(ROW, pool("0", "0"), true, later(ROW, "liquidation")).status, "liquidated");
  });

  test(`${family}: with no later event the balances stand, dated once the read has failed`, () => {
    assert.equal(page(ROW, null, false, null), ROW);
    const { balancesAsOf, ...rest } = page(ROW, null, true, null);
    assert.deepEqual(rest, ROW);
    assert.equal(balancesAsOf.block, ROW.indexBlock);
    assert.equal(balancesAsOf.events, true);
    // The line on a later event names the same block.
    const lag = { indexBlock: ROW.indexBlock, tailBlock: ROW.indexBlock + 1, tailAt: 1, liquidatedSince: false };
    assert.equal(page(ROW, null, true, lag).balancesAsOf, undefined);
    assert.equal(page(ROW, pool("10", "150"), true, null).borrows, ROW.borrows);
    assert.deepEqual(laterEventLine(ROW), []);
  });
}
