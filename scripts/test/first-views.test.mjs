// The position overviews built from each family's card: the card's
// amounts lead, its figures follow in a fixed order with "—" where unread, a
// position with no debt drops the debt's parts, and a closed one shows its
// outcome, peaks and lifetime figures. The states are drawn in
// scripts/test/first-views.render.mjs, run through tsx because the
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
      "scripts/test/first-views.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const has = (state, words) => assert.ok(got[state].text.includes(words), `${state} lacks "${words}"`);
const lacks = (state, words) => assert.ok(!got[state].text.includes(words), `${state} has "${words}"`);

test("SparkLend: the card's sides lead, the glance marks the liquidation threshold", () => {
  assert.match(got.sparkLive.html, /data-spark-first-view=""/);
  assert.match(got.sparkLive.html, /data-first-view-headline="collateral"[\s\S]*data-first-view-headline="debt"/);
  has("sparkLive", "The orange mark is the 82.5% liquidation threshold: a health factor of 1.");
  // The threshold the tip names is listed under it with its receipt, and read out.
  has("sparkLive", "a health factor of 1. Liquidation threshold 82.5%.");
  has("sparkLive", "Health factor");
  has("sparkLive", "2.06");
  has("sparkLive", "Borrow APY Borrow APY.");
  has("sparkLive", "5.20%");
  has("sparkLive", "Room to borrow");
  assert.doesNotMatch(got.sparkLive.html, /data-first-view-map/);
});

test("SparkLend: before the Pool read the threshold mark and the rows wait", () => {
  lacks("sparkReading", "The orange mark");
  lacks("sparkReading", "Room to borrow —");
  assert.equal((got.sparkReading.html.match(/data-first-view-pending=""/g) ?? []).length >= 3, true);
});

test("SparkLend: the health factor says it was not read only once the Pool read has failed", () => {
  lacks("sparkReading", "not read");
  assert.doesNotMatch(got.sparkUnread.html, /animate-pulse|data-card-pending/);
  has("sparkUnread", "not read, reload to try again");
  has("sparkUnread", "Room to borrow not read Liquidates at not read");
});

test("SparkLend: several supplies that back no borrowing open to their assets", () => {
  const note = got.sparkApartSeveral.html.split("Supplied, not collateral").slice(1).join("");
  assert.match(note, /USDC/);
  assert.match(note, /DAI/);
  assert.match(note, /<button[^>]*aria-expanded="false"/);
});

test("SparkLend: a closed account whose balances moved away says so", () => {
  has("sparkTransferred", "Its last supplied balance moved to another account as an spToken transfer.");
  lacks("sparkClosed", "spToken transfer");
});

test("SparkLend: a closed account's peak labels say what a peak is", () => {
  const several = /Peaks of different reserves need not coincide/g;
  assert.equal(got.sparkPeaks.html.match(several)?.length, 1, "the side with two assets alone");
  has("sparkPeaks", "The largest balance it reached at any event, interest to then included.");
});

test("SparkLend: no debt drops the debt side, the glance and the debt's figures", () => {
  assert.doesNotMatch(got.sparkNoDebt.html, /data-first-view-headline="debt"/);
  assert.doesNotMatch(got.sparkNoDebt.html, /data-first-view-eyeball/);
  lacks("sparkNoDebt", "Health factor");
  lacks("sparkNoDebt", "Liquidates at");
  lacks("sparkNoDebt", "Room to borrow");
  lacks("sparkSuppliedOnly", "Room to borrow");
});

test("SparkLend: a closed account's outcome, peaks, summary and time open", () => {
  has("sparkClosed", "Outcome Closed 21 Jan 2026");
  has("sparkClosed", "This account on SparkLend was closed on 21 Jan 2026, after 3 months . At its peak it supplied");
  lacks("sparkClosed", "Open for");
  has("sparkClosed", "3 months");
  lacks("sparkClosed", "last opened");
});

test("SparkLend: an account opened again tells its last life, an earlier liquidation in the note", () => {
  has("sparkReopened", "Outcome Closed 21 Jan 2026");
  has(
    "sparkReopened",
    "This account on SparkLend was closed on 21 Jan 2026, 3 months after it was last opened. In that time it supplied at most",
  );
  has("sparkReopened", "3 months");
  assert.match(got.sparkReopened.html, /data-aave-liquidation-note=""/);
  has("sparkReopened", "It was liquidated on 27 Mar 2025, before it last started from nothing.");
  has("sparkLiquidatedThenClosed", "Outcome Liquidated 16 Jan 2026");
  has("sparkLiquidatedThenClosed", "was liquidated on 16 Jan 2026 and closed on 21 Jan 2026, after 3 months .");
  assert.doesNotMatch(got.sparkLiquidatedThenClosed.html, /data-aave-liquidation-note/);
  has("sparkReopenedOpen", "It has been liquidated once, on 27 Mar 2025.");
});

test("SparkLend: with its lives not read, a closed account's liquidations are told once", () => {
  has("sparkUnreadLives_closed", "It has been liquidated 2 times.");
  assert.doesNotMatch(got.sparkUnreadLives_liquidated.html, /data-aave-liquidation-note/);
});

test("Morpho: the market's LTV against its LLTV on the glance, the card's figures beside it", () => {
  assert.match(got.morphoLive.html, /data-morpho-first-view=""/);
  has("morphoLive", "The orange mark is the market's LLTV, 94.5%");
  has("morphoLive", "This position on Morpho Blue (wstETH / WETH) holds");
  has("morphoLive", "Health factor");
  has("morphoLive", "1.25");
  // The read's rate is a fraction a year, 0.04, compounded per second.
  assert.match(got.morphoLive.text, /Borrow APY Borrow APY\.[^—]*\b4\.08%/);
  assert.match(got.morphoLive.html, /data-past-line="[^"]*a liquidator takes a 1\.68% bonus in collateral/);
  lacks("morphoLive", "a liquidator takes a");
  has("morphoLive", "Liquidates on a drop of");
  has("morphoNearLine", "can be liquidated. 4.7%");
  // At hf 1.0004 the fall is 0.04%: it reads "under 0.1%", never "0.0%".
  assert.doesNotMatch(got.morphoAtLine.text, /0\.0%/);
  has("morphoAtLine", "can be liquidated. under 0.1%");
});

const LTV_LINE = "Borrowing stands at";
const COST = "At this rate the debt costs about";

test("Morpho: the loan-to-value is a number against the market's LLTV, only beside a debt that was read", () => {
  // 18.2 of debt over 24 of collateral value.
  assert.match(
    got.morphoLive.text,
    /Borrowing stands at 75\.8% of the collateral's value, against the market's LLTV of 94\.5%/,
  );
  assert.match(got.morphoPast.text, /Borrowing stands at 95\.8% of the collateral's value/);
  assert.match(
    got.morphoPast.html,
    /data-past-line="Anyone can repay[^"]*Morpho Blue has no pause\."[\s\S]*data-morpho-note="ltv"/,
  );
  for (const state of ["morphoNoDebt", "morphoUnread", "morphoClosed"]) lacks(state, LTV_LINE);
});

test("Morpho: a year's cost of the debt is in the borrow rate's tip, its arithmetic in the receipt", () => {
  // 18.2 × (e^0.04 − 1) = 0.7428.
  has("morphoLive", `${COST} 0.74 WETH a year.`);
  for (const state of ["morphoNoDebt", "morphoUnread", "morphoClosed"]) lacks(state, COST);
  const inputs = Object.fromEntries(got.morphoCostReceipt.inputs.map((i) => [i.label, i.value]));
  assert.equal(inputs["debt now"], "18.2 WETH");
  assert.match(inputs["costs per year"], /^0\.7427\d* WETH$/);
});

test("Morpho: an open position liquidated before says how often", () => {
  has("morphoPast", "Liquidators seized collateral from this position 2 times.");
  has("morphoPastDated", "Liquidators seized collateral from this position 3 times, last on 5 Jul 2025.");
  has("morphoOnceLiquidated", "Liquidators seized collateral from this position at least once.");
  for (const state of ["morphoLive", "morphoNoDebt", "morphoClosed"])
    lacks(state, "Liquidators seized collateral from this position");
});

test("Morpho: the tips say what sets and what changes each figure", () => {
  has("morphoLive", "Anyone can add to it;");
  has("morphoLive", "It is recorded as borrow shares");
  has("morphoLive", "The oracle was chosen when the market was created.");
  has("morphoPt", "A PT redeems for up to one unit");
  lacks("morphoLive", "A PT redeems");
  has("morphoLiquidated", "one seizure need not empty the position");
  lacks("morphoClosed", "one seizure need not empty");
  has("morphoClosed", "The peak debt can be from another event.");
  has("morphoClosed", "The highest of what was borrowed less what was repaid");
  lacks("morphoClosedOwed", "The highest of what was borrowed less what was repaid");
});

test("Morpho: each way a position ended is told apart", () => {
  const REPAID = "its debt repaid and its collateral withdrawn";
  has("morphoClosed", REPAID);
  has("morphoNeverBorrowed", "was closed on 21 Jan 2026 (opening not read), its collateral withdrawn.");
  has("morphoNeverBorrowed", "and it never borrowed");
  has("morphoEmptied", "was liquidated on 21 Jan 2026 (opening not read).");
  has("morphoEmptied", "Liquidators seized collateral once; the last seizure took all that was left.");
  const after = {
    morphoLiqRepaid: "the owner then repaid the debt left and withdrew the collateral left.",
    morphoLiqWithdrew: "the owner then withdrew the collateral left.",
    morphoLiqClosed: "the owner then closed the position.",
  };
  for (const [state, words] of Object.entries(after)) {
    has(state, "Outcome Outcome. Liquidators seized collateral");
    has(state, "was closed on 21 Jan 2026 (opening not read).");
    has(state, `Liquidators seized collateral once; ${words}`);
  }
  for (const state of ["morphoNeverBorrowed", "morphoEmptied", ...Object.keys(after)]) lacks(state, REPAID);
});

test("Morpho: the outcome is dated by the liquidation, the closing by its last event", () => {
  has("morphoLiqLater", "Liquidated 5 Jul 2025");
  has("morphoLiqLater", "was liquidated on 5 Jul 2025 and closed on 21 Jan 2026, after 13 months .");
  has("morphoLiqLater", "Liquidators seized collateral 3 times, last on 5 Jul 2025; the owner then repaid");
  // No date is given to a liquidation the page has not read.
  has("morphoLiqUndated", "was closed on 21 Jan 2026 (opening not read).");
  assert.doesNotMatch(got.morphoLiqUndated.text, /Liquidated 21 Jan 2026|was liquidated/);
});

test("Aave V3 and SparkLend: a debt with no collateral left says so, by the live read alone", () => {
  for (const [state, protocol] of [
    ["spark", "SparkLend"],
    ["aave", "Aave V3"],
  ]) {
    for (const s of [`${state}Bare`, `${state}BareBehind`]) {
      assert.match(
        got[s].text,
        new RegExp(`This account on ${protocol} has no collateral left, and .* of debt remains\\.`),
      );
      has(s, "None");
      has(s, "Liquidation no collateral left");
      lacks(s, "liquidatable now");
      lacks(s, "of collateral");
    }
    for (const s of ["BareUnread", "BareStale", "AheadSafe", "AheadPast"]) lacks(`${state}${s}`, "no collateral left");
    has(`${state}BareUnread`, "not read");
    assert.match(got[`${state}BareUnread`].text, / owes [\d. ]*6\.86 DAI ?\. Its collateral was not read\./);
    has(`${state}AheadPast`, "liquidatable now");
    // Under None the dropdown keeps the supply that is not collateral, and
    // none of the index's collateral or its total.
    const [coll] = got[`${state}BareParts`];
    assert.equal(coll.count, 1);
    assert.equal(coll.breakdown, false);
    assert.equal(coll.lead, "None");
    assert.deepEqual(
      coll.besides.map(([id]) => id),
      ["not-collateral"],
    );
    assert.doesNotMatch(coll.besides[0][1], /WETH|wstETH|37,200/);
  }
});

