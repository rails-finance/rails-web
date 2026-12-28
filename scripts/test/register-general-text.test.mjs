// The rule that keeps general text out of the text under a position's summary
// (scripts/lib/register-scan.mjs `generalSentences`).
import test from "node:test";
import assert from "node:assert/strict";
import { generalSentences } from "../lib/register-scan.mjs";

const found = (body) => generalSentences(`export const T = () => (${body});`).map((h) => h.text);

test("a sentence true of any position is found in markup, wrapped lines, values and strings", () => {
  assert.deepEqual(found("<p>Interest is written into the debt at\n   each event of the market.</p>"), [
    "Interest is written into the debt at each event of the market.",
  ]);
  assert.deepEqual(found("<li>It borrowed {n}. Each event is valued in {q} at the pool&rsquo;s price.</li>"), [
    "Each event is valued in ◆ at the pool’s price.",
  ]);
  assert.deepEqual(found('<p>{ok ? "Between events the line takes each day\'s close." : null}</p>'), [
    "Between events the line takes each day's close.",
  ]);
});

test("what happened to this position, and what its figures lack, is left alone", () => {
  assert.deepEqual(found("<p>Liquidations took {c} of collateral to clear {d} of debt.</p>"), []);
  assert.deepEqual(found("<p>Over its lifetime, this position deposited {c} and withdrew {d}.</p>"), []);
  assert.deepEqual(found("<p>The daily prices did not come back, so the chart keeps the latest one.</p>"), []);
});

test("a Learn more and a receipt keep their own words", () => {
  const src = `export function content(): LearnMoreContent { return { title: "T", details: [{ bold: "B", text: "Interest builds up at every block of the market." }] }; }
    const prov = { summary: "Each event is valued at the price of its block." };`;
  assert.deepEqual(generalSentences(src), []);
});

test("a label with this position's figure is not a sentence about every position", () => {
  assert.deepEqual(found("<li>Redemptions: {n} at the time, {m} at the latest block&apos;s price.</li>"), []);
  assert.equal(found("<li>Redemptions take collateral worth {n} from the riskiest loans first.</li>").length, 1);
});
