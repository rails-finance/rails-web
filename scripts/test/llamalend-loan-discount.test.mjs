// The market's loan discount on a LlamaLend event's sheet
// (`llamalendLoanDiscountAt`): the setter logs' own markers, read at the
// event's block. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { llamalendConfigChanges, llamalendLoanDiscountAt } = await import("../../lib/llamalend/config-log.ts");

const set = (block, loanDiscount, liquidationDiscount) => ({
  block,
  timestamp: 1_750_000_000 + block * 12,
  txHash: `0x${String(block).padStart(64, "0")}`,
  logIndex: 1,
  kind: "discounts",
  loanDiscount,
  liquidationDiscount,
});
const log = (sets, before = { block: 99, loanDiscount: 0.09, liquidationDiscount: 0.06 }) => ({
  controller: "0x1111111111111111111111111111111111111111",
  chainId: 1,
  fromBlock: 1,
  toBlock: 1000,
  before: { discounts: before, policy: null },
  sets,
});
const model = (l, changesUnavailable = false) => ({
  model: { changes: llamalendConfigChanges(l, [], "WETH/crvUSD"), changesUnavailable },
  read: "done",
});
const at = (l, block) => llamalendLoanDiscountAt(model(l), block);

test("before the first set, at it, between two and after the last", () => {
  const l = log([set(100, 0.11, 0.08), set(200, 0.2, 0.12)]);
  assert.equal(at(l, 50).text, "9 %");
  assert.equal(at(l, 100).text, "11 %");
  assert.equal(at(l, 199).text, "11 %");
  assert.equal(at(l, 900).text, "20 %");
  assert.equal(at(l, 50).info.source.block, 100);
  assert.equal(at(l, 900).info.source.block, 200);
});

test("a set that moved the liquidation discount alone is no loan discount", () => {
  assert.equal(at(log([set(100, 0.09, 0.045)]), 900), null);
});

test("while the flow model is out the discount is being read", () => {
  assert.equal(llamalendLoanDiscountAt({ model: null, read: "reading" }, 50), "reading");
  assert.equal(llamalendLoanDiscountAt({ model: null }, 50), "reading");
});

test("a log or a history that did not come back leaves it unread", () => {
  assert.equal(llamalendLoanDiscountAt(model(null, true), 50), "unread");
  assert.equal(llamalendLoanDiscountAt({ model: null, read: "failed" }, 50), "unread");
  assert.equal(llamalendLoanDiscountAt({ model: null, read: "withheld" }, 50), "unread");
});

test("logs with no set of it leave the row out, as does a page with no flow model", () => {
  assert.equal(at(log([]), 50), null);
  assert.equal(llamalendLoanDiscountAt(null, 50), null);
});

test("before a set whose earlier value is untold it is unread", () => {
  assert.equal(at(log([set(100, 0.11, 0.08)], null), 50), "unread");
  assert.equal(at(log([set(100, 0.11, 0.08)], null), 100).text, "11 %");
});