test("Morpho: a live read that failed leaves no figure waiting", () => {
  // The live read is ahead of an open row: what it found, with no closing date.
  has(
    "morphoLiveEmpty",
    "holds nothing at the block this page is read at. The event that emptied it is not listed yet.",
  );
  assert.match(got.morphoLiveEmpty.text, /on-chain authorization\. None This position/);
  assert.doesNotMatch(got.morphoLiveEmpty.text, /—|Outcome|closed on|21\.4|20\.00/);
  // A read from before the newest event claims no emptying.
  has("morphoReadBehind", "has no collateral and no debt.");
  lacks("morphoReadBehind", "not listed yet");
  lacks("morphoReadBehind", "holds nothing");
  // Open for its supply alone, and the live read did not give the supply.
  has("morphoSupplyRowOpenUnread", "None This position on Morpho Blue (wstETH / WETH) has no collateral and no debt.");
  has("morphoSupplyRowOpenUnread", "so a supply this account may hold is not shown.");
  assert.doesNotMatch(got.morphoSupplyRowOpenUnread.text, /Outcome|losed/);
  assert.equal(got.morphoSupplyRowOpen.text, got.morphoSupplyRepaid.text);
  has("morphoUnread", "Borrow APY not read Room to borrow not read Liquidates on a drop of not read");
  assert.doesNotMatch(got.morphoUnread.html, /data-skel-bar|data-card-pending|data-panel-pending/);
});

test("Morpho: collateral with no debt says what it can borrow", () => {
  assert.match(got.morphoNoDebt.text, /Room to borrow[^—]* 22\.6?[78]? WETH/);
});

test("Morpho: a closed position's outcome, peaks, summary and time open", () => {
  has("morphoClosed", "Outcome Closed 21 Jan 2026");
  has(
    "morphoClosed",
    "This position on Morpho Blue (wstETH / WETH) was closed on 21 Jan 2026, after 45 days , its debt repaid and its collateral withdrawn.",
  );
  lacks("morphoClosed", "Open for");
  has("morphoClosed", "45 days");
  has("morphoClosed", "The most it held was 25.00 wstETH and the most it owed was 21.00 WETH");
  assert.doesNotMatch(got.morphoClosed.html, /data-first-view-eyeball/);
});

test("SparkLend: what backs no borrowing stands under the summary, or leads alone", () => {
  assert.match(got.sparkApart.html, /data-first-view-note=""[\s\S]*data-spark-not-collateral=""/);
  has("sparkApart", "Supplied, not collateral");
  // One reserve backs the debt: its price is what falls to the line.
  has("sparkApart", "Liquidates at");
  has("sparkApart", "$1.46K");
  assert.doesNotMatch(got.sparkSuppliedOnly.html, /data-first-view-note/);
  has("sparkSuppliedOnly", "which backs no borrowing.");
  lacks("sparkSuppliedOnly", "Supplied, not collateral");
});

test("SparkLend: the card names the account, so the heading and its menu are drawn", () => {
  assert.deepEqual(got.sparkHeading, ["Ethereum"]);
});

test("SparkLend: a closed account with grouped rows reads its first event to its last", () => {
  has("sparkClosedUnread", "First to last event");
});

test("SparkLend's lives: a row that leaves an empty account empty starts none and moves no end", () => {
  assert.deepEqual(got.sparkTrailing, [{ from: 1_769_000_000 - 86400 * 30, to: 1_769_000_000 }]);
});

test("Aave V3: the glance's tip lists the liquidation threshold as a figure", () => {
  has("aaveLive", "a health factor of 1. Liquidation threshold 82.5%.");
  assert.match(got.aaveLive.html, /data-reveal-tip=""/);
});

test("Aave V3: a closed account with grouped events counts from its first event's date", () => {
  has("aaveClosed", "First to last event");
  lacks("aaveClosed", "Open for");
  has("aaveClosed", "7 months");
  has("aaveClosed", "Any time it stood empty in between is included.");
  has("aaveClosedUnread", "(opening not read)");
  lacks("aaveClosedUnread", "7 months");
});

test("Maker: the type's minimum on the glance, the card's four figures", () => {
  assert.match(got.makerLive.html, /data-makerdao-first-view=""/);
  has("makerLive", "The orange mark is where the collateral ratio falls to the type's minimum, 150%");
  has("makerLive", "there the vault can be liquidated. Minimum ratio 150%.");
  has("makerLive", "This vault on Maker (ETH-A) holds");
  has("makerLive", "Collateral ratio");
  has("makerLive", "Stability fee");
  has("makerLive", "Liquidates at");
  has("makerLive", "before liquidation. $1,485.00");
  // Rho read: the debt is art × the rate Jug.drip would set at the read block.
  has("makerLive", "plus the stability fee up to the block it was read at");
  lacks("makerLive", "plus the stability fee up to the last update of ETH-A's rate");
  // No rho: the Vat's rate holds the fee up to the ilk's last drip.
  has("makerNoRho", "plus the stability fee up to the last update of ETH-A's rate");
  lacks("makerNoRho", "plus the stability fee up to the block it was read at");
  // The liquidation price's tip names the fee since the last drip where it was read.
  has("makerLive", "The debt includes the stability fee since ETH-A's rate was last updated.");
  lacks("makerNoRho", "The debt includes the stability fee since");
  // The wallet card: the stored row until the head read, then the read debt,
  // so its debt and ratio agree with the row's debtUsd and buffer.
  has("makerWalletStored", "9,890.01");
  has("makerWalletStored", "plus the stability fee up to the last update of ETH-A's rate");
  has("makerWalletHead", "9,900");
  lacks("makerWalletHead", "9,890.01");
  has("makerWalletHead", "plus the stability fee up to the block it was read at");
  has("makerWalletStored", "303.3%");
  has("makerWalletHead", " 303%");
});

test("Polaris: the fall to the 115% line is stated from the live read, with its price in the tip", () => {
  has("polarisLive", "1,904.8%");
  has("polarisLive", "Liquidates on a drop of");
  has("polarisLive", "Liquidates at 467 USDp. pETH price now 7,739 USDp.");
  assert.equal(got.polarisLive.notice, "");
});

test("Polaris: an unanswered live read leaves the last event's amounts and dashes, and says so", () => {
  has("polarisUnread", "At the last event we hold");
  has("polarisUnread", "The live read did not answer, so this figure is not shown.");
  has("polarisUnread", "Not recorded yet");
  lacks("polarisUnread", "Liquidates at");
  assert.match(got.polarisUnread.notice, /^The live read did not answer\. The amounts leave out what has built up/);
  assert.equal(got.polarisWait.notice, "");
});

test("Polaris: under the minimum, another minimum and a debt below zero", () => {
  has("polarisBelow", "past the line now");
  assert.match(got.polarisBelow.notice, /under the 115% minimum, so anyone can liquidate this position now/);
  has("polarisOther", "The market gives 120.00% as its minimum ratio.");
  lacks("polarisOther", "Liquidates at");
  lacks("polarisOwed", "Collateral ratio");
  has("polarisOwed", "it is owed 25.00 USDp");
});

test("Polaris: a liquidated CDP states what was seized and what was left", () => {
  has("polarisLiquidated", "was liquidated on 30 Sep 2026");
  has("polarisLiquidated", "Left for the holder");
  assert.match(got.polarisLiquidated.notice, /^The liquidation left 12\.758 pETH for the holder/);
});

test("Maker: no debt drops the debt side, the glance and the debt's figures", () => {
  assert.doesNotMatch(got.makerNoDebt.html, /data-first-view-eyeball/);
  lacks("makerNoDebt", "Collateral ratio");
  lacks("makerNoDebt", "Liquidates at");
});

test("Maker: a vault's price cap, fee and exit fee stand under the summary", () => {
  has("makerUrn", "Governance caps Maker's SKY price at $0.0500, below the oracle's $0.0631.");
  has("makerUrn", "Of the debt, 1,500.00 USDS is stability fee and the rest is principal drawn.");
  has("makerUrn", "pays an exit fee of 5.00%.");
  assert.doesNotMatch(got.makerLive.html, /data-maker-vault-note/);
});

test("Maker: the notice names the vault under its minimum, auctions off and a minimum that moved", () => {
  has("makerUrnNotice", "the vault is under the 125% minimum; auctions for LSEV2-SKY-A are switched off.");
  has("makerMoved", "Governance moved the minimum ratio from 145% at the vault's newest event to 150%.");
  assert.equal(got.makerQuiet, null);
});

test("Maker: a closed vault's figures come from the flows replay and end at the emptying row", () => {
  // The card's last activity is a row two weeks after the vault emptied.
  has("makerClosed", "Closed 21 Jan 2026");
  lacks("makerClosed", "4 Feb 2026 This");
  has("makerClosed", "This ETH-A vault was closed on 21 Jan 2026, after 60 days .");
  has("makerClosed", "60 days");
  has("makerClosed", "Stability fee paid");
  has("makerClosed", "120.00 DAI");
  has("makerLiquidated", "This ETH-A vault was liquidated on 21 Jan 2026, after its collateral ratio fell");
  has("makerLiquidated", "100.00 DAI");
  has("makerLiquidated", "Collateral seized");
  has("makerLiquidated", "10.00 ETH");
  has("makerLiquidated", "9.1K DAI");
  // Unread, each figure keeps its place with a dash and says why.
  assert.equal((got.makerClosedUnread.text.match(/whole history, so this figure is not shown\. —/g) ?? []).length, 1);
});

test("Maker: an open vault with no debt says it cannot be liquidated", () => {
  has("makerNoDebt", "With no debt, the vault cannot be liquidated.");
  lacks("makerLive", "cannot be liquidated");
  // Without the chain read the page does not say it.
  lacks("makerNoDebtUnread", "cannot be liquidated");
});

test("Maker: the debt ceiling stands in the note where it sets the room to borrow", () => {
  has("makerCeilingBinds", "A debt ceiling sets the room to borrow: up to the ETH-A ceiling.");
  has("makerCeilingBinds", "5.0K");
  has("makerCeilingFull", "A debt ceiling sets the room to borrow: the ETH-A ceiling is full.");
  has("makerSystemBinds", "A debt ceiling sets the room to borrow: up to the global ceiling.");
});

test("Maker: where the minimum ratio sets the room, the ceiling is in the tip alone", () => {
  lacks("makerCeilingClear", "A debt ceiling sets");
  has("makerCeilingClear", "10.1K");
  has("makerCeilingClear", "the room under the ETH-A ceiling");
  // Ceilings not read bound nothing.
  lacks("makerLive", "A debt ceiling sets");
});

test("Maker: the stability fee's tip says what it comes to a year on today's debt", () => {
  has("makerLive", "On today's debt it comes to about 519.75 DAI a year.");
  lacks("makerNoDebt", "comes to about");
  lacks("makerUnread", "comes to about");
});

