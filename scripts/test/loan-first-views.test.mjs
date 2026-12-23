// The position overviews of the families told loan by loan: a closed
// position's status, peaks and figures are its latest loan's, and an earlier
// loan's liquidations are one line. The states are drawn in
// scripts/test/loan-first-views.render.mjs, run through tsx because the
// components import through `@/`.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/loan-first-views.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const has = (state, words) => assert.ok(got[state].text.includes(words), `${state} lacks "${words}"`);
const lacks = (state, words) => assert.ok(!got[state].text.includes(words), `${state} has "${words}"`);
const pending = (state) => (got[state].html.match(/data-first-view-pending=""/g) ?? []).length;

test("LlamaLend: the open overview says what it holds and where the price stands against its bands", () => {
  has("llOpen", "holds 7.42 WETH of collateral and 17.0K crvUSD of debt. Its health is 10.00%");
  has("llOpen", "would have to fall 20% for the AMM to start converting its collateral.");
  has("llOpen", "The orange mark is the debt at which health reaches 0");
  has("llInside", "The price is inside its bands, so the AMM is converting its collateral.");
  has("llBelow", "The price is below its bands, so the AMM has converted all of its collateral.");
  has("llBelow", "holds 0 WETH of collateral");
  assert.doesNotMatch(got.llOpen.html, /data-first-view-outcome|data-first-view-note/);
});

test("LlamaLend: a bar while the live read is out, a dash where it failed", () => {
  assert.equal(pending("llReading"), 4);
  assert.equal(pending("llFailed"), 0);
  has("llFailed", "Band state — Bands — Converted —");
  lacks("llFailed", "Its health is");
});

test("LlamaLend: a closed position states its latest loan", () => {
  has("llRepaid", "was closed on 15 Jun 2024, its debt repaid. The most it held was 387.41 wstETH");
  has("llRepaid", "7.5K crvUSD");
  lacks("llRepaid", "Collateral seized");
  has("llSeveral", "On its last loan, opened on 1 Apr 2024, the most it held was 141.5K crvUSD");
  has("llLiquidated", "was liquidated on 6 Dec 2025.");
  has("llLiquidated", "16.32 WETH , 56.5K crvUSD");
  // The partial liquidation's row states no debt after it: the loan owed at
  // least what that liquidation cleared.
  has("llLiquidated", "the most it owed was 96.3K crvUSD");
  has("llLiquidated", "For the owner: kept the 95,000 crvUSD borrowed; lost the 36.4374 WETH deposited.");
});

test("LlamaLend: an earlier loan's liquidation is told in the note", () => {
  for (const k of ["llLater", "llSelfClosed"]) {
    has(k, "Outcome Closed");
    lacks(k, "Outcome Liquidated");
    lacks(k, "Collateral seized");
  }
  has("llLater", "An earlier loan by this borrower in the market was liquidated 2 times, last on 6 Dec 2025.");
  has("llSelfClosed", "Earlier loans by this borrower in the market were liquidated 3 times, last on 18 Nov 2025.");
  has("llUnlisted", "An earlier loan by this borrower in the market was liquidated 2 times");
  lacks("llUnlisted", "liquidated in part");
  assert.doesNotMatch(got.llReopened.html, /data-first-view-note/);
});

test("LlamaLend: an open loan liquidated in part says so, and says less without the whole history", () => {
  has("llPartial", "It was liquidated in part on 3 Feb 2025.");
  has("llPartialWindow", "It has been liquidated 2 times.");
  lacks("llPartialWindow", "in part");
});

test("LlamaLend: without the loan's end the overview gives no peak and says why", () => {
  has("llUnread", "ended on 6 Dec 2025 after a liquidation. Open for");
  has("llUnread", "has not read the position's whole history");
  has("llUnended", "No event listed here leaves the loan without debt");
  for (const k of ["llUnread", "llUnended"]) lacks(k, "The most it");
});

test("LlamaLend: each recorded loan's interest is what left its debt beyond what was borrowed", () => {
  const lives = JSON.parse(got.llLives.text);
  assert.ok(Math.abs(lives["closed-repaid"].interest - 7539.718259591305) < 1e-6);
  assert.equal(lives["open-interest"].interest, null);
  assert.deepEqual(
    Object.entries(lives)
      .filter(([, l]) => l.endedByLiquidation)
      .map(([k]) => k),
    ["liquidated-twice"],
  );
});

test("LlamaLend: a live loan wins over an index that calls the position closed", () => {
  assert.deepEqual(JSON.parse(got.llLiveView.text), {
    ahead: "open",
    sameBlock: "open",
    liquidated: "open",
    older: "closed",
    noLoan: "closed",
    noRow: "open",
    unread: "closed",
  });
});

