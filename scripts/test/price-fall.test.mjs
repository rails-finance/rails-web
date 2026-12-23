// A fall to a liquidation line in whole percents is rounded down on every
// surface (lib/shared/price-fall.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { fallText, fallTextTenths, priceFallText } from "../../lib/shared/price-fall.ts";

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

test("Morpho's tenths keep one place under 10%, rounded down, and whole percents above", () => {
  assert.equal(fallTextTenths(1 - 1 / 1.05), "4.7%");
  assert.equal(fallTextTenths(0.048), "4.8%");
  assert.equal(fallTextTenths(0.0999), "9.9%");
  assert.equal(fallTextTenths(0.506), "50%");
  assert.equal(fallTextTenths(0.996), "99%");
  // hf 1.0007 is a 0.070% fall; hf 1.0004 a 0.040% one.
  assert.equal(fallTextTenths(1 - 1 / 1.0007), "under 0.1%");
  assert.equal(fallTextTenths(1 - 1 / 1.0004), "under 0.1%");
  assert.equal(fallTextTenths(0.001), "0.1%");
  assert.equal(fallTextTenths(0), "0%");
  assert.equal(fallTextTenths(-0.2), "0%");
});