test("Maker: the liquidation price's tip says how far the price can fall to it", () => {
  // $1,485 against Maker's $3,000: 50.5%, never rounded up.
  has("makerLive", "The price can fall 50% before liquidation.");
  has("makerCapped", "Maker's capped price can fall 50% before liquidation.");
  // Under the line there is no fall left to state.
  lacks("makerUnder", "before liquidation");
  lacks("makerNoDebt", "before liquidation");
});

test("Maker: a closed vault's peak debt says in its tip what it is measured at", () => {
  has("makerClosed", "The most the vault owed at any of its events, stability fee accrued to that event included.");
});

test("Maker: auctions switched off stand in the notice, with debt and without", () => {
  const off = "Governance has switched off liquidation auctions for ETH-A";
  has("makerAuctionsOff", off);
  has("makerNoDebtAuctionsOff", off);
  // The minimum moving says nothing about a vault that owes nothing.
  lacks("makerNoDebtAuctionsOff", "minimum ratio");
  assert.equal(got.makerNoDebtQuiet, null);
});

/** A state's figures beside the summary. */
const figures = (state) => got[state].html.match(/data-first-view-figure\b/g)?.length ?? 0;

test("Maker: a liquidated vault's returned and unpaid amounts each stand where they apply", () => {
  has("makerReturned", "Credited to the vault");
  has("makerReturned", "2.50 ETH");
  lacks("makerReturned", "Left unpaid");
  has("makerShort", "Left unpaid");
  has("makerShort", "640.50 DAI");
  lacks("makerShort", "Credited to the vault");
  lacks("makerRunning", "Credited to the vault");
});

test("Maker: what the auctions sold, raised and charged is in Debt cleared's tip, with the fee", () => {
  has("makerReturned", "The auctions sold 7.50 ETH for 10.3K DAI, toward this debt and a penalty of 1.2K DAI.");
  has("makerReturned", "While it was open, the vault's debt built 100.00 DAI of stability fee.");
  // An auction still running has set its penalty and nothing else.
  has("makerRunning", "The auctions have this debt and a penalty of 1.2K DAI to raise.");
  lacks("makerRunning", "The auctions sold");
});

test("Maker: a liquidated vault has at most four figures", () => {
  const states = Object.keys(got).filter((s) => s.startsWith("maker") && got[s]?.html);
  for (const state of states) assert.ok(figures(state) <= 4, `${state} has ${figures(state)}`);
  // Seized, cleared, returned and left unpaid at once.
  assert.equal(figures("makerSeizedTwice"), 4);
});

test("Maker: an auction not read shows a dash and why, an older auction and a vault closed by its owner nothing", () => {
  assert.match(
    got.makerLiquidated.text,
    /has not read the vault's liquidation auctions, so this figure is not shown\. —/,
  );
  for (const state of ["makerOldAuction", "makerClosed", "makerClosedUnread"]) lacks(state, "Credited to the vault");
  has("makerOldAuction", "Debt cleared");
  has("makerOldAuction", "so what they sold and the penalty are not shown.");
});

test("Maker: the summary names the minimum in force at the liquidation, or leaves the number out", () => {
  has("makerReturned", "after its collateral ratio fell under the 145% minimum.");
  has("makerMinimumAtBlock", "after its collateral ratio fell under the 170% minimum.");
  has("makerMinimumUnread", "after its collateral ratio fell under the minimum.");
});

test("Maker: a liquidated vault's summary says how long it was open and that the owner kept what it drew", () => {
  has("makerReturned", "It was open for 60 days and at its peak held");
  has("makerReturned", "The owner kept the DAI the vault drew.");
  lacks("makerClosed", "The owner kept");
});

test("Maker: collateral an auction returned is dated once taken out, and noticed while it waits", () => {
  has("makerReturnedTaken", "The owner withdrew it on 21 Jan 2026.");
  lacks("makerReturned", "The owner took it out");
  has(
    "makerWaiting",
    "An auction credited 2.5 ETH to the vault as unlocked collateral, for the owner to withdraw. They may have done so.",
  );
  assert.equal(got.makerNotWaiting, null);
});

test("Maker: a vault seized more than once says how many times in Collateral seized's tip", () => {
  has("makerSeizedTwice", "Liquidations seized it 2 times.");
  has("makerSeizedTwice", "was liquidated on 20 Jan 2026");
  lacks("makerReturned", "Liquidations seized it");
});

test("Maker: a vault used again after a liquidation tells its later life, the liquidation dated in the note", () => {
  const before = "This vault was liquidated before, on 22 Dec 2025.";
  // Closed by its owner, whatever the index calls it.
  has(
    "makerReopened",
    "This ETH-A vault was closed on 21 Jan 2026, 20 days after it was last opened. At its peak it held 5.00 ETH against 1.0K",
  );
  has("makerReopened", "held at any of its events since it was last opened.");
  has("makerReopened", "Closed 21 Jan 2026");
  has("makerReopened", "20 days");
  has("makerReopened", before);
  lacks("makerReopened", "Collateral seized");
  // Liquidated again: the later liquidation's figures, the earlier one's date.
  has("makerReopenedSeized", "was liquidated on 21 Jan 2026");
  has("makerReopenedSeized", "days since it was last opened and at its peak held 5.00 ETH against 1.0K");
  lacks("makerReopenedSeized", "Liquidations seized it");
  has("makerReopenedSeized", "took to auction since it was last opened.");
  has("makerReopenedSeized", "took off it since it was last opened.");
  lacks("makerSeizedTwice", "since it was last opened");
  has("makerReopenedSeized", before);
  has("makerReopenedOpen", before);
  has("makerSeizedTwiceOpen", "This vault was liquidated 2 times before, last on 20 Jan 2026.");
  for (const state of ["makerReturned", "makerSeizedTwice", "makerClosed"]) lacks(state, "liquidated before");
});

// T0 is 21 Jan 2026; the liquidations here are 30 days before it, 22 Dec 2025.
test("Maker: a closed vault says whether its owner closed it or it moved to another vault", () => {
  has("makerClosed", "This ETH-A vault was closed on 21 Jan 2026, after 60 days . At its peak");
  has("makerClosed", "This vault owes nothing and its collateral has been taken out.");
  has("makerMovedOut", "was closed by moving its collateral and debt to another vault on 21 Jan 2026, after 60 days .");
  has("makerMovedOut", "This vault's collateral and debt were moved to another vault.");
  lacks("makerMovedOut", "its collateral has been taken out");
});

test("Maker: a liquidated vault says what emptied it, dated by its liquidation", () => {
  has("makerLiquidated", "A liquidation emptied this vault.");
  has("makerReturnedTaken", "This ETH-A vault was liquidated on 22 Dec 2025, after its collateral ratio fell");
  has("makerReturnedTaken", "Liquidated 22 Dec 2025");
  has("makerEmptiedAfter", "under the minimum, and its owner emptied it on 21 Jan 2026.");
  has("makerEmptiedAfter", "Liquidated 22 Dec 2025");
  lacks("makerEmptiedAfter", "A liquidation emptied this vault.");
  has("makerMovedAfter", "under the minimum, and what remained was moved to another vault on 21 Jan 2026.");
  lacks("makerMovedAfter", "A liquidation emptied this vault.");
});

test("Maker: a liquidated vault whose history is not read is given no date", () => {
  has("makerLiquidatedUnread", "This ETH-A vault was liquidated. At its peak");
  lacks("makerLiquidatedUnread", "Jan 2026");
});

test("Maker: a vault left with a trace counts as emptied", () => {
  has("makerTrace", "60 days");
  has("makerTrace", "Closed 21 Jan 2026");
});

test("Maker: a card's ledger cells wait for the flows read and stop when it ends without a model", () => {
  assert.match(got.makerLedgerReading.html, /data-ledger-pending/);
  assert.doesNotMatch(got.makerLedgerFailed.html, /data-ledger-pending/);
  has("makerLedgerFailed", "10 ETH");
});

test("A side of several assets opens them from its headline; a side of one does not", () => {
  // Open: the collateral's two assets and the supply that backs no borrowing.
  assert.match(
    got.sparkSeveral.html,
    /aria-label="Collateral \$37,200\.00, 2 assets, show breakdown"[^>]*data-first-view-assets-toggle="collateral"/,
  );
  assert.doesNotMatch(got.sparkSeveral.html, /data-first-view-assets-toggle="debt"/);
  assert.doesNotMatch(got.sparkLive.html, /data-first-view-assets-toggle/);
  // Closed: the two peaks.
  assert.match(
    got.sparkClosedPeaks.html,
    /aria-label="Peak supplied, 12\.00 WETH, largest by value at the oracle price, 2 assets, show breakdown"[^>]*data-first-view-assets-toggle="peak-supplied"/,
  );
  // The other peak's icon under the leading one, as on the card.
  const peakButton = got.sparkClosedPeaks.html.match(
    /data-first-view-assets-toggle="peak-supplied"[\s\S]*?<\/button>/,
  )[0];
  assert.match(peakButton, /wsteth/i);
  // The part as the card's heads give it: the rows named for a side follow
  // its assets; a side of one asset and no rows has none.
  assert.deepEqual(got.assetsParts, [
    {
      hook: "collateral",
      label: "Collateral",
      side: "collateral",
      count: 2,
      total: 37200,
      breakdown: true,
      besides: [["not-collateral", "Supplied, not collateral", "$5,000", "It backs nothing."]],
    },
    { hook: "debt", none: true },
  ]);
});

test("The cards' own rows reach the part: Spark's and Aave V3's supplies that back no borrowing", () => {
  // Two collateral assets open their breakdown; the row follows.
  assert.equal(got.sparkParts[0].besides[0][0], "not-collateral");
  assert.equal(got.sparkParts[0].breakdown, true);
  // One collateral: the dropdown leads with it, then the row.
  for (const parts of [got.sparkOneCollParts, got.aaveOneCollParts]) {
    assert.equal(parts[0].count, 1);
    assert.equal(parts[0].lead, "1.50 1.5 WETH");
    assert.equal(parts[0].besides[0][0], "not-collateral");
    assert.match(parts[0].besides[0][1], /5,000 USDC/);
    assert.deepEqual(parts[1], { hook: "debt", none: true });
  }
});

test("Compound V3: the card's sides lead, the glance marks the Liquidation CF, a lender says what it supplies", () => {
  // WETH's recorded factors, 0.83 and 0.88: 10 WETH at 3,000 against 12,000 USDC.
  has("compoundLive", "The orange mark is WETH's Liquidation CF, 88%");
  has("compoundLive", "Its borrowing capacity used is 48.2% and its borrow APR is 5.00%");
  has("compoundLive", "price feeds and Borrow CFs. 12.9K USDC");
  // Past the liquidation point there is no drop left: the point stands in.
  has("compoundPastPoint", "Liquidation point");
  has("compoundPastPoint", "26.4K USDC of borrow balance");
  lacks("compoundPastPoint", "Liquidates on a drop of");
  has("compoundLive", "Liquidates on a drop of");
  has("compoundLive", "54%");
  // The market's rate on the account's side, with its read's receipt.
  has("compoundLive", "Borrow APR");
  has("compoundLive", "It moves with the market's use");
  has("compoundLive", "5.00%");
  lacks("compoundLive", "Supply APR");
  // The live read out: the figures wait, the glance draws no mark.
  // Every figure the overview names waits with a bar, and no dash.
  assert.equal((got.compoundReading.html.match(/data-first-view-pending=""/g) ?? []).length, 5);
  lacks("compoundReading", "—");
  assert.match(got.compoundFailed.html, /data-first-view-figure="Borrow APR"/);
  has("compoundFailed", "more supplied lowers it. not read Room to borrow");
  lacks("compoundReading", "Liquidation CF, 88%");
  // The debt's tip says which balance it is: the live read's, or the last event's.
  has("compoundLive", "including the interest accrued at its Borrow APR");
  for (const waiting of ["compoundReading", "compoundFailed"]) {
    has(waiting, "at the account's last event, with the interest accrued up to it");
    lacks(waiting, "including the interest accrued at its Borrow APR");
  }
  // A lender: one headline, no glance, no borrowing figures, a sentence of its kind.
  has("compoundLender", "This account on Compound V3 (USDC) supplies 50.0K USDC , which earns interest");
  lacks("compoundLender", "of supplied");
  lacks("compoundLender", "Borrowing capacity used");
  has("compoundLender", "Supply APR");
  has("compoundLender", "With nothing borrowed, the account cannot be liquidated.");
  has("compoundLender", "4.00%");
  lacks("compoundLender", "At a glance");
});

