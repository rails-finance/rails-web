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
  has("morphoLive", "This position on Morpho (wstETH / WETH) holds");
  has("morphoLive", "Health factor");
  has("morphoLive", "1.25");
  assert.match(got.morphoLive.text, /Borrow APY Borrow APY\.[^—]*\d\.\d+%/);
  has("morphoLive", "Liquidates on a drop of");
});

test("Morpho: a closed position's outcome, peaks, summary and time open", () => {
  has("morphoClosed", "Outcome Closed 21 Jan 2026");
  has("morphoClosed", "This position on Morpho (wstETH / WETH) was closed on 21 Jan 2026.");
  has("morphoClosed", "Open for");
  has("morphoClosed", "45 days");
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

test("Maker: a closed vault's figures come from the flows replay and end at the emptying row", () => {
  // The card's last activity is a row two weeks after the vault emptied.
  has("makerClosed", "Closed 21 Jan 2026");
  lacks("makerClosed", "4 Feb 2026 This");
  has("makerClosed", "This ETH-A vault was closed on 21 Jan 2026.");
  has("makerClosed", "60 days");
  has("makerClosed", "Stability fee paid");
  has("makerClosed", "120.00 DAI");
  has("makerLiquidated", "This ETH-A vault was liquidated on 21 Jan 2026.");
  has("makerLiquidated", "100.00 DAI");
  has("makerLiquidated", "Collateral seized");
  has("makerLiquidated", "10.00 ETH");
  has("makerLiquidated", "9.1K DAI");
  // Unread, each figure keeps its place with a dash and says why.
  assert.equal((got.makerClosedUnread.text.match(/whole history, so this figure is not shown\. —/g) ?? []).length, 2);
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

test("Compound V3: the card's sides lead, the glance marks the Liquidation CF, a lender says what it supplies", () => {
  // WETH's recorded factors, 0.83 and 0.88: 10 WETH at 3,000 against 12,000 USDC.
  has("compoundLive", "The orange mark is WETH's Liquidation CF, 88%");
  has("compoundLive", "Its borrowing capacity used is 48.2% and its borrow APR is 5.00%");
  has("compoundLive", "price feeds and Borrow CFs. 12.9K USDC");
  // Past the liquidation point there is no drop left: the point stands in.
  has("compoundPastPoint", "Liquidation point");
  has("compoundPastPoint", "26.4K of borrow balance");
  lacks("compoundPastPoint", "Liquidates on a drop of");
  has("compoundLive", "Liquidates on a drop of");
  has("compoundLive", "55%");
  // The market's rate on the account's side, with its read's receipt.
  has("compoundLive", "Borrow APR");
  has("compoundLive", "It moves with the market's use");
  has("compoundLive", "5.00%");
  lacks("compoundLive", "Supply APR");
  // The live read out: the figures wait, the glance draws no mark.
  // Every figure the overview names waits with a bar, and no dash.
  assert.equal((got.compoundReading.html.match(/data-first-view-pending=""/g) ?? []).length, 4);
  lacks("compoundReading", "—");
  assert.match(got.compoundFailed.html, /data-first-view-figure="Borrow APR"/);
  has("compoundFailed", "more supplied lowers it. — Room to borrow");
  lacks("compoundReading", "Liquidation CF, 88%");
  // A lender: one headline, no glance, no borrowing figures, a sentence of its kind.
  has("compoundLender", "This account on Compound V3 (USDC) supplies 50.0K 50,000 USDC , which earns interest");
  lacks("compoundLender", "of supplied");
  lacks("compoundLender", "Borrowing capacity used");
  has("compoundLender", "Supply APR");
  has("compoundLender", "4.00%");
  lacks("compoundLender", "At a glance");
});

test("Compound V3: a closed account's lifetime figures replay its recorded history", () => {
  // usdc-repaid: borrowed, repaid, emptied 1 Oct 2026.
  has("compoundClosed", "Outcome Closed 1 Oct 2026");
  has("compoundClosed", "At its peak it held 10.00 10 WETH against 12.0K 12,000 USDC of debt.");
  has("compoundClosed", "8 months");
  has("compoundClosed", "457.80 USDC");
  lacks("compoundClosed", "Interest earned");
  lacks("compoundClosed", "Collateral seized");
  // usdc-absorbed: lent, then borrowed against 27.5 WETH, absorbed.
  has("compoundLiquidated", "was liquidated on 28 Sep 2026");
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
  has("waits", "This account on S holds 12,000 of debt. Its LTV is 40.0%.");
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
  // The overview after a throw: dashes where the bars stood.
  assert.doesNotMatch(got.compoundThrown.html, /data-first-view-pending/);
  has("compoundThrown", "Borrow CFs. — Liquidates on a drop of");
  has("compoundThrown", "reaches the liquidation point. —");
});

test("Compound V2: the supplies and the debt lead, the glance marks the collateral factors, the risk figures follow", () => {
  assert.match(got.v2Live.html, /data-compound-v2-first-view=""/);
  assert.match(got.v2Live.html, /data-first-view-headline="collateral"[\s\S]*data-first-view-headline="debt"/);
  // 10 ETH at $3,000 entered at 82.5% against 12,000 DAI.
  has("v2Live", "The orange mark is the collateral factors weighted by value, 82.5%");
  assert.match(got.v2Live.html, /data-first-view-eyeball-max=""/);
  has("v2Live", "This position on Compound V2 holds $35.0K of supplied assets and 12.0K 12,000 DAI of debt.");
  has("v2Live", "Its liquidation line used is 48.5% and its borrow APY is 4.10%");
  has("v2Live", "Account liquidity");
  has("v2Live", "$12.8K");
  has("v2Live", "52%");
  // The read out: the risk figures wait with a bar; failed, a dash in place.
  assert.equal((got.v2Reading.html.match(/data-first-view-pending=""/g) ?? []).length, 3);
  lacks("v2Reading", "The orange mark");
  assert.doesNotMatch(got.v2Failed.html, /data-first-view-pending/);
  has(
    "v2Failed",
    "Rails's name for the ratio; Compound's docs state the account liquidity and its shortfall in dollars. —",
  );
  has("v2Failed", "(a replica of its walk). —");
  // A lender: one headline, no glance, no risk figures.
  has("v2Lender", "This position on Compound V2 holds $35.0K of supplied assets.");
  assert.doesNotMatch(got.v2Lender.html, /data-first-view-eyeball=/);
  assert.doesNotMatch(got.v2Lender.html, /data-first-view-figure=/);
});

test("Compound V2: a closed account states its last life; one that reopened names no whole-history peak", () => {
  // closed-repaid-transfers: 10 days in June 2021, then 17 Sep 2021 to 20 Mar
  // 2022; the figures are the last life's (the whole history's interest is
  // $4.9K paid and $866.40 earned).
  // Two lives: the index's peaks are the whole history's, so neither the
  // headlines nor the summary state them.
  has("v2Closed", "This account on Compound V2 was closed on 20 Mar 2022, after it last started again from nothing.");
  lacks("v2Closed", "At its peak");
  lacks("v2Closed", "Peak supplied");
  assert.doesNotMatch(got.v2Closed.html, /data-first-view-headline=/);
  has("v2Closed", "to the event that emptied it. 6 months");
  has("v2Closed", "$4.8K");
  has("v2Closed", "$714.51");
  lacks("v2Closed", "$866.40");
  lacks("v2Closed", "Collateral seized");
  // liquidated-protocol-share: the liquidation left dust debt and 29.77 DAI,
  // so it reads open with no debt, and the note says how the borrowing ended.
  assert.doesNotMatch(got.v2Survivor.html, /data-first-view-outcome/);
  has("v2Survivor", "of supplied assets.");
  lacks("v2Survivor", "of debt");
  assert.match(
    got.v2Survivor.html,
    /data-first-view-note=""[^>]*><p[^>]*>Its borrowing ended in a liquidation on 19 Mar 2026\.<\/p>/,
  );
  // The history still being read: the peak, the summary and the figures wait,
  // since a second life would take the peak away.
  // Two peak headlines, Open for and Interest earned.
  assert.equal((got.v2ClosedReading.html.match(/data-first-view-pending=""/g) ?? []).length, 4);
  assert.match(
    got.v2ClosedReading.html,
    /data-first-view-summary=""><span aria-hidden="true"[^>]*><span[^>]*data-skel-bar/,
  );
  lacks("v2ClosedReading", "At its peak");
  // The history not read: "—" with why; a never-borrowed account names no debt.
  has("v2ClosedUnread", "At its peak it supplied 10.00 10 ETH .");
  lacks("v2ClosedUnread", "owed");
  lacks("v2ClosedUnread", "Interest paid");
  assert.equal((got.v2ClosedUnread.text.match(/whole history, so this figure is not shown\. —/g) ?? []).length, 2);
});

test("Compound V3: an account an absorb left lending reads open, its note says how the borrowing ended", () => {
  assert.doesNotMatch(got.compoundSurvivor.html, /data-first-view-outcome/);
  has("compoundSurvivor", "supplies 50.0K 50,000 USDC , which earns interest");
  assert.match(
    got.compoundSurvivor.html,
    /data-first-view-note=""[^>]*><p[^>]*>Its borrowing ended in a liquidation on 22 Dec 2025\.<\/p>/,
  );
  assert.doesNotMatch(got.compoundLender.html, /data-first-view-note/);
});

test("Compound V3: the history read tells whether a closed account reopened", () => {
  // Still being read: the peaks, the summary and the figures wait.
  assert.equal((got.compoundClosedReading.html.match(/data-first-view-pending=""/g) ?? []).length, 4);
  lacks("compoundClosedReading", "At its peak");
  // weth-repaid emptied and started again: no whole-history peak.
  has("compoundReopened", "was closed on 1 Oct 2026, after it last started again from nothing.");
  lacks("compoundReopened", "Peak collateral");
  lacks("compoundReopened", "At its peak");
  // usdt-unlogged keeps a balance after its absorb: the index's word stands,
  // with no note leaning on a life that never ended.
  has("compoundUnended", "Liquidated 22 Dec 2025");
  has("compoundUnended", "The account's events leave a balance behind, so no event emptied it. —");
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
