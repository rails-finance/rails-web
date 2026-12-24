// A dollar figure of 0 is the whole product only where there are no tokens: a
// product under half a cent rounds to 0 and its receipt says so.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { DIFFERENCE_NOTE } = await import("../../lib/utils/format.ts");
const { dollarReceipt, productDigits, tokenUsd } = await import("../../lib/shared/token-dollars.ts");
const info = { kind: "chain", summary: "A figure." };
const drawn = (tokens, price, digits) => {
  const { info: i, value } = dollarReceipt(info, tokenUsd(tokens, price, digits), productDigits(tokens, price, digits));
  return [value, i.summary.includes(DIFFERENCE_NOTE)];
};

test("a product under half a cent, without its digits, is 0 and approximate", () => {
  assert.equal(tokenUsd(0.004, 0.75), 0);
  assert.equal(drawn(0.004, 0.75)[1], true);
  assert.equal(drawn(0.004, 0.75, { amount: "0.004" })[1], true);
});

test("the same product with its digits is stated whole", () => {
  assert.deepEqual(drawn(0.004, 0.75, { amount: "0.004", price: "0.75" }), ["0.003", false]);
});

test("no tokens are worth exactly 0", () => {
  assert.deepEqual(
    [drawn(0, 0.75), drawn(0, 0.75, { price: "0.75" })].map((x) => x[1]),
    [false, false],
  );
  assert.equal(Number(drawn(0, 0.75)[0]), 0);
});
