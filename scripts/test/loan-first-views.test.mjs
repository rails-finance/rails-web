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

test("LlamaLend: an earlier loan's liquidation is the note's, not the status", () => {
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
  has("llUnread", "was liquidated on 6 Dec 2025. Open for");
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
    older: "closed",
    noLoan: "closed",
    noRow: "open",
    unread: "closed",
  });
});
