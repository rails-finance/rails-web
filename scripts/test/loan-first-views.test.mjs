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
  has("llBelow", "The price is below its bands.");
  lacks("llBelow", "so the AMM has converted all");
  has("llBelow", "all of its WETH converted by the AMM, against ");
  lacks("llBelow", "0 WETH");
  assert.doesNotMatch(got.llOpen.html, /data-first-view-outcome|data-first-view-note/);
});

test("LlamaLend: a bar while the live read is out, and why where it failed", () => {
  // The info bar's prices wait with the figures, here and on f(x).
  assert.equal(pending("llReading"), 6);
  assert.equal(pending("llFailed"), 0);
  has("llFailed", "Band state not read Bands not read Converted not read");
  lacks("llFailed", "Its health is");
  has(
    "llNoLoan",
    "The Controller reads no debt at block 24,400,000; the balances shown are from the last event we hold.",
  );
  lacks("llFailed", "the balances shown are");
  // The events show no debt either: the two agree.
  lacks("llNoLoanAgreed", "the balances shown are");
});

test("LlamaLend: a closed position states its latest loan", () => {
  has("llRepaid", "was closed on 15 Jun 2024, after 65 days , its debt repaid. The most it held was 387.41 wstETH");
  has("llRepaid", "7.5K crvUSD");
  lacks("llRepaid", "Collateral seized");
  has("llSeveral", "after its last loan was opened, its debt repaid. In that time the most it held was 141.5K crvUSD");
  has("llLiquidated", "was liquidated on 6 Dec 2025, after 4 months .");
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
  has("llUnread", "ended on 6 Dec 2025 (opening not read) after a liquidation.");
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
  // The card's tip carries over (a figure in it): the label is spoken "…, explain".
  has("fxOpen", "Liquidates at, explain $1.15K min price (−57.3%)");
  has("fxPastRebalance", "past the pool's rebalance line, so a keeper can rebalance it.");
  // The card states this price in a tip once the position is past the line.
  has("fxPastRebalance", "Liquidates at $1.15K min price (−6.2%)");
  has("fxPastLiquidate", "past the pool's liquidation line, so a keeper can liquidate it.");
});

test("f(x): a bar while a read is out, and why where it failed", () => {
  assert.equal(pending("fxReading"), 3);
  assert.equal(pending("fxFailed"), 0);
  has("fxFailed", "Rebalances at not read Liquidates at not read");
  assert.equal(pending("fxClosedOut"), 1);
  has("fxClosedFailed", "could not be read, so this figure is not shown. —");
  has("fxUnsettled", "have not been read yet.");
  lacks("fxUnsettled", "(wstETH) holds");
});