test("Compound V3: a closed account's lifetime figures replay its recorded history", () => {
  // usdc-repaid: borrowed, repaid, emptied 1 Oct 2026.
  has("compoundClosed", "Outcome Closed 1 Oct 2026");
  has("compoundClosed", "At its peak it held 10.00 WETH against 12.0K USDC of debt.");
  has("compoundClosed", "just before or after any event, interest included, as the chain read it");
  has("compoundClosed", "8 months");
  has("compoundClosed", "457.80 USDC");
  lacks("compoundClosed", "Interest earned");
  lacks("compoundClosed", "Collateral seized");
  // usdc-absorbed: lent, then borrowed against 27.5 WETH, absorbed.
  has("compoundLiquidated", "Outcome Liquidated 6 Apr 2025");
  has("compoundLiquidated", "was liquidated on 6 Apr 2025 and closed on 28 Sep 2026, after 20 months .");
  has("compoundAbsorbedLast", "was liquidated on 6 Apr 2025, after 64 days .");
  has("compoundAbsorbedSameBlock", "was liquidated and then closed on 6 Apr 2025, after 64 days .");
  has("compoundAbsorbedSameDay", "was liquidated and then closed on 6 Apr 2025, after 64 days .");
  has("compoundLiquidated", "386.51 USDC");
  has("compoundLiquidated", "113.42 USDC");
  has("compoundLiquidated", "Collateral seized. The collateral the account's absorptions took. 27.50 WETH");
  has("compoundLiquidated", "Debt cleared. The borrow balance the account's absorptions cleared. 40.4K USDC");
  // The history not read: "—" with why, never a guess.
  has("compoundClosedUnread", "The page has not read the account's whole history, so this figure is not shown. —");
  lacks("compoundClosedUnread", "months");
});

test("The shared overview: a read still out draws the card's bar, a failed one its words or —", () => {
  const { html } = got.waits;
  // The collateral headline and the health factor wait: a bar each, no dash.
  assert.match(html, /data-first-view-headline="collateral"[\s\S]*?data-first-view-pending=""[\s\S]*?data-skel-bar/);
  assert.match(
    html,
    /data-first-view-figure="Health factor"><div[^>]*>[\s\S]*?<\/div><div[^>]*data-first-view-pending=""/,
  );
  assert.equal((html.match(/data-first-view-pending=""/g) ?? []).length, 2);
  // Answered and failed draw as before.
  has("waits", "LTV 40.0%");
  has("waits", "Borrow rate rate unavailable");
  has("waits", "Liquidates on a drop of —");
  // The summary names what has come and leaves out what waits.
  has("waits", "This account on S owes 12,000. Its LTV is 40.0%.");
  lacks("waits", "— of collateral");
  // A row beside a headline's assets carries its wait into the dropdown.
  assert.deepEqual(got.waits.besides, [["fee", true]]);
});

test("Compound V3 and V2: a live read's wait ends on a stale answer and on a throw", () => {
  const { out, thrown, stale } = got.liveStates;
  // Out: the headline and the rows the overview names hold a bar.
  assert.deepEqual(
    [out.v3.head, ...out.v3.rows, out.v3.rate].map((c) => [c.id, c.pending]),
    [
      ["borrowing-limit-used", true],
      ["room-to-borrow", true],
      ["liquidates-on-drop", true],
      ["borrow-apr", true],
    ],
  );
  assert.deepEqual(
    [out.v2.head, ...out.v2.rows].map((c) => [c.id, c.pending]),
    [
      ["liquidation-line-used", true],
      ["room-to-borrow", true],
      ["liquidation-drop", true],
    ],
  );
  // A supply-only V2 account holds no risk rows while it waits.
  assert.equal(out.v2.noDebt, 0);
  // Thrown and stale end the same way: a dash where each bar stood, and the
  // read's other rows absent.
  for (const ended of [thrown, stale]) {
    assert.deepEqual(ended.v3.head, { id: "borrowing-limit-used", pending: false, value: null });
    assert.deepEqual(ended.v3.rows, [
      { id: "room-to-borrow", pending: false, value: "—" },
      { id: "liquidates-on-drop", pending: false, value: "—" },
    ]);
    assert.deepEqual(ended.v3.rate, { id: "borrow-apr", pending: false, value: "—" });
    assert.deepEqual(ended.v2.head, { id: "liquidation-line-used", pending: false, value: null });
    assert.deepEqual(ended.v2.rows, [
      { id: "room-to-borrow", pending: false, value: "—" },
      { id: "liquidation-drop", pending: false, value: "—" },
    ]);
    assert.equal(ended.v2.noDebt, 0);
  }
  // The overview after a throw: each figure says it was not read.
  assert.doesNotMatch(got.compoundThrown.html, /data-first-view-pending/);
  has("compoundThrown", "Borrow CFs. not read Liquidates on a drop of");
  has("compoundThrown", "as supplied base. not read");
});

test("Compound V2: the supplies and the debt lead, the glance marks the collateral factors, the risk figures follow", () => {
  assert.match(got.v2Live.html, /data-compound-v2-first-view=""/);
  assert.match(got.v2Live.html, /data-first-view-headline="collateral"[\s\S]*data-first-view-headline="debt"/);
  // 10 ETH at $3,000 entered at 82.5% against 12,000 DAI.
  has("v2Live", "The orange mark is the collateral factors weighted by value, 82.5%");
  assert.match(got.v2Live.html, /data-first-view-eyeball-max=""/);
  has("v2Live", "This position on Compound V2 holds $35.0K of supplied assets and 12.0K DAI of debt.");
  has("v2Live", "Its liquidation line used is 48.5% and its borrow APY is 4.10%");
  has("v2Live", "Account liquidity");
  has("v2Live", "$12.8K");
  has("v2Live", "51%");
  // The read out: the glance and the risk figures wait with a bar; failed, each says so.
  assert.equal((got.v2Reading.html.match(/data-first-view-pending=""/g) ?? []).length, 4);
  lacks("v2Reading", "The orange mark");
  assert.doesNotMatch(got.v2Failed.html, /data-first-view-pending/);
  has(
    "v2Failed",
    "Rails's name for the ratio; Compound's docs state the account liquidity and its shortfall in dollars. not read",
  );
  has("v2Failed", "(a replica of its walk). not read");
  // A lender: one headline, no glance, no risk figures.
  has("v2Lender", "This position on Compound V2 holds $35.0K of supplied assets and owes nothing.");
  assert.doesNotMatch(got.v2Lender.html, /data-first-view-eyeball=/);
  assert.doesNotMatch(got.v2Lender.html, /data-first-view-figure=/);
});

test("Compound V2: a closed account states its last life; one that reopened says its peaks are the whole history's", () => {
  // closed-repaid-transfers: 10 days in June 2021, then 17 Sep 2021 to 20 Mar
  // 2022; the figures are the last life's (the whole history's interest is
  // $4.9K paid and $866.40 earned).
  // Two lives: the index's peaks are the whole history's, and their labels
  // say so; the summary names none.
  has("v2Closed", "This account on Compound V2 was closed on 20 Mar 2022, 6 months after it was last opened.");
  lacks("v2Closed", "At its peak");
  has("v2Closed", "Peak supplied, all time");
  has("v2Closed", "opened again, so this is the highest over its whole history. 714.07");
  has("v2Closed", "714.07 ETH");
  has("v2Closed", "Peak debt, all time");
  has("v2Closed", "100,000 DAI");
  // The api withholds a pass-through account's peaks: the place says why.
  // With the last life's peaks, neither label nor receipt speaks of the history.
  has("v2ClosedLast", "Peak supplied");
  lacks("v2ClosedLast", "all time");
  has("v2ClosedLast", "so this is the highest since the position was last opened. 714.07");
  lacks("v2ClosedLast", "whole history");
  has(
    "v2ClosedLast",
    "This account on Compound V2 was closed on 20 Mar 2022, 6 months after it was last opened. In that time it supplied at most",
  );
  has("v2ClosedLast", "it supplied at most 714.07 ETH and owed at most 100.0K DAI");
  has("v2Withheld", "Peak supplied. Not shown: this account mostly supplies and withdraws within one transaction");
  has("v2Withheld", "This account on Compound V2 was closed on 21 Jan 2026 (opening not read).");
  lacks("v2Withheld", "At its peak");
  has("v2Closed", "$4.8K");
  has("v2Closed", "$714.51");
  lacks("v2Closed", "$866.40");
  lacks("v2Closed", "Collateral seized");
  // liquidated-protocol-share: the liquidation left dust debt and 29.77 DAI,
  // so it reads open with no debt, and the note says how the borrowing ended.
  assert.doesNotMatch(got.v2Survivor.html, /data-first-view-outcome/);
  has("v2Survivor", "of supplied assets and owes nothing.");
  lacks("v2Survivor", "of debt");
  assert.match(
    got.v2Survivor.html,
    /data-first-view-note=""[^>]*><p[^>]*>Its borrowing ended in a liquidation on 19 Mar 2026\.<\/p>/,
  );
  // The history still being read: the peak, the summary and the figures wait,
  // since a second life would take the peak away.
  // Two peak headlines, the summary and Interest earned.
  assert.equal((got.v2ClosedReading.html.match(/data-first-view-pending="[a-z]*"/g) ?? []).length, 4);
  assert.match(
    got.v2ClosedReading.html,
    /data-first-view-summary=""><span class="block" data-first-view-pending="life">/,
  );
  lacks("v2ClosedReading", "At its peak");
  // The history not read: "—" with why; a never-borrowed account names no debt.
  // The read ended without the history: the peaks are "—" (it may have
  // reopened), the summary names none, and a never-borrowed account names no debt.
  has("v2ClosedUnread", "This account on Compound V2 was closed on 21 Jan 2026 (opening not read).");
  lacks("v2ClosedUnread", "At its peak");
  lacks("v2ClosedUnread", "Interest paid");
  // The failed read can be asked for again; one under way cannot.
  has("v2ClosedUnread", "The position’s summary did not load.");
  has("v2ClosedUnread", "Try again");
  lacks("v2ClosedReading", "Try again");
  // Two peaks and Interest earned each say why in their tips; the
  // reason stands once on the page, under the first dash (ui-jobs 1193).
  assert.equal((got.v2ClosedUnread.text.match(/whole history, so this figure is not shown\./g) ?? []).length, 3);
  assert.match(got.v2ClosedUnread.text, /Peak supplied — The page has not read/);
});

