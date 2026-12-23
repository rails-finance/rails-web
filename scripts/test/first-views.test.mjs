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
  has("sparkClosed", "Open for");
  has("sparkClosed", "3 months");
  lacks("sparkClosed", "last opened");
});

test("SparkLend: an account opened again tells its last life, an earlier liquidation in the note", () => {
  has("sparkReopened", "Outcome Closed 21 Jan 2026");
  has(
    "sparkReopened",
    "This account on SparkLend was closed on 21 Jan 2026. Since it was last opened, on 13 Oct 2025,",
  );
  has("sparkReopened", "3 months");
  has("sparkReopened", "It has been opened 2 times.");
  assert.match(got.sparkReopened.html, /data-aave-liquidation-note=""/);
  has("sparkReopened", "It was liquidated on 27 Mar 2025, before it last started from nothing.");
  has("sparkLiquidatedThenClosed", "Outcome Liquidated 16 Jan 2026");
  has("sparkLiquidatedThenClosed", "was liquidated on 16 Jan 2026 and closed on 21 Jan 2026.");
  assert.doesNotMatch(got.sparkLiquidatedThenClosed.html, /data-aave-liquidation-note/);
  has("sparkReopenedOpen", "It was last liquidated on 27 Mar 2025.");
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
