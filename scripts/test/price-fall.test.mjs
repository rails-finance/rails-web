// A fall to a liquidation line in whole percents is rounded down on every
// surface (lib/shared/price-fall.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { fallText, priceFallText } from "../../lib/shared/price-fall.ts";

test("a fall is rounded down, never up", () => {
  assert.equal(fallText(0.376), "37%");
  assert.equal(fallText(0.45), "45%");
  assert.equal(fallText(0.996), "99%");
  assert.equal(fallText(0.004), "under 1%");
  assert.equal(fallText(1), "over 99%");
  assert.equal(fallText(-0.2), "0%");
});

test("a health factor's fall is measured against 1, and is null at the line", () => {
  assert.equal(priceFallText(1.6, 1), "37%");
  assert.equal(priceFallText(1, 1), null);
});
