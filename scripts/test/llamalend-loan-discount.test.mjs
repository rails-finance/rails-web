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
const at = (l, block) => llamalendLoanDiscountAt(llamalendConfigChanges(l, [], "WETH/crvUSD"), block);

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

test("no logs, no row; nor before a set whose earlier value is untold", () => {
  assert.equal(at(null, 50), null);
  assert.equal(llamalendLoanDiscountAt(undefined, 50), null);
  assert.equal(at(log([set(100, 0.11, 0.08)], null), 50), null);
  assert.equal(at(log([set(100, 0.11, 0.08)], null), 100).text, "11 %");
});
