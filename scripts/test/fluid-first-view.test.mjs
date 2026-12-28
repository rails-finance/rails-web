// A Fluid position's overview: what an open position holds and how far its
// vault's threshold is, a closed one told by its latest life, an earlier life's
// liquidations as one line, and a pair in DEX pool shares. The states are drawn
// in scripts/test/fluid-first-view.render.mjs.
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
      "scripts/test/fluid-first-view.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const has = (state, words) => assert.ok(got[state].text.includes(words), `${state} lacks "${words}"`);
const lacks = (state, words) => assert.ok(!got[state].text.includes(words), `${state} has "${words}"`);
const pending = (state) => (got[state].html.match(/data-first-view-pending=""/g) ?? []).length;

test("an open position: what it holds, its ratio and how far the threshold is", () => {
  has("open", "holds 11.95 WBTC of collateral and 646.3K USDC of debt. Its debt to collateral ratio is 63.8%");
  has("open", "WBTC would have to fall 30.6% against USDC for anyone to be able to liquidate it.");
  has("open", "58.8K USDC (−30.6%)");
  has("open", "It has been liquidated in part 4 times, last on 1 Jul 2026.");
  has(
    "open",
    "The owner can borrow up to 87%. Past 92% a liquidation can take enough to bring it back there, at a 1% penalty, and past 95%",
  );
  has("open", "The position sits in the vault's tick -512.");
  lacks("never", "liquidated in part");
  has("past", "It is past the vault's liquidation threshold.");
  has("open", "The collateral earns the vault's supply rate, 1.81% a year now");
  has("past", "past the line now");
});

test("a position no read has reached since its last event states no amount until the live read is in", () => {
  has("notRead", "holds — WBTC of collateral and — USDC of debt");
  lacks("notRead", "7 WBTC");
  lacks("notRead", "8 USDC");
  has("notReadLive", "holds 11.95 WBTC of collateral and 646.3K USDC of debt");
});

test("the vault's figures and the glance are bars while its read is out, and say so where it failed", () => {
  assert.equal(pending("reading"), 5);
  assert.equal(pending("failed"), 0);
  has(
    "failed",
    "Debt to collateral ratio not read Liquidates at not read Room to borrow not read Borrow rate not read",
  );
  lacks("failed", "would have to fall");
});

test("the glance waits with the read, says where it failed, and where the oracle gave no price", () => {
  lacks("reading", "not read");
  has("failed", "not read");
  lacks("failed", "price unavailable");
  has("noPrice", "price unavailable");
  lacks("noPrice", "not read");
  // The rate needs no price.
  assert.match(got.noPrice.text, /Borrow rate .*?\d\.\d\d%/);
  lacks("noLiqPrice", "price unavailable");
});

test("another address's act is said once, with who may do what", () => {
  has("paidIn", "Another address has acted on this position. Anyone may add collateral or repay the debt");
  lacks("open", "Another address has acted");
  assert.match(got.paidIn.html, /data-fluid-note="operators"[^>]*>[^A]*Another address has acted/);
  assert.match(got.open.html, /data-fluid-note="liquidated"/);
});

test("the room to borrow carries a receipt for its formula", () => {
  assert.match(got.roomFormula, /collateral factor − borrow/);
});

test("the room to borrow is worked at the oracle's price for a borrow, the ratio at its price for a liquidation", () => {
  const { coll, debt, price, low, none, past } = got.rooms;
  assert.ok(Math.abs(low - (coll * price * 0.9 * 0.87 - debt)) < 1e-6);
  assert.equal(none, null);
  assert.equal(past, 0);
  const ratio = (s) => got[s].text.match(/debt to collateral ratio is ([\d.]+)%/)?.[1];
  assert.equal(ratio("open"), ((100 * debt) / (coll * price)).toFixed(1));
  assert.equal(ratio("twoPrices"), ratio("open"));
  has("open", "234.7K USDC");
  has("twoPrices", "146.6K USDC");
  assert.match(got.noBorrowPrice.text, /Room to borrow Room to borrow\.[^—]* price unavailable/);
});

