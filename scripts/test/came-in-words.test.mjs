/* The totals name what they hold, from the chart's own lines (ui-jobs 1352):
 * only the lines that hold something, a single one standing alone. */
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { cameInOf, cameInWords } = await import("../../lib/shared/came-in-words.ts");

const line = (label, more) => ({ key: label, label, event: "", side: "collateral", dir: "in", ...more });
const debt = (label, more) => line(label, { side: "debt", ...more });
const said = (...lines) => cameInWords(lines, "deposited");

test("each act once, in the chart's order, and one alone stands alone", () => {
  const supplied = line("Supplied");
  const received = line("Received by transfer");
  const swapped = line("Swapped in");
  assert.deepEqual(said(supplied), { word: "Supplied" });
  assert.deepEqual(said(received), { word: "Received" });
  assert.deepEqual(said(supplied, received), { word: "Supplied and received" });
  assert.deepEqual(said(supplied, received, swapped), { word: "Supplied, received and swapped in" });
  assert.deepEqual(said(line("Collateral supplied"), line("Base supplied")), { word: "Supplied" });
  assert.deepEqual(said(), { word: "Deposited" });
});

test("a line's own word where its label gives none", () => {
  const put = line("Deposited", { totalWord: "put in" });
  const start = line("Held when this list starts", { totalWord: "held at the start" });
  assert.deepEqual(said(put, line("Received by transfer")), { word: "Put in and received" });
  assert.deepEqual(said(start, line("Staked"), line("Received")), {
    word: "Held at the start, staked and received",
  });
});

test("what builds on a deposit is earned; what builds on a debt comes with it", () => {
  assert.deepEqual(said(line("Deposited"), line("BOLD yield paid in", { flow: "interest" })), {
    word: "Deposited and earned",
  });
  const borrowed = debt("Borrowed");
  assert.deepEqual(said(borrowed, debt("Interest accrued", { flow: "interest" })), {
    word: "Borrowed",
    with: "interest",
  });
  assert.deepEqual(said(borrowed, debt("Interest", { builds: true }), debt("Fees")), {
    word: "Borrowed",
    with: "interest and fees",
  });
  assert.deepEqual(said(borrowed, debt("Borrowed in trades"), debt("Borrowed to liquidate")), { word: "Borrowed" });
  assert.deepEqual(said(debt("Minted")), { word: "Minted" });
  assert.deepEqual(said(debt("Interest accrued", { flow: "interest" })), { word: "Interest" });
  // A token's name keeps its case.
  assert.deepEqual(said(borrowed, debt("Net PSM shares added")), { word: "Borrowed", with: "net PSM shares added" });
});

test("a side's lines count where they hold something at the last stop, or since the last event", () => {
  const buckets = [line("Deposited"), line("Received by transfer"), debt("Borrowed")];
  const model = (cum, more) => ({ buckets, rows: [{ cum: {} }, { cum }], live: {}, ...more });
  assert.equal(cameInOf(model({ Deposited: 5, "Received by transfer": 0 }), "collateral").word, "Deposited");
  assert.equal(cameInOf(model({ "Received by transfer": 2 }), "collateral").word, "Received");
  assert.equal(cameInOf(model({}), "debt").word, "Borrowed");
  const pending = { live: { pending: [{ bucket: "Received by transfer", usd: 3 }] } };
  assert.equal(
    cameInOf(model({ Deposited: 5 }, { ...pending, secondHeld: true }), "collateral").word,
    "Deposited and received",
  );
  // Only where the total adds it.
  assert.equal(cameInOf(model({ Deposited: 5 }, pending), "collateral").word, "Deposited");
});
