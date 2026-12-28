// The price axis's labels (lib/shared/flows-price.ts `priceAxisLabels`): short,
// distinct, and near the tick they stand at.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { priceAxisLabels } = await import("../../lib/shared/flows-price.ts");

test("labels take the fewest places that keep them distinct", () => {
  assert.deepEqual(priceAxisLabels([1.5, 1, 0.95]), ["1.5", "1", "0.95"]);
  assert.deepEqual(priceAxisLabels([3000, 2500, 0]), ["3,000", "2,500", "0"]);
  assert.deepEqual(priceAxisLabels([12_000, 1_200_000]), ["12K", "1.2M"]);
});

test("a label is never far from its tick, alone or among others", () => {
  assert.deepEqual(priceAxisLabels([1.15]), ["1.15"]);
  assert.deepEqual(priceAxisLabels([1.5, 0.5]), ["1.5", "0.5"]);
});
