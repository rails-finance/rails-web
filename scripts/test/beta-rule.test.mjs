// The beta rule (rails-ops TO-DO-ui-jobs 1036): beta while any depth cell is
// not yet built or awaiting a first instance, unless overridden.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { betaGaps, betaNote } from "../../lib/shared/beta-rule.ts";

const ORDER = ["dashboard", "atBlockPrices", "llm", "forensics"];
const LABELS = {
  dashboard: "Live dashboard",
  atBlockPrices: "Prices at the block",
  llm: "Copy for LLM",
  forensics: "Liquidation forensics",
};

test("settled cells read stable: true, except and why hold no badge", () => {
  const row = { dashboard: true, atBlockPrices: { except: "V2 accounts" }, llm: { why: "no export" }, forensics: true };
  assert.equal(betaGaps(row, ORDER), null);
  assert.equal(betaNote(row, ORDER, LABELS), null);
});

test("a missing row or cell reads as not yet built, as cellFor reads it", () => {
  assert.deepEqual(betaGaps(undefined, ORDER), { notYet: ORDER, awaiting: [] });
  assert.deepEqual(betaGaps({ dashboard: true, atBlockPrices: true, llm: true }, ORDER), {
    notYet: ["forensics"],
    awaiting: [],
  });
});

test("not-yet and awaiting cells are named in the row's order", () => {
  const row = { dashboard: true, atBlockPrices: false, llm: false, forensics: { awaiting: "none fired" } };
  assert.deepEqual(betaGaps(row, ORDER), { notYet: ["atBlockPrices", "llm"], awaiting: ["forensics"] });
  assert.equal(
    betaNote(row, ORDER, LABELS),
    "Not yet built: Prices at the block and Copy for LLM. Awaiting the first on-chain instance: Liquidation forensics.",
  );
});

test("three not-yet cells list with commas and a closing and", () => {
  const row = { dashboard: false, atBlockPrices: false, llm: false, forensics: true };
  assert.equal(betaNote(row, ORDER, LABELS), "Not yet built: Live dashboard, Prices at the block and Copy for LLM.");
});

test("an override wins either way", () => {
  const gappy = { dashboard: false, atBlockPrices: true, llm: true, forensics: true };
  const settled = { dashboard: true, atBlockPrices: true, llm: true, forensics: true };
  assert.equal(betaNote(gappy, ORDER, LABELS, { beta: false, why: "test" }), null);
  assert.equal(betaNote(settled, ORDER, LABELS, { beta: true, note: "New." }), "New.");
});
