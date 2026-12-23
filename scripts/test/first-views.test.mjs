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
  has("sparkLive", "Health factor");
  has("sparkLive", "2.06");
  has("sparkLive", "Borrow APY Borrow APY.");
  has("sparkLive", "5.20%");
  has("sparkLive", "Room to borrow");
  assert.doesNotMatch(got.sparkLive.html, /data-first-view-map/);
});

test("SparkLend: before the Pool read the threshold mark waits and the rows read —", () => {
  lacks("sparkReading", "The orange mark");
  has("sparkReading", "Room to borrow — Liquidates at —");
});

test("SparkLend: the health factor says it was not read only once the Pool read has failed", () => {
  lacks("sparkReading", "not read");
  assert.doesNotMatch(got.sparkUnread.html, /animate-pulse|data-card-pending/);
  has("sparkUnread", "not read, reload to try again");
  has("sparkUnread", "Room to borrow — Liquidates at —");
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
  has("sparkClosed", "This account on SparkLend was closed on 21 Jan 2026. At its peak it supplied");
  // Two lives: 100 days and 100 days.
  has("sparkClosed", "Open for");
  has("sparkClosed", "7 months");
  has("sparkClosed", "Times opened");
});

test("Morpho: the market's LTV against its LLTV on the glance, the card's figures beside it", () => {
  assert.match(got.morphoLive.html, /data-morpho-first-view=""/);
  has("morphoLive", "The orange mark is the market's LLTV, 94.5%");
  has("morphoLive", "This position on Morpho Blue (wstETH / WETH) holds");
  has("morphoLive", "Health factor");
  has("morphoLive", "1.25");
  // The read's rate is a fraction a year, 0.04, compounded per second.
  assert.match(got.morphoLive.text, /Borrow APY Borrow APY\.[^—]*\b4\.08%/);
  has("morphoLive", "a liquidator takes a 1.68% bonus in collateral");
  has("morphoLive", "Liquidates on a drop of");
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
  assert.match(got.morphoPast.html, /data-morpho-note="pause"[\s\S]*data-morpho-note="ltv"/);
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
  has("morphoClosed", "A new deposit by the wallet in this market reopens it.");
});

test("Morpho: each way a position ended is told apart", () => {
  const REPAID = "its debt repaid and its collateral withdrawn";
  has("morphoClosed", REPAID);
  has("morphoNeverBorrowed", "was closed on 21 Jan 2026, its collateral withdrawn.");
  has("morphoNeverBorrowed", "and it never borrowed");
  has("morphoEmptied", "was liquidated on 21 Jan 2026.");
  has("morphoEmptied", "Liquidators seized collateral once; the last seizure took all that was left.");
  const after = {
    morphoLiqRepaid: "the owner then repaid the debt left and withdrew the collateral left.",
    morphoLiqWithdrew: "the owner then withdrew the collateral left.",
    morphoLiqClosed: "the owner then closed the position.",
  };
  for (const [state, words] of Object.entries(after)) {
    has(state, "Outcome Outcome. Liquidators seized collateral");
    has(state, "was closed on 21 Jan 2026.");
    has(state, `Liquidators seized collateral once; ${words}`);
  }
  for (const state of ["morphoNeverBorrowed", "morphoEmptied", ...Object.keys(after)]) lacks(state, REPAID);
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
  has("morphoUnread", "Health factor — Borrow APY — Room to borrow — Liquidates on a drop of —");
  assert.doesNotMatch(got.morphoUnread.html, /data-skel-bar|data-card-pending|data-panel-pending/);
});

test("Morpho: collateral with no debt says what it can borrow", () => {
  assert.match(got.morphoNoDebt.text, /Room to borrow[^—]* 22\.6?[78]? WETH/);
});