test("f(x): a closed position states its latest loan", () => {
  has("fxClosed", "after its last loan was opened. In that time the most it held was 0.04 WBTC");
  has("fxClosed", "0.00000215 WBTC");
  lacks("fxClosed", "Collateral seized");
  has("fxLiquidated", "was liquidated on 3 Feb 2025, 14 days after its last loan was opened. In that time the most");
  has("fxLiquidated", "0.15 stETH Debt cleared");
  // 369.81 repaid and 1.23 written off.
  has("fxLiquidated", "371.05 fxUSD");
  has("fxLiquidated", "kept the 803.821 fxUSD borrowed on its last loan and not repaid");
  has("fxPoolLiquidated", "was liquidated on 19 Mar 2025, after 55 days . The most it held");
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
  has("fxUnread", "ended on 9 Apr 2026 (opening not read) after a liquidation.");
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
  assert.equal(pending("fxFundedReading"), 5);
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

test("Lido Lend: the open borrow overview says what it holds and how far the liquidation line is", () => {
  has("lidoOpen", "holds 115.90 wstETH of collateral and 105.00 WETH of debt. Its LTV is 74.1%");
  has("lidoOpen", "would have to fall 24.4% for anyone to be able to liquidate it.");
  has("lidoOpen", "A lender has settled against it, taking 4.10 wstETH for 5.00 WETH of its debt, on 4 Dec 2026.");
  lacks("lidoOpen", "settlement queue");
  has("lidoOpen", "Liquidates at");
  has("lidoOpen", "103.90 wstETH");
  // Four figures and the price list.
  assert.equal(pending("lidoReading"), 5);
  assert.equal(pending("lidoFailed"), 0);
  has("lidoFailed", "LTV not read Liquidates at not read Borrow APY not read");
  lacks("lidoFailed", "would have to fall");
});

test("Lido Lend: a supply and vault shares have their own overview", () => {
  has("lidoLender", "has 145.00 WETH supplied, interest included.");
  has("lidoLender", "1.49%");
  // The figure and the price list.
  assert.equal(pending("lidoLenderReading"), 2);
  has("lidoVault", "has 20.33 WETH in the market's lender vault, interest included.");
  has("lidoVault", "0.25 WETH");
  has("lidoBoth", "The account also has 145.00 WETH supplied to the market.");
  has("lidoBoth", "The account also has 20.33 WETH in the market's lender vault.");
  has("lidoSupplyAfter", "has 145.00 WETH supplied");
  has("lidoSupplyAfter", "The account's borrowing in this market was liquidated on 5 Dec 2026.");
});

test("Lido Lend: a closed position states its latest life", () => {
  has("lidoSettled", "Settled 4 Dec 2026");
  has(
    "lidoSettled",
    "was closed by a settlement on 4 Dec 2026, after 1 day . The most it had in the market's lender vault was 32.80 WETH.",
  );
  has("lidoSettled", "2.00 wstETH");
  has(
    "lidoLiquidated",
    "was liquidated on 5 Dec 2026, after 2 days . The most it held was 15.00 wstETH and the most it owed was 17.80 WETH.",
  );
  // The settlement's 2 wstETH and 2.439 WETH, and the liquidation's 13 and 15.361.
  has("lidoLiquidated", "15.00 wstETH Debt cleared");
  has("lidoClosed", "The most it held was 0.50 wstETH, and it did not borrow.");
  lacks("lidoClosed", "Peak debt");
  has("lidoUnread", "ended on 5 Dec 2026 (opening not read) after a liquidation.");
  lacks("lidoUnread", "The most it");
});

test("Lido Lend: a position whose supply ended last reads by it, its liquidation in the note", () => {
  has("lidoLentLast", "Outcome Closed");
  has("lidoLentLast", "The account's borrowing in this market was liquidated on 5 Dec 2026.");
  has("lidoLentLastUnread", "Outcome Closed");
  has("lidoLentLastUnread", "The account's borrowing in this market has been liquidated.");
  // The side with the newest event; the borrow side on a tie.
  assert.deepEqual(JSON.parse(got.lidoLasts.text), [
    ["lend", "closed"],
    ["borrow", "liquidated"],
    ["borrow", "liquidated"],
  ]);
});

test("Lido Lend: a transfer to oneself starts no life, and an exit settles only what it says it settled", () => {
  const { selfTransfer, selfLast, exits } = JSON.parse(got.lidoVaultRows.text);
  assert.deepEqual(selfTransfer, ["settled", "settled"]);
  // One row with no move, at the balance before the log, whichever leg comes first.
  const one = [1, 3, "vault_transfer_self", "0", "20"];
  assert.deepEqual(selfLast, [one, one]);
  assert.deepEqual(exits, [
    [false, "closed"],
    [true, "settled"],
  ]);
});

test("Lido Lend: an earlier life's liquidation is told in the note", () => {
  has("lidoLater", "Outcome Closed 22 Apr 2027");
  has("lidoLater", "Before it last opened it was liquidated on 5 Dec 2026.");
  lacks("lidoLater", "Collateral taken");
  has("lidoEnded", "Its borrowing ended in a liquidation on 5 Dec 2026.");
  lacks("lidoEnded", "Its borrow capacity");
});

test("Lido Lend: a holding the head read finds wins over an index that calls the position ended", () => {
  has("lidoAhead", "holds 115.90 wstETH of collateral");
  has("lidoAhead", "Before it last opened it was liquidated on 5 Dec 2026.");
  lacks("lidoAhead", "Outcome");
  const said = JSON.parse(got.lidoWords.text);
  assert.deepEqual([said.ahead, said.older, said.unread], ["open", "liquidated", "liquidated"]);
  assert.equal(said.sameBlock, "open");
  // Borrow shares at the server's dust line hold nothing; one more is a position.
  assert.deepEqual(said.dust, ["liquidated", "open"]);
});

test("Lido Lend: an ended side is worded by its latest life", () => {
  const { liquidated, settled, closed, reopened, served } = JSON.parse(got.lidoWords.text);
  assert.deepEqual([liquidated, settled, closed, reopened], ["liquidated", "settled", "closed", "closed"]);
  assert.deepEqual([served.liquidated, served.depositor, served.banned], ["liquidated", "settled", "closed"]);
});

test("the glance: whole with nothing owed, blank and named where a side has no price or no read", () => {
  const rule = JSON.parse(got.glanceRule.text);
  assert.deepEqual(rule, {
    share: { share: 0.25 },
    over: { share: 1 },
    repaid: { share: 0 },
    repaidUnpriced: { share: 0 },
    emptied: { share: null },
    heldUnpriced: { share: null, unavailable: true },
    owedUnpriced: { share: null, unavailable: true },
    notRead: { share: null, unavailable: "not read" },
  });
  assert.deepEqual(JSON.parse(got.glanceSky.text), {
    read: { drawn: true, receipt: "totalSupply × chi ÷ 10^27", apart: false },
    otherBlock: { drawn: true, names: true, receipt: "totalSupply × chi ÷ 10^27", apart: true },
    noSupply: { drawn: false, unavailable: "not read" },
  });
  const glance = (name) => {
    const { html } = got[name];
    if (!html.includes("data-first-view-eyeball")) return "none";
    if (/<div class="mt-3[^>]*data-first-view-pending=""/.test(html)) return "waits";
    const says = html.match(/data-first-view-eyeball-unavailable="">([^<]*)</)?.[1];
    return says ?? (/bg-blue-500" data-glance-track/.test(html) ? "drawn" : "empty");
  };
  const at = {
    glanceLido: "drawn",
    glanceLidoRepaid: "none",
    glanceLidoUnpriced: "price unavailable",
    lidoReading: "waits",
    lidoFailed: "not read",
    glanceLlama: "drawn",
    glanceLlamaRepaid: "drawn",
    glanceLlamaUnpriced: "price unavailable",
    glanceLlamaConverted: "drawn",
    glanceLlamaReading: "waits",
    glanceLlamaFailed: "not read",
    fxOpen: "drawn",
    glanceFxUnpriced: "price unavailable",
    glanceFxFailed: "not read",
    glanceFxReading: "waits",
    fxUnsettled: "not read",
  };
  assert.deepEqual(Object.fromEntries(Object.keys(at).map((k) => [k, glance(k)])), at);
});

test("Lido Lend's glance tip lists the market's LLTV", () => {
  has("lidoOpen", "LLTV 98%.");
});

test("a side with nothing in it says so in words, and one not known says that instead", () => {
  has("llOwesOnly", "owes 17.0K crvUSD, with no collateral.");
  has("llUnstated", "holds an unstated amount of collateral and 17.0K crvUSD of debt.");
  has("llNoLoanAgreed", "holds 7.42 WETH of collateral and owes nothing.");
  has("llLoanUntold", "holds 7.42 WETH of collateral. Its debt was not read.");
  has("lidoDebtUnstated", "holds 115.90 wstETH of collateral. Its debt was not read.");
  for (const name of ["llLoanUntold", "lidoDebtUnstated"]) lacks(name, "owes nothing");
  has("llDebtFailed", "holds 7.42 WETH of collateral. Its debt was not read.");
  has("fxOwesOnly", "owes 2.2K fxUSD, with no collateral.");
  has("fxUnstated", "owes 2.2K fxUSD. Its collateral was not read.");
  has("fxNoDebt", "of collateral and owes nothing.");
  has("lidoOwesOnly", "owes 105.00 WETH, with no collateral.");
  has("lidoEnded", "of collateral and owes nothing.");
});

test("f(x)'s info bar says when the sweep read its block, and not once the block's time is known", () => {
  assert.deepEqual(got.fxTaken, {
    sweep: String(Date.parse("2026-10-01T22:35:20Z") / 1000),
    timed: null,
    event: null,
    closed: null,
    listing: null,
  });
});
