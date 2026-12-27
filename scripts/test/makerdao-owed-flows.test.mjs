// The MakerDAO event image's DAI (lib/makerdao/owed-flows.ts), over the saved
// Vault. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makerdaoOwedFlows } from "../../lib/makerdao/owed-flows.ts";

const { events } = JSON.parse(
  readFileSync(new URL("../fixtures/makerdao-position-page/sample.json", import.meta.url), "utf8"),
).timeline;
const repay = events.find((e) => e.actionLabel === "Repay DAI");

test("a repayment's image states the DAI repaid", () => {
  // The index's flow is the debt before its fee.
  assert.equal(Math.round(repay.flows[0].amountFormatted), 15724);
  assert.equal(Math.round(makerdaoOwedFlows(repay).flows[0].amountFormatted), 20000);
});

test("the collateral's flow is untouched", () => {
  const both = events.find((e) => e.flows.length === 2);
  const [coll] = makerdaoOwedFlows(both).flows;
  assert.deepEqual(coll, both.flows[0]);
});

test("with no rate at the block, the image states no DAI amount", () => {
  const { debtChange: _, ...data } = repay.context.data;
  const [flow] = makerdaoOwedFlows({ ...repay, context: { ...repay.context, data } }).flows;
  assert.equal(flow.decimalsUnread, true);
});
