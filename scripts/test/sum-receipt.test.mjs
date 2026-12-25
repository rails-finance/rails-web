// A sum over many events is traced by its count row (lib/shared/prov-untraced.ts,
// lib/shared/sum-receipt.ts), and by nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { untracedInputs } from "../../lib/shared/prov-untraced.ts";

const short = (formula, ...labels) =>
  untracedInputs(
    formula,
    labels.map((label) => ({ label })),
  );

test("the count row stands for the terms of a sum or a count", () => {
  assert.deepEqual(short("Σ amount × price at block", "events added", "first"), []);
  assert.deepEqual(short("Σ (debt after − debt before)", "events added", "first"), []);
  assert.deepEqual(short("count(redemption events) · Σ redemption debt changes", "events added", "first"), []);
  assert.deepEqual(short("Σ seizedAssets of its Liquidate logs + Σ canceled", "events added", "first"), []);
});

test("what stands outside the sum is still an input", () => {
  assert.deepEqual(short("Σ taken out + supply now − Σ put in", "events added", "first"), ["supply", "now"]);
  assert.deepEqual(short("Σ taken out + supply now − Σ put in", "events added", "first", "supply now"), []);
});

test("a sum with a count and no date is short of its dates", () => {
  assert.deepEqual(short("Σ amount", "events added"), ["first"]);
  assert.deepEqual(short("Σ amount", "events added", "all in"), [], "one block stands for the dates");
});

test("without the count row a sum's terms are inputs", () => {
  assert.deepEqual(short("Σ amount × price", "amount"), ["price"]);
});
