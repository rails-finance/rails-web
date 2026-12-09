// A run card's verbs (lib/shared/run-verbs.ts, ui-jobs 998b): the group
// sentence and the count chip's tooltip for a Compound V3 liquidation run,
// whose legs are "Debt paid off" and "Taken" (lib/compound/timeline-runs.tsx,
// lib/compound-base/timeline-folders.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test/run-verbs.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as V from "../../lib/shared/run-verbs.ts";

const compound = [
  { verb: "Debt paid off", amount: "15K", symbol: "USDC" },
  { verb: "Taken", amount: "10", symbol: "WETH" },
];

test("a Compound liquidation run's sentence says what the market did, in the past tense", () => {
  // The card's sentence with no "who": count, span, then the sums.
  const sentence = `2 liquidations on 1 Sep '25 ${V.runSumsWords(compound)}.`;
  assert.equal(sentence, "2 liquidations on 1 Sep '25 paid off 15K USDC and took 10 WETH.");
  // A repeated verb is said once.
  assert.equal(
    V.runSumsWords([...compound, { verb: "Taken", amount: "0.5", symbol: "WBTC" }]),
    "paid off 15K USDC and took 10 WETH and 0.5 WBTC",
  );
});

test("a Compound liquidation run's count tooltips name the rows by what happened", () => {
  assert.equal(
    V.runRowsTitle(2, "Debt paid off"),
    "2 rows where the market paid off debt, grouped in this row; open it to see each",
  );
  assert.equal(
    V.runRowsTitle(1, "Taken"),
    "1 row where the market took collateral, grouped in this row; open it to see each",
  );
});

test("other families' verbs keep their words", () => {
  assert.equal(V.runPastTense("Withdrawn"), "withdrew");
  assert.equal(V.runPastTense("Debt cleared"), "cleared");
  assert.equal(V.runPastTense("Repaid"), "repaid");
  assert.equal(V.runRowsTitle(3, "Repaid"), "3 repaid rows, grouped in this row; open it to see each");
});