test("f(x): the open overview says what it holds and how far the pool's two lines are", () => {
  has("fxOpen", "holds 1.99 stETH of collateral and 2.2K fxUSD of debt. Its LTV is 40.5%");
  has("fxOpen", "would have to fall 53.9% for a keeper to be able to rebalance it, and 57.3% to liquidate it.");
  has("fxOpen", "Liquidates at $1.15K min price (−57.3%)");
  has("fxPastRebalance", "past the pool's rebalance line, so a keeper can rebalance it.");
  // The card states this price in a tip once the position is past the line.
  has("fxPastRebalance", "Liquidates at $1.15K min price (−6.2%)");
  has("fxPastLiquidate", "past the pool's liquidation line, so a keeper can liquidate it.");
});

test("f(x): a bar while a read is out, a dash where it failed", () => {
  assert.equal(pending("fxReading"), 2);
  assert.equal(pending("fxFailed"), 0);
  has("fxFailed", "Rebalances at — Liquidates at —");
  assert.equal(pending("fxClosedOut"), 1);
  has("fxClosedFailed", "could not be read, so this figure is not shown. —");
  has("fxUnsettled", "have not been read yet.");
  lacks("fxUnsettled", "(wstETH) holds");
});

test("f(x): a closed position states its latest loan", () => {
  has("fxClosed", "On its last loan, opened on 29 Sep 2026, the most it held was 0.04 WBTC");
  has("fxClosed", "0.00000215 WBTC");
  lacks("fxClosed", "Collateral seized");
  has("fxLiquidated", "was liquidated on 3 Feb 2025. On its last loan, opened on 20 Jan 2025");
  has("fxLiquidated", "0.15 stETH Debt cleared");
  // 369.81 repaid and 1.23 written off.
  has("fxLiquidated", "371.05 fxUSD");
  has("fxLiquidated", "kept the 803.821 fxUSD borrowed on its last loan and not repaid");
  has("fxPoolLiquidated", "was liquidated on 19 Mar 2025. The most it held");
});

test("f(x): an earlier loan's liquidations are told in the note", () => {
  has("fxLater", "Outcome Closed 9 Apr 2026");
  has("fxLater", "An earlier loan on this position was liquidated 9 times, last on 3 Feb 2025.");
  lacks("fxLater", "Collateral seized");
  has("fxBefore", "An earlier loan on this position was liquidated 2 times, last on 3 Feb 2025.");
  lacks("fxBefore", "in part");
});

test("f(x): an open loan that was liquidated says whether that ended its borrowing", () => {
  has("fxPartial", "It was liquidated in part on 3 Feb 2025.");
  has("fxEndedBorrowing", "Its borrowing ended in a liquidation on 3 Feb 2025.");
  lacks("fxEndedBorrowing", "Rebalances at");
});

test("f(x): without the loan's rows the overview gives no peak and says why", () => {
  has("fxUnread", "ended on 9 Apr 2026 after a liquidation.");
  has("fxUnread", "has not read the position's whole history");
  has("fxNoEvents", "This position on f(x) (WBTC) is closed.");
  has("fxNoEvents", "has no recorded events");
  for (const k of ["fxUnread", "fxNoEvents"]) lacks(k, "The most it");
});

test("f(x): an event listed since the sweep states what the position holds", () => {
  const { swept, emptied, funded, laterRead, ended, basis, notStated } = JSON.parse(got.fxLatest.text);
  assert.deepEqual([swept.status, swept.colls], ["open", 9]);
  assert.deepEqual([emptied.status, emptied.colls], ["closed", 0]);
  assert.deepEqual([funded.status, funded.colls], ["open", 0.03591244]);
  assert.deepEqual(notStated, { status: "unknown", colls: null, raw: null });
  has("fxFundedAgain", "holds 2.01 stETH of collateral and 2.2K fxUSD of debt.");
  lacks("fxFundedAgain", "Closed");
  assert.deepEqual([laterRead.status, laterRead.colls], ["open", 0.05]);
  assert.deepEqual(ended, { status: "closed", liquidated: true });
  assert.deepEqual(basis, ["event", null]);
  // The LTV, the glance and the lines come back with the event block's price.
  has("fxFundedPriced", "Its LTV is 40.");
  has("fxFundedPriced", "for a keeper to be able to rebalance it");
  assert.match(got.fxFundedPriced.html, /data-first-view-eyeball/);
  assert.equal(pending("fxFundedReading"), 3);
});

test("f(x): figures from an event carry that event's receipts", () => {
  const [event, sweep] = JSON.parse(got.fxReceipts.text);
  assert.deepEqual(
    event.map((r) => [r.kind, r.sweep, r.event]),
    [
      ["chain", false, true],
      ["chain", false, true],
      ["derived", false, true],
    ],
  );
  assert.ok(sweep.every((r) => r.kind === "chain" && r.sweep && !r.event));
});

test("f(x): a closed position's word comes from its rows, then the served status, then its record", () => {
  assert.deepEqual(JSON.parse(got.fxEndedOrder.text), [false, true, false, true, false]);
  has("fxNullStatus", "Liquidated");
});

test("f(x): the served status words the last loan where the rows do not know it", () => {
  assert.deepEqual(JSON.parse(got.fxStatus.text), [false, false, true, null, null]);
});