test("Morpho: a closed position's outcome, peaks, summary and time open", () => {
  has("morphoClosed", "Outcome Closed 21 Jan 2026");
  has(
    "morphoClosed",
    "This position on Morpho Blue (wstETH / WETH) was closed on 21 Jan 2026, its debt repaid and its collateral withdrawn.",
  );
  has("morphoClosed", "Open for");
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

test("Aave V3: a closed account with grouped events counts from its first event's date", () => {
  has("aaveClosed", "First to last event");
  lacks("aaveClosed", "Open for");
  has("aaveClosed", "7 months");
  has("aaveClosed", "Any time it stood empty in between is included.");
  lacks("aaveClosed", "Times opened");
  has("aaveClosedUnread", "The page has not read the account's whole history");
  lacks("aaveClosedUnread", "7 months");
});

test("Maker: the type's minimum on the glance, the card's four figures", () => {
  assert.match(got.makerLive.html, /data-makerdao-first-view=""/);
  has("makerLive", "The orange mark is where the collateral ratio falls to the type's minimum, 150%");
  has("makerLive", "This vault on Maker (ETH-A) holds");
  has("makerLive", "Collateral ratio");
  has("makerLive", "Stability fee");
  has("makerLive", "Liquidates at");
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
  has("makerClosed", "This ETH-A vault was closed on 21 Jan 2026.");
  has("makerClosed", "60 days");
  has("makerClosed", "Stability fee paid");
  has("makerClosed", "120.00 DAI");
  has("makerLiquidated", "This ETH-A vault was liquidated on 21 Jan 2026, after its collateral ratio fell");
  has("makerLiquidated", "100.00 DAI");
  has("makerLiquidated", "Collateral seized");
  has("makerLiquidated", "10.00 ETH");
  has("makerLiquidated", "9.1K DAI");
  // Unread, each figure keeps its place with a dash and says why.
  assert.equal((got.makerClosedUnread.text.match(/whole history, so this figure is not shown\. —/g) ?? []).length, 2);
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
  // $1,485 against Maker's $3,000.
  has("makerLive", "The price can fall 51% before liquidation.");
  has("makerCapped", "Maker's capped price can fall 51% before liquidation.");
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
  has("makerReturned", "Collateral returned");
  has("makerReturned", "2.50 ETH");
  lacks("makerReturned", "Left unpaid");
  has("makerShort", "Left unpaid");
  has("makerShort", "640.50 DAI");
  lacks("makerShort", "Collateral returned");
  lacks("makerRunning", "Collateral returned");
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
  for (const state of ["makerOldAuction", "makerClosed", "makerClosedUnread"]) lacks(state, "Collateral returned");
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
  has("makerReturnedTaken", "The owner took it out on 21 Jan 2026.");
  lacks("makerReturned", "The owner took it out");
  has(
    "makerWaiting",
    "An auction returned 2.5 ETH to the owner's balance inside MakerDAO. Whether it has been taken out is not read here.",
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
  has("makerReopened", "This ETH-A vault was closed on 21 Jan 2026. At its peak it held 5.00 5 ETH against 1.0K");
  has("makerReopened", "held at any of its events since it was last opened.");
  has("makerReopened", "Closed 21 Jan 2026");
  has("makerReopened", "20 days");
  has("makerReopened", before);
  lacks("makerReopened", "Collateral seized");
  // Liquidated again: the later liquidation's figures, the earlier one's date.
  has("makerReopenedSeized", "was liquidated on 21 Jan 2026");
  has("makerReopenedSeized", "at its peak held 5.00 5 ETH against 1.0K");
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
  has("makerClosed", "This ETH-A vault was closed on 21 Jan 2026. At its peak");
  has("makerClosed", "This vault owes nothing and its collateral has been taken out.");
  has("makerMovedOut", "was closed on 21 Jan 2026 by moving its collateral and debt to another vault.");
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
      besides: [["not-collateral", "Supplied, not collateral", "$5,000"]],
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
  has("morphoReopened", "its debt repaid and its collateral withdrawn. Since it last opened on");
  has("morphoReopened", "the most it held was 25.00 wstETH and the most it owed was 21.40 WETH");
  has("morphoReopened", "45 days");
  has("morphoReopened", "Liquidators seized its collateral 2 times, last on 5 Jul 2025, before it was emptied");
  lacks("morphoReopened", "Outcome Liquidated");
  has("morphoReopenedOpen", "Liquidators seized its collateral on 5 Jul 2025, before it was emptied and opened again.");
  lacks("morphoReopenedOpen", "Liquidators seized collateral");
  lacks("morphoClosedRead", "Since it last opened");
});

test("Morpho: a card's ledger cells wait for the flows read and stop when it ends without a model", () => {
  assert.match(got.morphoLedgerReading.html, /data-ledger-pending/);
  assert.doesNotMatch(got.morphoLedgerFailed.html, /data-ledger-pending/);
  has("morphoLedgerFailed", "10 ETH");
});