test("Compound V3: an account an absorb left lending reads open, its note says how the borrowing ended", () => {
  assert.doesNotMatch(got.compoundSurvivor.html, /data-first-view-outcome/);
  has("compoundSurvivor", "supplies 50.0K USDC , which earns interest");
  assert.match(
    got.compoundSurvivor.html,
    /data-first-view-note=""[^>]*><p[^>]*>Its borrowing ended in a liquidation on 22 Dec 2025\.<\/p>/,
  );
  assert.doesNotMatch(got.compoundLender.html, /data-first-view-note/);
  for (const k of ["compoundSurvivorRepaid", "compoundSurvivorUnread"]) {
    has(k, "It has been liquidated once, on 22 Dec 2025.");
    lacks(k, "Its borrowing ended");
  }
});

test("a borrowing ended in a liquidation only where the last row that moved the debt was one", () => {
  assert.deepEqual(JSON.parse(got.endedBorrowing.text), {
    v2: true,
    moonwell: true,
    moonwellThenRepaid: false,
    partThenRepaid: false,
    reading: false,
  });
});

test("Moonwell: the credit figures follow the sides; a liquidated account states its last life", () => {
  assert.match(got.mwLive.html, /data-moonwell-first-view=""/);
  // $5,804.39 entered at 80% against $4,194.48: 9.7% of the credit limit left.
  has("mwLive", "The orange mark is the credit limit, the collateral factors weighted by value, 80%");
  has("mwLive", "This position on Moonwell holds $5.8K of supplied assets and $4.2K of debt.");
  has("mwLive", "Its credit remaining is 9.7% and its average borrow APY is 6.20%");
  has("mwLive", "$4.6K");
  // The read out: the headline and the credit limit wait; failed, each says so.
  assert.equal((got.mwReading.html.match(/data-first-view-pending=""/g) ?? []).length, 3);
  assert.doesNotMatch(got.mwFailed.html, /data-first-view-pending/);
  has("mwFailed", "added up. not read");
  // eth-liquidated-closed: liquidated 24 Jul 2026; the cbBTC left is under a cent.
  // Sixteen lives, each ended when the account emptied, the last from 3 Jul
  // 2026: the index's peaks are the whole history's, and their labels say so.
  has("mwLiquidated", "This account on Moonwell was liquidated on 24 Jul 2026, 21 days after it was last opened.");
  has("mwLiquidated", "Peak supplied, all time");
  // A line for each market of its last life: the peaks are that life's.
  has("mwLast", "In that time it supplied at most 64.7K USDT and owed at most 29.7K USDT");
  lacks("mwLast", "all time");
  // Its liquidation's debt leg and seized supply are two rows of one transaction.
  assert.equal(got.mwCount.text, "1");
  has("mwLiquidated", "Collateral seized");
  has("mwLiquidated", "$8.0K");
  assert.doesNotMatch(got.mwLiquidated.html, /data-first-view-note/);
});

test("Moonwell and Compound V2: a closed account whose peaks have no price names no peak", () => {
  for (const [k, name] of [
    ["mwPeaksUnpriced", "Moonwell"],
    ["mwDebtUnpriced", "Moonwell"],
    ["v2Unpriced", "Compound V2"],
  ]) {
    has(k, `This account on ${name} was closed on 21 Jan 2026 (opening not read).`);
    lacks(k, "At its peak");
  }
  assert.match(got.mwPriced.text, /At its peak it supplied 1\.20 WETH and owed 3\.1K USDT/);
});

test("Compound V2: the page is held for the life only where it waits for that read", () => {
  const marks = (k) => [...got[k].html.matchAll(/data-first-view-pending="([a-z]*)"/g)].map((m) => m[1]);
  assert.ok(marks("v2ClosedWaited").includes("life"));
  assert.deepEqual(marks("v2OpenWaited"), ["life"], "the liquidation note");
  // A history read in the sum's place holds no page past its live reads.
  assert.ok(marks("v2ClosedInstead").length > 0);
  assert.ok(!marks("v2ClosedInstead").includes("life"));
  assert.deepEqual(marks("v2OpenInstead"), []);
  // Nothing asked for it: no wait, and the figures say it is not read.
  assert.deepEqual(marks("v2ClosedUnasked"), []);
  assert.deepEqual(marks("v2OpenUnasked"), []);
  has("v2ClosedUnasked", "has not read the account's whole history");
  has("v2ClosedUnasked", "Try again");
  lacks("v2OpenUnasked", "Try again");
});

test("Compound V3: the history read tells whether a closed account reopened", () => {
  // Still being read: the peaks, the summary and the figures wait.
  assert.equal((got.compoundClosedReading.html.match(/data-first-view-pending="[a-z]*"/g) ?? []).length, 4);
  lacks("compoundClosedReading", "At its peak");
  // weth-repaid emptied and started again: its peaks are the whole history's.
  has("compoundReopened", "was closed on 1 Oct 2026, less than a day after it was last opened.");
  has("compoundReopened", "Peak collateral, all time");
  has("compoundReopened", "Peak debt, all time");
  lacks("compoundReopened", "At its peak");
  // Its lines cover what it last held: the peaks are the rows' since then.
  has("compoundLast", "In that time it held at most 914.67 wstETH and owed at most 1.0K WETH");
  has("compoundLast", "1,000.09886158222");
  lacks("compoundLast", "all time");
  // usdt-unlogged keeps a balance after its absorb: the index's word stands,
  // with no note leaning on a life that never ended.
  has("compoundUnended", "Liquidated 22 Dec 2025");
  assert.doesNotMatch(got.compoundUnended.text, /, after \d|opening not read/);
  assert.doesNotMatch(got.compoundUnended.html, /data-first-view-note/);
});

test("cToken lives: a liquidation before the last life is the note's; liquidations count by transaction", () => {
  has("v2ClosedLiqBefore", "Outcome Closed 20 Mar 2022");
  assert.match(
    got.v2ClosedLiqBefore.html,
    /data-first-view-note=""[^>]*><p[^>]*>It was liquidated on 18 Jun 2021, before it last started from nothing\.<\/p>/,
  );
  assert.equal(got.ctokenCount.text, "2");
});

const UNREAD_SUPPLY = "so a supply this account may hold is not shown";

test("Morpho: a supply left after the borrowing ended is an open position, and its note says how it ended", () => {
  for (const state of ["morphoSupplyRepaid", "morphoSupplyLiquidated", "morphoSupplyUnlisted"]) {
    has(state, "This position supplies");
    assert.doesNotMatch(got[state].html, /data-first-view-outcome/, state);
    lacks(state, "was closed on");
    has(state, "Supply and withdraw events are not listed on Ethereum yet.");
  }
  has("morphoSupplyRepaid", "ended on 21 Jan 2026, the debt repaid and the collateral withdrawn.");
  has("morphoSupplyRepaid", "The most it held was 25 wstETH and the most it owed was 21.4 WETH");
  has("morphoSupplyLiquidated", "was liquidated on 21 Jan 2026.");
  has("morphoSupplyLiquidated", "Liquidators seized collateral once; the last seizure took all that was left.");
  has("morphoSupplyLiquidated", "had no collateral left");
  has("morphoSupplyUnlisted", "the events that ended it are not listed yet");
  assert.doesNotMatch(got.morphoSupplyOnly.html, /data-morpho-overview-note/);
});

test("Morpho: a closed overview says a supply may be missing only where the live read failed", () => {
  has("morphoClosedUnread", "was closed on 21 Jan 2026");
  has("morphoClosedUnread", UNREAD_SUPPLY);
  // `morphoClosed` is drawn while the read is out.
  for (const state of ["morphoClosed", "morphoClosedRead", "morphoUnread"]) lacks(state, UNREAD_SUPPLY);
});

test("Morpho: a position opened again speaks of its last life, with the earlier liquidation in one dated line", () => {
  has("morphoReopened", "Outcome Closed 21 Jan 2026");
  has(
    "morphoReopened",
    "after it was last opened, its debt repaid and its collateral withdrawn. In that time the most it held was",
  );
  has("morphoReopened", "the most it held was 25.00 wstETH and the most it owed was 21.40 WETH");
  has("morphoReopened", "45 days");
  has("morphoReopened", "Liquidators seized its collateral 2 times, last on 5 Jul 2025, before it was emptied");
  lacks("morphoReopened", "Outcome Liquidated");
  has("morphoReopenedOpen", "Liquidators seized its collateral on 5 Jul 2025, before it was emptied and opened again.");
  lacks("morphoReopenedOpen", "Liquidators seized collateral");
  lacks("morphoClosedRead", "last opened");
});

test("Morpho: a card's ledger cells wait for the flows read and stop when it ends without a model", () => {
  assert.match(got.morphoLedgerReading.html, /data-ledger-pending/);
  assert.doesNotMatch(got.morphoLedgerFailed.html, /data-ledger-pending/);
  has("morphoLedgerFailed", "10 ETH");
});

test("cToken lives end when the account empties, however soon it starts again", () => {
  assert.deepEqual(JSON.parse(got.ctokenRestart.text), {
    hour: 2,
    block: { from: 600, liquidations: 0, reopened: true },
  });
});

test("Compound V3: a closed account whose history read failed names no peak; the rate row is Ethereum's", () => {
  has("compoundClosedFailed", "This USDC account on Compound V3 was closed on 21 Jan 2026.");
  lacks("compoundClosedFailed", "At its peak");
  const lanes = JSON.parse(got.cv3Lanes.text);
  assert.deepEqual(lanes.compound.out, ["room-to-borrow", "liquidates-on-drop", "borrow-apr", "read-at-block"]);
  for (const lane of ["compound-base", "compound-v3-arbitrum"]) {
    assert.deepEqual(lanes[lane].out, ["read-at-block"], lane);
    assert.ok(!lanes[lane].answered.includes("borrow-apr"), lane);
  }
});

test("Moonwell: a closed account whose history read failed names no peak", () => {
  has("mwClosedUnread", "This account on Moonwell was closed on 21 Jan 2026 (opening not read).");
  lacks("mwClosedUnread", "At its peak");
});