test("the market's tip puts no article before the pair", () => {
  assert.match(
    got.marketTip,
    /This position's vault is ETH \/ GHO, and its oracle prices the collateral in the debt\./,
  );
});

test("a position with no debt has no ratio, glance or bar", () => {
  for (const s of ["supplyOnly", "supplyReading", "dust"]) {
    lacks(s, "At a glance");
    lacks(s, "Debt to collateral ratio");
    assert.equal(pending(s), 0);
  }
  has("dust", "Only dust is left in it.");
  lacks("supplyOnly", "Only dust");
});

test("a closed position states its latest life", () => {
  has(
    "closed",
    "was closed on 16 Mar 2024, after 17 days . The most it held was 63.65 ETH and the most it owed was 151.8K USDC.",
  );
  has("closed", "645.32 USDC");
  lacks("closed", "Collateral seized");
  has("neverBorrowed", "The most it held was 193.96 sUSDe, and it never borrowed.");
  lacks("neverBorrowed", "Interest paid");
  has("absorbed", "The vault absorbed this position");
  has("absorbed", "kept the 423.00 USDC borrowed and not repaid; the liquidation took the collateral.");
});

test("Liquidated where the latest life holds a liquidation, its owner's closing included", () => {
  has("ownerClosed", "was liquidated and then closed on 31 Jan 2026, after 79 days .");
  has("laterClosed", "was liquidated on 31 Jan 2026 and closed on 1 Feb 2026, after 80 days .");
  lacks("ownerClosed", "For the owner");
  assert.equal(got.lives.ownerClosed.endedBy, "owner");
  assert.equal(got.lives.ownerClosed.liquidations, 10);
  has("reopened", "Since it was last opened on 26 Oct 2024, the most it held was 34.27 ETH");
  assert.equal(got.lives.reopened.earlier, null);
});

test("Closed where only an earlier life was liquidated, which one line tells", () => {
  has("refunded", "Outcome Closed 29 Jun 2027");
  has("refunded", "Before it was last opened, it was liquidated 10 times, last on 31 Jan 2026.");
  lacks("refunded", "Collateral seized");
  // Funded again with its new rows not listed yet.
  assert.equal(got.lives.unlisted.life, null);
  assert.equal(got.lives.unlisted.earlier.liquidations, 1);
});

test("without the whole history no peak or date is stated", () => {
  has("closedUnread", "ended on 3 Feb 2025 (opening not read) after a liquidation.");
  lacks("closedUnread", "The most it held");
  lacks("closedUnread", "999");
  has("openUnread", "It has been liquidated 4 times.");
  has("earlierUnread", "Outcome Closed");
  has("earlierUnread", "It has been liquidated 10 times.");
});

test("the vault's read settles the status unless the index read a later block", () => {
  has("emptied", "was closed on 16 Mar 2024, after 17 days .");
  assert.deepEqual(got.liveView, ["closed", "open"]);
});

test("a pair in pool shares says Rails has no price for them, with the vault's ratio", () => {
  has(
    "shares",
    "Its collateral and its debt are shares in Fluid DEX pools, which Rails has no price for. The ratio is the vault's.",
  );
  has("shares", "−30.6%");
  lacks("shares", "Borrow rate");
  lacks("sharesClosed", "The ratio is the vault's");
  lacks("sharesClosed", "For the owner");
});

test("a side with nothing in it says so in words, and one not read says that instead", () => {
  has("owesOnly", "owes 50.00 USDT, with no collateral.");
  // An amount that does not parse is neither held nor 0.
  has("unparsed", "owes 50.00 USDT. Its collateral was not read.");
  has("debtUnparsed", "of collateral. Its debt was not read.");
  has("owesOnlyFailed", "owes 50.00 USDT. Its collateral was not read.");
  has("supplyOnly", "of collateral and owes nothing.");
});