test("the glance draws no filled bar while an asset it needs has no price", () => {
  const glance = (name) => {
    const { html } = got[name];
    return {
      held: /bg-blue-500" data-glance-track/.test(html),
      owed: /bg-green-500[^"]*" style="width/.test(html),
      waits: /<div class="mt-3[^>]*data-first-view-pending=""/.test(html),
      says: html.match(/data-first-view-eyeball-unavailable="">([^<]*)</)?.[1] ?? null,
    };
  };
  const drawn = { held: true, owed: true, waits: false, says: null };
  for (const name of [
    "sparkLive",
    "aavePriced",
    "v2Live",
    "v2UnpricedApart",
    "mwLive",
    "compoundLive",
    "makerUnder",
    "morphoLive",
    "aavePricesFailed",
  ])
    assert.deepEqual(glance(name), drawn, name);
  // The card states no debt: no glance, priced or not.
  for (const name of [
    "aaveUnpricedNoDebt",
    "sparkUnpricedNoDebt",
    "v2Lender",
    "v2UnpricedNoDebt",
    "mwUnpricedNoDebt",
    "compoundUnpricedNoDebt",
    "makerUnpricedNoDebt",
    "morphoNoDebt",
  ]) {
    assert.doesNotMatch(got[name].html, /data-first-view-eyeball/, name);
  }
  // The card still states a debt the live read no longer finds: bars would
  // weigh balances the read does not hold.
  for (const name of ["aaveRepaid", "aaveEmptied", "v2Repaid", "mwRepaid", "compoundRepaid", "morphoRepaid"])
    assert.doesNotMatch(got[name].html, /data-first-view-eyeball/, name);
  // The live read failed.
  for (const name of ["aaveUnread", "v2Failed", "mwFailed", "compoundThrown", "morphoFailed"])
    assert.deepEqual(glance(name), { held: false, owed: false, waits: false, says: "not read" }, name);
  // Aave V4 and Dolomite.
  for (const name of ["v4Live", "dlLive"]) assert.deepEqual(glance(name), drawn, name);
  for (const name of ["v4Failed", "v4AllFailed", "v4PricesFailed", "dlFailed"])
    assert.deepEqual(glance(name), { held: false, owed: false, waits: false, says: "not read" }, name);
  for (const name of ["v4Reading", "v4PricesOut", "v4AllOut", "dlReading"])
    assert.deepEqual(glance(name), { held: false, owed: false, waits: true, says: null }, name);
  const unpriced = { held: false, owed: false, waits: false, says: "price unavailable" };
  for (const name of ["v4DebtUnpriced", "dlDebtUnpriced", "dlSupplyUnpriced"])
    assert.deepEqual(glance(name), unpriced, name);
  for (const name of [
    "sparkUnpriced",
    "aaveUnpriced",
    "v2UnpricedSupply",
    "v2UnpricedDebt",
    "aaveUnpricedDebt",
    "mwUnpriced",
    "compoundUnpriced",
    "compoundBaseUnpriced",
    "makerUnpriced",
    "morphoUnpriced",
  ])
    assert.deepEqual(glance(name), unpriced, name);
  for (const name of ["v2Reading", "compoundReading"])
    assert.deepEqual(glance(name), { held: false, owed: false, waits: true, says: null }, name);
});

test("Aave V4: with nothing to say whether it is open, the overview says neither", () => {
  has("v4Unknown", "The page has not read whether this position on Aave V4 (Main spoke) still holds anything.");
  for (const k of ["v4Unknown", "v4UnknownReading"]) {
    assert.doesNotMatch(got[k].html, /data-first-view-outcome/);
    lacks(k, "was closed");
    lacks(k, "Health factor");
  }
  lacks("v4UnknownReading", "has not read whether");
  assert.match(got.v4UnknownReading.html, /data-first-view-summary=""><span class="block" data-first-view-pending="">/);
});

test("Dolomite: a debt only the live read finds is counted in the debt and named", () => {
  // 2,046.887458 USDT at $1 and 500 GHO at $1.
  has("dlHidden", "$2.5K of debt");
  has(
    "dlHidden",
    "The Dolomite core reads a debt of 500.00 GHO 500 GHO at block 26,100,245 that the events we hold do not show.",
  );
  lacks("dlLive", "do not show");
});

test("Dolomite: such a debt with no price leaves the debt with no dollar total", () => {
  has("dlHiddenUnpriced", "Debt 2.0K 2,046.887458 USDT 500.00 500 GHO");
  has("dlHiddenUnpriced", "2.0K USDT and 500.00 GHO of debt");
  has("dlHiddenUnpriced", "price unavailable");
  // Neither the listed debt's dollars alone nor a sum.
  lacks("dlHiddenUnpriced", "$2,046");
  lacks("dlHiddenUnpriced", "$2.0K");
  lacks("dlHiddenUnpriced", "$2.5K");
});

test("Dolomite: the open overview draws the core's adjusted values against the account's own line", () => {
  assert.match(got.dlLive.html, /data-dolomite-first-view=""/);
  // Required 111.11%: a debt of 1 ÷ 1.1111 = 90% of the supplies is the line.
  has("dlLive", "a debt worth 90% of the supplies");
  has("dlLive", "Its margin ratio is 211.63% and its borrow rate is 5.40%");
  has("dlLive", "111.11% (account override)");
  // The read out: the ratio, the line, the drop, the glance and the info bar's prices wait; failed, each figure says so.
  assert.equal((got.dlReading.html.match(/data-first-view-pending=""/g) ?? []).length, 5);
  assert.doesNotMatch(got.dlFailed.html, /data-first-view-pending/);
  assert.doesNotMatch(got.dlFailed.text, / —/);
  assert.equal((got.dlFailed.html.match(/data-first-view-figure=[\s\S]*/)[0].match(/not read/g) ?? []).length, 3);
  // No debt: no ratio and no glance.
  lacks("dlSupplier", "Margin ratio");
  lacks("dlSupplier", "At a glance");
  has("dlSurvivor", "It has been liquidated 3 times, last on 8 Apr 2026.");
});

test("Dolomite: a side with no dollar total is said in one run, whatever its headline stacks", () => {
  // A block element in the sentence would break it across lines.
  const summary = (k) => got[k].html.match(/This account on Dolomite[\s\S]*? of debt\./)?.[0] ?? "";
  for (const k of ["dlTwoUnread", "dlTwoUnpriced"]) {
    assert.notEqual(summary(k), "", k);
    assert.doesNotMatch(summary(k), /flex-col/, k);
  }
  has("dlTwoUnread", "holds — WETH and — USDC of supplied assets and — USDT and — USD1 of debt.");
  // A dash stays on the line of its token, in the headline too.
  for (const s of ["WETH", "USDC", "USDT", "USD1"]) {
    assert.match(got.dlTwoUnread.html, new RegExp(`data-index-unread="">—\\u00a0${s}<`));
  }
  assert.match(got.dlTwoUnpriced.text, /holds 2(\.0+)? WETH and 40(\.0+)? USDC of supplied assets/);
  assert.match(got.dlTwoPriced.text, /holds \$3\.0K of supplied assets and \$30\.00 of debt\./);
});

test("Dolomite: an account the index calls closed is open while the core holds its balances", () => {
  assert.deepEqual(JSON.parse(got.dlIndexBehindSays.text), {
    holds: "open",
    olderRead: "closed",
    empty: "closed",
    noPar: "closed",
    failed: "closed",
  });
  assert.doesNotMatch(got.dlIndexBehind.html, /data-first-view-outcome/);
  has("dlIndexBehind", "a debt worth 90% of the supplies");
  lacks("dlIndexBehind", "was closed");
  // Listed events that end in an emptying are the time before.
  assert.doesNotMatch(got.dlRefilled.html, /data-first-view-outcome/);
  has("dlRefilled", "a debt worth 90% of the supplies");
  for (const w of ["was liquidated on", "At its peak", "Open for", "Collateral seized"]) lacks("dlRefilled", w);
});

test("Dolomite: a closed account states its last life", () => {
  has("dlRepaid", "This account on Dolomite was closed on 11 Apr 2026, after 30 days . At its peak it supplied ");
  has("dlRepaid", "Interest paid");
  lacks("dlRepaid", "Collateral seized");
  // Liquidated on 10 Oct and emptied on 5 Nov 2025: one life.
  has(
    "dlLiquidated",
    "This account on Dolomite was liquidated on 10 Oct 2025, after 26 days . At its peak it supplied ",
  );
  has("dlLiquidated", "Collateral seized");
  // Reopened with a tenth of the first life's balances.
  has("dlLast", "it supplied at most 6.6K WLFI and owed at most 8.0K USD1");
  lacks("dlLast", "all time");
  // Before the index's word follows the latest life, and after. A market its
  // last life held has no line, so the peaks are the whole history's.
  for (const k of ["dlReopened_liquidated", "dlReopened_closed"]) {
    assert.match(got[k].text, /, \d+ days after it was last opened\./);
    has(k, "It was liquidated on 10 Oct 2025, before it last started from nothing.");
    for (const w of ["Outcome Liquidated", "Collateral seized", "At its peak"]) lacks(k, w);
    has(k, "Peak collateral, all time");
  }
  // A last life no event ended: the index's word, and no note.
  has("dlUnended", "Outcome Liquidated 10 Oct 2025");
  assert.doesNotMatch(got.dlUnended.text, /, after \d|opening not read/);
  assert.doesNotMatch(got.dlUnended.html, /data-first-view-note/);
});

test("Dolomite: a closed account waits for its history, and names no peak it cannot state", () => {
  lacks("dlRepaidReading", "At its peak");
  assert.ok((got.dlRepaidReading.html.match(/data-first-view-pending=""/g) ?? []).length >= 4);
  for (const k of ["dlRepaidUnread", "dlRepaidNoPrices"]) {
    has(k, "This account on Dolomite was closed on 11 Apr 2026");
    lacks(k, "At its peak");
  }
  has("dlUnpriced", "has no oracle price, so it is not shown. —");
});

test("a Dolomite life ends when every market is at zero, a log's legs counted together", () => {
  const said = JSON.parse(got.dlLives.text);
  // The swap's sale empties nothing, and a balance of one unit holds the life open.
  assert.deepEqual(said.swap, [{ from: 10, to: 40, first: 0, last: 4 }]);
  assert.equal(said.trade, 1);
  assert.equal(said.liquidator, 3);
  assert.equal(said.counted, 1);
  assert.equal(said.liquidated, 3);
});

test("Aave V4: the open overview draws the spoke's read, a bar while a read is out and why where it failed", () => {
  const bars = (k) => (got[k].html.match(/data-first-view-pending=""/g) ?? []).length;
  assert.match(got.v4Live.html, /data-aave-v4-first-view=""/);
  has("v4Live", "a debt worth 80% of the collateral: a health factor of 1.");
  has("v4Live", "This position on Aave V4 (Main spoke) holds 1.00 WETH of collateral");
  has("v4Live", "Its health factor is 1.60 and its borrow APY is 5.13%");
  has("v4Live", "$1.25K");
  // The health factor and the liquidation price say in their tips how each is
  // worked out, and the fall from today's price.
  has("v4Live", "each asset counted at its collateral factor, divided by the debt");
  has("v4Live", "From today's price that is a fall of 37%.");
  // The spoke's read out: both balances, the health factor, the factor, the liquidation and the glance wait.
  assert.equal(bars("v4Reading"), 6);
  // Where it failed, the last event's balances at their date.
  assert.equal(got.v4Failed.html.match(/data-as-of="/g).length, 2);
  has("v4Failed", "interest since then.");
  for (const k of ["v4Live", "v4Reading", "v4PricesFailed"]) assert.doesNotMatch(got[k].html, /data-as-of/, k);
  assert.doesNotMatch(got.v4Failed.text, / —/);
  has("v4Failed", "Collateral factor not read Liquidates at not read");
  for (const k of ["v4Failed", "v4PricesFailed", "v4DebtUnpriced", "v4AllFailed"]) assert.equal(bars(k), 0, k);
  // The prices out: the health factor is the spoke's, the weighed two, the glance and the info bar's prices wait.
  assert.equal(bars("v4PricesOut"), 4);
  has("v4PricesOut", "1.60");
  has("v4PricesOut", "Liquidates at");
  assert.equal(bars("v4AllOut"), 7);
});

test("Aave V4: a price never decides whether the position is open or owes", () => {
  for (const k of ["v4AllFailed", "v4AllOut", "v4PricesFailed", "v4DebtUnpriced"]) {
    lacks(k, "Outcome");
    lacks(k, "Supplied");
    assert.match(got[k].html, /data-first-view-headline="debt"/, k);
  }
  has("v4AllFailed", "holds an unpriced amount of collateral and an unpriced amount of debt.");
  has("v4DebtUnpriced", "1.0K USDC of debt.");
  has("v4RepaidFailed", "Outcome Closed 11 Jan 2026");
  has("v4Supplier", "This position on Aave V4 (Main spoke) supplies 1.00 WETH and owes nothing.");
  lacks("v4Supplier", "At a glance");
  has("v4Survivor", "Its borrowing ended in a liquidation on 6 Jan 2026.");
  has("v4SurvivorRepaid", "It has been liquidated once, on 6 Jan 2026.");
  // The page holds the newest events alone, so how many times is not known.
  has("v4SurvivorWindow", "It was last liquidated on 6 Jan 2026.");
  lacks("v4SurvivorWindow", "It has been liquidated");
});

test("Aave V4: a peak the events do not settle stands as a dash with its reason", () => {
  has("v4Unsettled", "Peak collateral $2.0K");
  has("v4Unsettled", "The index has not read the hub, or not named it, at one of the USDC events");
  has("v4Unsettled", "so this figure is not shown. — Outcome Closed 11 Jan 2026");
  lacks("v4Unsettled", "At its peak");
});

test("Aave V4: with a token on as collateral on one hub alone, the live read says what is collateral", () => {
  has("v4SplitFailed", "Collateral not read");
  has("v4SplitFailed", "Its collateral was not read.");
  for (const k of ["v4SplitOut", "v4SplitFailed"]) for (const w of ["not collateral", "WETH"]) lacks(k, w);
  has("v4BothOn", "2 WETH");
});

test("Aave V4: a closed position states its last life", () => {
  has("v4Repaid", "was closed on 11 Jan 2026, after 10 days . At its peak it supplied $2.0K and owed $1.0K");
  has("v4Repaid", "added up over every asset. $7.00");
  has("v4Repaid", "added up over every asset. $20.00");
  lacks("v4Repaid", "Collateral seized");
  lacks("v4Lent", "Interest paid");
  lacks("v4Lent", "owed");
  // Liquidated on 6 Jan and emptied on 21 Jan: one life.
  has("v4Taken", "Outcome Liquidated 6 Jan 2026");
  has("v4Taken", ", after 20 days .");
  has("v4Taken", "$950.00");
  has("v4Reopened", "Outcome Closed 21 Apr 2026");
  has("v4Reopened", "It was liquidated on 6 Jan 2026, before it last started from nothing.");
  for (const w of ["At its peak", "Collateral seized"]) lacks("v4Reopened", w);
  has("v4Reopened", "In that time it supplied at most $2.0K and owed at most $1.0K");
  // The first life owed $1.0K at its peak and the last $897.
  has("v4Last", "In that time it supplied at most $2.0K and owed at most $897.00");
  has("v4Last", "the highest since the position was last opened");
  lacks("v4Last", "all time");
  // No price in the last life: the whole history's peaks, and said to be.
  has("v4LastUnpriced", "Peak debt, all time");
  has("v4LastUnpriced", "$1.0K");
  assert.doesNotMatch(got.v4Unended.text, /, after \d|opening not read/);
});

test("Aave V4: a closed position whose life or prices are not known says why and names no peak", () => {
  has("v4Window", "has not read the position's whole history");
  has("v4WindowClosed", "Outcome Closed 21 Jan 2026");
  has("v4WindowClosed", "It was last liquidated on 6 Jan 2026.");
  has("v4WindowTaken", "Outcome Liquidated 6 Jan 2026");
  lacks("v4WindowTaken", "It has been liquidated");
  has("v4Unstated", "The index has not read the hub at one of the position's events");
  has("v4Unpriced", "has no on-chain price, so it is not shown. —");
  for (const k of ["v4Window", "v4Unstated", "v4Unpriced"]) lacks(k, "At its peak");
});

test("Aave V4: a position closed with a trace of shares left ended at its last event", () => {
  const { text } = got.v4Trace;
  assert.ok(text.includes("Closed 11 Jan 2026"), text);
  assert.ok(text.includes("10 days"), text);
  assert.ok(!text.includes("not shown"), text);
});

test("Aave V4: a debt with no supply in the events states no collateral until the spoke is read", () => {
  const failed = got.v4UnsuppliedFailed.text;
  assert.ok(failed.includes("This position on Aave V4 (Main spoke) owes 1.0K"), failed);
  // The debt is the read's to say too, while it is out.
  assert.ok(!got.v4Unsupplied.text.includes("owes"), got.v4Unsupplied.text);
  for (const { text } of [got.v4Unsupplied, got.v4UnsuppliedFailed]) assert.ok(!text.includes("of collateral"), text);
  assert.equal(got.v4Unsupplied.html.split('data-first-view-pending=""').length - 1, 7);
  assert.ok(got.v4UnsuppliedFailed.text.startsWith("Collateral not read Debt"), got.v4UnsuppliedFailed.text);
});

test("The glance's tip lists the figure it names on Morpho, Compound V3, Compound V2 and Moonwell", () => {
  has("morphoLive", "the position can be liquidated. LLTV 94.5%.");
  has("compoundLive", "the account can be absorbed. Liquidation CF 88%.");
  has("v2Live", "where the account can be liquidated. Collateral factor 82.5%.");
  has("mwOneMarket", "at it the account can be liquidated. Collateral factor 80%.");
  // With no single entered market the factor is a weighting, with no figure.
  lacks("mwLive", "Collateral factor 80%.");
});

test("a live read that no longer finds a balance is said under the balances, by the side it is", () => {
  const line = (name) => got[name].html.match(/data-first-view-notice=""[^>]*>([^<]*)</)?.[1] ?? null;
  const at = (name) => got[name].html.indexOf("data-first-view-notice");
  const tail = "at block 24,400,000; the balances shown are from the last event we hold.";
  assert.equal(line("aaveEmptied"), `The Pool reads no collateral and no debt ${tail}`);
  assert.equal(line("aaveRepaid"), `The Pool reads no debt ${tail}`);
  assert.equal(line("compoundRepaid"), `The Comet reads no debt ${tail}`);
  assert.equal(line("morphoRepaid"), `Morpho reads no debt ${tail}`);
  assert.equal(line("v2Repaid"), `Compound V2 reads no debt ${tail}`);
  assert.equal(line("sparkEmptied"), `The Pool reads no collateral and no debt ${tail}`);
  assert.equal(line("morphoSeized"), `Morpho reads no collateral ${tail}`);
  assert.match(line("mwRepaid"), /^Moonwell reads no debt at block/);
  for (const name of ["aaveEmptied", "aaveRepaid", "compoundRepaid", "morphoRepaid", "v2Repaid", "mwRepaid"]) {
    const { html, text } = got[name];
    // Directly under the two balances, before anything else.
    assert.ok(html.indexOf('data-first-view-headline="debt"') < at(name), name);
    assert.ok(at(name) < html.indexOf("data-first-view-figure"), name);
    // The balances stand, and the summary says them as the last event's.
    assert.match(text, /At the last event we hold, this (position|account) on .* held /, name);
  }
  // Collateral the events do not show.
  assert.equal(
    line("aaveAheadSafe"),
    "The Pool reads collateral at block 24,400,000 that the events we hold do not show.",
  );
  // The two agree, the read is out, or it failed: no line.
  for (const name of ["sparkLive", "aavePriced", "aaveUnread", "sparkReading", "compoundLive", "morphoLive", "v2Live"])
    assert.equal(line(name), null, name);
});

test("Aave V3 and SparkLend: an event after the balances is said under them, open and closed (ui-jobs 1286)", () => {
  for (const name of ["aaveLaterEvent", "aaveLaterEventClosed", "sparkLaterEvent", "sparkLaterEventClosed"])
    assert.equal(
      noticeOf(name).replaceAll("&#x27;", "'"),
      "The balances here count the account's events up to block 25,000,000. It has a later one, at block 25,000,100, and the Pool was not read, so what it holds and owes may differ. Reload to try again.",
      name,
    );
});

test("a balance the live read did not answer for says when it is from (ui-jobs 1270)", () => {
  const dates = (name) => got[name].html.match(/data-as-of="\d*"/g)?.length ?? 0;
  for (const name of ["aaveDated", "sparkDated"]) {
    assert.equal(dates(name), 2, name);
    has(name, "as of block 25,000,000");
  }
  // Morpho's collateral earns nothing: its amount needs no date.
  assert.equal(dates("morphoNoIndex"), 1);
  has("morphoNoIndex", "as of 6 Dec 2026, interest left out");
  assert.equal(dates("morphoStoredIndex"), 1);
  has("morphoStoredIndex", "as of 7 Dec 2026, block 25,000,000");
  for (const name of ["aaveLive", "sparkLive", "morphoLive"]) assert.equal(dates(name), 0, name);
});

test("no live figure stands as a dash alone", () => {
  const told = /data-first-view-notice/;
  for (const [name, state] of Object.entries(got)) {
    // `waits` draws the shared shell from slots of its own.
    if (name === "waits" || !state?.html || told.test(state.html) || /data-first-view-outcome/.test(state.html))
      continue;
    for (const part of state.html.split(/data-first-view-(?:figure|headline)=/).slice(1)) {
      const cell = part.split(/data-first-view-(?:summary|foot|eyeball|notice)/)[0];
      if (/>—</.test(cell)) assert.match(cell, /not shown|Not shown/, `${name}: ${part.slice(0, 40)}`);
    }
  }
});

test("Aave V3: a debt the Pool counts nothing behind says so, under the balances or in the figure", () => {
  assert.match(got.aaveSeized.html, /data-first-view-notice=""[^>]*>The Pool reads no collateral at block/);
  // A supply that backs nothing is no collateral to disagree over.
  assert.doesNotMatch(got.aaveUnbacked.html, /data-first-view-notice/);
  has("aaveUnbacked", "Room to borrow no collateral counts");
  // The overview says None, and the read agrees.
  assert.doesNotMatch(got.aaveBare.html, /data-first-view-notice/);
});

test("a debt the live read finds gone leaves its rate out of the figures and the summary", () => {
  const rate = (name) => /data-first-view-figure="[^"]*(rate|AP[RY])"/i.test(got[name].html);
  for (const name of [
    "aaveEmptied",
    "aaveRepaid",
    "sparkEmptied",
    "v2Repaid",
    "mwRepaid",
    "compoundRepaid",
    "morphoRepaid",
  ]) {
    assert.ok(!rate(name), name);
    assert.doesNotMatch(got[name].text, /borrow (rate|AP[RY]) is /i, name);
  }
  // Collateral alone gone: the debt still stands at its rate.
  assert.ok(rate("morphoSeized"));
});

/** The words of the line under the balances, an amount's hover left out. */
const noticeOf = (name) => {
  const html = got[name].html;
  const from = html.indexOf('data-first-view-notice=""');
  if (from < 0) return null;
  return html
    .slice(html.indexOf(">", from) + 1, html.indexOf("</div>", from))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ (?=\.)/g, "")
    .trim();
};

test("a debt the live read finds and the events do not show is said, with its amount and block", () => {
  const said = {
    aaveUnlisted: [/^The Pool reads a debt of 12\.0K USDC 12,000 USDC/, "24,400,000"],
    aaveUnlistedSecond: [/^The Pool reads a debt of 12\.0K USDC 12,000 USDC/, "24,400,000"],
    aaveUnlistedRepaid: [/^The Pool reads a debt of 12\.0K USDC 12,000 USDC/, "24,400,000"],
    sparkUnlisted: [/^The Pool reads a debt of 12\.0K USDC 12,000 USDC/, "24,400,000"],
    sparkUnlistedClosed: [/^The Pool reads a debt of 12\.0K USDC 12,000 USDC/, "24,400,000"],
    v2Unlisted: [/^Compound V2 reads a debt of 12\.0K DAI 12,000 DAI/, "24,400,000"],
    v2UnlistedClosed: [/^Compound V2 reads a debt of 12\.0K DAI 12,000 DAI/, "24,400,000"],
    mwUnlisted: [/^Moonwell reads a debt of 1\.2K USDC 1,179\.459222 USDC/, "26,099,776"],
    compoundUnlisted: [/^The Comet reads a debt of 12\.0K USDC 12,000 USDC/, "24,400,000"],
    morphoUnlisted: [/^Morpho reads a debt of 18\.20? WETH 18\.2 WETH/, "24,400,000"],
  };
  for (const [name, [words, block]] of Object.entries(said)) {
    assert.match(noticeOf(name) ?? "", words, name);
    assert.ok(noticeOf(name).endsWith(`at block ${block} that the events we hold do not show.`), noticeOf(name));
  }
  // Listed beside the one that is missing, a debt is not called missing.
  assert.ok(!noticeOf("aaveUnlistedSecond").includes("DAI"), noticeOf("aaveUnlistedSecond"));
});

test("nothing is said of a debt a loaded event or group shows, of dust, or by a read older than the last event", () => {
  for (const name of [
    "aaveUnlistedDust",
    "aaveUnlistedDustBeside",
    "aaveUnlistedWei",
    "aaveUnlistedUntold",
    "morphoUnlistedDust",
    "compoundUnlistedWei",
    "aaveUnlistedInRows",
    "aaveUnlistedInGroup",
    "aaveUnlistedLater",
    "compoundUnlistedInRows",
    "compoundUnlistedInGroup",
    "morphoUnlistedInRows",
    "morphoUnlistedInGroup",
  ])
    assert.equal(noticeOf(name), null, name);
});

test("with a debt only the read finds, the figures resting on the debt are the read's", () => {
  for (const name of ["aaveUnlisted", "sparkUnlisted", "v2Unlisted", "mwUnlisted"]) {
    const { text, html } = got[name];
    const ratio = { v2Unlisted: "Liquidation line used", mwUnlisted: "Credit remaining" }[name] ?? "Health factor";
    assert.ok(html.includes(`data-first-view-figure="${ratio}"`), `${name}: ${text}`);
    assert.ok(text.includes("At a glance"), name);
    assert.ok(!/no debt|supplied only/i.test(text), `${name}: ${text}`);
  }
  // Compound V2's and Moonwell's debts are the read's: the debt has its headline.
  for (const name of ["v2Unlisted", "mwUnlisted"])
    assert.ok(got[name].html.includes('data-first-view-headline="debt"'), name);
  // An average the page has no price for says so.
  assert.match(got.aaveUnlistedSecond.text, /Average borrow rate [^$]*price unavailable|Borrow rate price unavailable/);
});

test("Aave V3, SparkLend: a debt only the read finds is counted in the headline and the summary, and named", () => {
  // 12,000 DAI the events show and 12,000 USDC they do not, each at $1.
  for (const name of ["aaveUnlistedPriced", "sparkUnlistedPriced"]) {
    has(name, "$24.0K The Pool reads a debt of 12.0K USDC");
    has(name, "of collateral and $24.0K of debt.");
    lacks(name, "$12,000");
  }
  // The debt alone: its amount and its dollars.
  for (const name of ["aaveUnlisted", "sparkUnlisted"]) {
    has(name, "12.0K 12,000 USDC $12,000.00 The Pool reads");
    has(name, "of collateral and 12.0K USDC of debt.");
  }
  // With no price for it, both debts in their tokens and no dollars; the Pool's health factor counts both.
  for (const name of ["aaveUnlistedUnpriced", "sparkUnlistedUnpriced"]) {
    has(name, "12.0K 12,000 DAI 12.0K 12,000 USDC The Pool reads a debt of 12.0K USDC");
    has(name, "price unavailable");
    has(name, "Its health factor is 2.06");
    lacks(name, "$24.0K");
    lacks(name, "$12,000");
  }
});

test("Aave V3, SparkLend: a debt only the read finds carries that read's receipt, and the total's names both", () => {
  const READ_AT = "variableDebtToken.balanceOf at block 24,400,000";
  const amounts = (r) =>
    (r.inputs ?? []).filter((i) => /(amount|balance)$/.test(i.label)).map((i) => [i.label, i.note]);
  for (const [family, route, mine, word] of [
    [
      "aave",
      "aave-v3",
      "the index's DAI debt, interest accrued to the index's latest read, which names no block",
      "amount",
    ],
    ["spark", "spark", "the position's balance", "balance"],
  ]) {
    const { [`${family}Alone`]: alone, [`${family}Both`]: both, [`${family}Unpriced`]: unpriced } = got.debtReceipts;
    // No figure of the debt the index misses says the index read it.
    for (const r of [...alone, ...both, ...unpriced])
      assert.doesNotMatch(r.summary, /^Borrowed USDC the position owes/);
    for (const [name, rs] of Object.entries({ alone, both, unpriced })) {
      const usdc = rs.filter((r) => r.summary.startsWith("USDC debt."));
      assert.ok(usdc.length > 0, `${family} ${name}`);
      for (const r of usdc) {
        assert.equal(r.block, 24_400_000);
        assert.match(r.summary, /at block 24,400,000/);
        assert.ok(r.via.startsWith(`GET /api/chain/${route}/position`), r.via);
      }
    }
    // The debt alone, in dollars.
    const one = alone.find((r) => r.inputs);
    assert.deepEqual(
      amounts(one).map(([, note]) => note),
      [READ_AT],
    );
    assert.doesNotMatch(one.via, /indexed/);
    assert.match(one.summary, /The amount is the live read's at block 24,400,000/);
    // The side's total: the index's DAI and the read's USDC.
    const total = both.find((r) => amounts(r).length === 2);
    assert.deepEqual(amounts(total), [
      [`DAI ${word}`, mine],
      [`USDC ${word}`, READ_AT],
    ]);
    assert.match(total.summary, /The USDC debt is the live read's at block 24,400,000/);
    assert.doesNotMatch(total.via, /indexed/);
    // A debt the index holds keeps its receipt.
    assert.ok(unpriced.some((r) => r.summary.startsWith("Borrowed DAI the position owes")));
  }
});

/** The summary's words; the parts read only by a screen reader left out. */
const summaryOf = (html) =>
  (html.match(/data-first-view-summary=""[^>]*>(.*?)<\/p>/s)?.[1] ?? "")
    .replace(/<span class="sr-only".*?<\/span>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ (?=[.,])/g, "");

test("a side with nothing in it says so in words, and one not read says that instead", () => {
  const said = {
    // Nothing supplied.
    v2OwesOnly: "This position on Compound V2 owes 12.0K DAI, with nothing supplied.",
    mwOwesOnly: "This position on Moonwell owes $4.2K, with nothing supplied.",
    dlOwesOnly: /^This account on Dolomite owes 2\.0K.*, with nothing supplied\./,
    v4OwesOnly: /^This position on Aave V4 \(Main spoke\) owes 1\.0K.*, with no collateral\./,
    compoundOwesOnly: "This account on Compound V3 (USDC) owes 12.0K USDC, with no collateral.",
    morphoOwesOnly: "This position on Morpho Blue (wstETH / WETH) owes 18.20 WETH, with no collateral.",
    makerOwesOnly: /^This vault on Maker \(ETH-A\) owes 9\.9K.*, with no collateral\./,
    v4OwesOnlyPrices: /owes 1\.0K.*, with no collateral\./,
    // A supply that backs nothing is still supplied.
    v4SuppliedNotBacking: /supplies 1\.00.* and owes nothing\.$/,
    // The supply not read.
    v2OwesOnlyFailed: "This position on Compound V2 owes 12.0K DAI. Its supplied assets were not read.",
    mwOwesOnlyFailed: "This position on Moonwell owes $4.2K. Its supplied assets were not read.",
    dlOwesOnlyFailed: /^This account on Dolomite owes 2\.0K.*\. Its supplied assets were not read\./,
    v4UnsuppliedFailed: /owes 1\.0K.*\. Its collateral was not read\.$/,
    compoundOwesOnlyFailed: "This account on Compound V3 (USDC) owes 12.0K USDC. Its collateral was not read.",
    morphoOwesOnlyFailed: "This position on Morpho Blue (wstETH / WETH) owes 18.20 WETH. Its collateral was not read.",
    sparkBareUnread: /owes 6\.86.*\. Its collateral was not read\./,
    aaveBareUnread: /owes 6\.86.*\. Its collateral was not read\./,
    // Nothing owed.
    v2Lender: "This position on Compound V2 holds $35.0K of supplied assets and owes nothing.",
    mwUnpricedNoDebt: "This position on Moonwell holds $5.8K of supplied assets and owes nothing.",
    dlLender: /of supplied assets and owes nothing\.$/,
    v4Supplier: /supplies .* and owes nothing\.$/,
    morphoNoDebt: /of collateral and owes nothing\./,
    makerNoDebt: /of collateral and owes nothing\./,
    compoundUnpricedNoDebt: /of collateral and owes nothing\./,
    aaveUnpricedNoDebt: /of collateral and owes nothing\./,
    sparkNoDebt: /of collateral and owes nothing\./,
    // The debt not read, one amount not read, and neither side holding.
    v2DebtUnread: "This position on Compound V2 holds $35.0K of supplied assets. Its debt was not read.",
    v2LegUnread: "This position on Compound V2 owes 12.0K DAI. Its supplied ETH was not read.",
    v2Neither: "This position on Compound V2 holds nothing and owes nothing.",
    // Supplied, and none of it collateral.
    aaveUnbacked: /supplies 10\.00.* and owes 12\.0K/,
  };
  for (const [name, words] of Object.entries(said)) {
    const summary = summaryOf(got[name].html);
    if (typeof words === "string") assert.ok(summary.startsWith(words), `${name}: ${summary}`);
    else assert.match(summary, words, name);
    assert.ok(!summary.includes("—"), `${name}: ${summary}`);
  }
});

test("an account with no state recorded is not said to hold or owe nothing, or to be open", () => {
  for (const name of ["aaveNoState", "mwNoState"]) {
    assert.match(summaryOf(got[name].html), /has balances that were not read\./, name);
    assert.doesNotMatch(got[name].text, /None|nothing/, name);
  }
});

test("an empty side's headline says None, and one not known never does", () => {
  const headOf = (name) =>
    got[name].html
      .split('data-first-view-headline="collateral"')[1]
      .split("data-first-view-")[0]
      .replace(/<[^>]+>/g, " ");
  for (const p of ["v2", "mw", "dl", "v4", "compound", "morpho", "maker"])
    assert.match(headOf(`${p}OwesOnly`), /None\s/, p);
  for (const name of [
    "v2OwesOnlyFailed",
    "mwOwesOnlyFailed",
    "dlOwesOnlyFailed",
    "v4AllFailed",
    "morphoOwesOnlyFailed",
  ])
    assert.doesNotMatch(headOf(name), /None\s/, name);
});

test("the summary does not say nothing is there where the read finds something the events do not show", () => {
  for (const name of ["aaveUnlisted", "aaveUnlistedInRows", "aaveUnlistedLater", "aaveUnlistedUntold", "sparkUnlisted"])
    assert.doesNotMatch(summaryOf(got[name].html), /nothing|not read/, name);
  for (const name of ["aaveAheadSafe", "sparkAheadSafe", "aaveAheadPast"])
    assert.doesNotMatch(summaryOf(got[name].html), /no collateral|not read/, name);
});
