// An ended Aave V4 or Dolomite position is told by its latest life, with an
// earlier life's liquidations in one dated line, in words that hold whether the
// index's status counts every life or the latest alone. The states are drawn in
// scripts/test/latest-life.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { v4, dl } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/latest-life.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const DAY = 86_400;
const T0 = 1_750_000_000;
const has = (s, words) => assert.ok(s.says.includes(words), `lacks "${words}": ${s.says}`);
const lacks = (s, words) => assert.ok(!s.says.includes(words), `has "${words}": ${s.says}`);
const words = (s, word) => assert.deepEqual([s.word, s.share], [word, word]);

test("Aave V4: liquidated, started again and closed by the owner reads Closed, the liquidation dated", () => {
  words(v4.reopened, "Closed");
  assert.deepEqual(v4.reopened.life.earlier, { liquidations: 1, last: T0 + 2 * DAY });
  has(
    v4.reopened,
    "The owner closed this position on the Main spoke, repaying the debt and withdrawing the collateral.",
  );
  has(v4.reopened, "It was liquidated on 17 Jun 2025, before it last started from nothing.");
  lacks(v4.reopened, "Liquidators seized");
  // The triangle still counts every life.
  assert.equal(v4.reopened.count, 1);
  assert.match(v4.reopened.md, /\*\*Status:\*\* Closed/);
  assert.match(v4.reopened.md, /1 on this spoke \(1 before the position last started from nothing, last on 2025-06-17/);
  has(v4.twice, "It was liquidated 2 times, last on 27 Jun 2025, before it last started from nothing.");
});

test("Aave V4: several earlier liquidations read their count in bold, on a line of their own", () => {
  assert.match(v4.twice.earlierLine, /liquidated <(\w+)[^>]*>2<\/\1> times, last on 27 Jun 2025/);
  assert.equal(v4.ended.earlierLine, null);
});

test("Aave V4: shares left, or another reserve held, keep the life going", () => {
  // One life, so its liquidation is the outcome's.
  for (const s of [v4.sharesLeft, v4.oneReserve]) {
    assert.deepEqual([s.life.from, s.life.liquidations, s.life.earlier], [T0, 1, null]);
    words(s, "Liquidated");
  }
  // Missing shares: the lives are not known, and the index's word stands.
  assert.equal(v4.noSharesHeld.life, null);
  words(v4.noSharesHeld, "Liquidated");
});

test("Aave V4: a latest life that never borrowed repaid no debt", () => {
  has(v4.reopenedSupply, "The owner closed this position on the Main spoke, withdrawing its last supply.");
  lacks(v4.reopenedSupply, "repaying");
});

test("Aave V4: a liquidation in the latest life reads Liquidated, whoever withdrew the rest", () => {
  for (const s of [v4.ended, v4.both, v4.survived]) words(s, "Liquidated");
  has(v4.ended, "Liquidators seized its collateral once.");
  lacks(v4.ended, "before it last started");
  has(v4.both, "Liquidators seized its collateral once since it last started from nothing.");
  has(v4.both, "It was liquidated on 17 Jun 2025, before it last started from nothing.");
  assert.equal(v4.survived.life.from, T0);
});

test("Aave V4: with the lives not known, the index's status decides, and the events win where they are", () => {
  for (const s of [v4.windowedClosed, v4.noSharesClosed]) {
    assert.equal(s.life, null);
    words(s, "Closed");
    has(s, "It was liquidated on 17 Jun 2025, before it last started from nothing.");
    assert.match(s.md, /\*\*Status:\*\* Closed/);
  }
  // The liquidation is older than the window.
  words(v4.windowedUnseen, "Liquidated");
  words(v4.windowedOpen, "Liquidated");
  words(v4.eventsFirst, "Liquidated");
});

test("Aave V4: a card whose open or closed state was not read says so in the outcome's place", () => {
  assert.match(v4.open.emptied.unreadStatus, /Status Not read/);
  assert.doesNotMatch(v4.open.emptied.unreadStatus, /Outcome|Closed|Liquidated/);
});

test("Aave V4: a position that holds money reads open with its prices out or failed", () => {
  const { pricesOut, pricesFailed, emptied, emptiedFailed } = v4.open;
  for (const s of [pricesOut, pricesFailed]) {
    assert.deepEqual([s.closed, s.unknown, s.outcome, s.share, s.md], [false, false, null, "Open", "Open"]);
  }
  // The debt keeps its heads; a failed read is no longer waited for.
  for (const s of [pricesOut, pricesFailed]) assert.deepEqual(s.heads, ["collateral", "debt", "health-factor"]);
  assert.deepEqual(pricesOut.pending, ["collateral", "debt"]);
  assert.deepEqual(pricesFailed.pending, []);
  for (const s of [pricesOut, pricesFailed]) {
    assert.doesNotMatch(s.card, /no debt drawn|nothing borrowed/i);
    assert.match(s.card, /This position supplies WETH and owes USDC \./);
  }
  assert.match(v4.open.sharesDust.card, /no debt drawn/);
  for (const s of [emptied, emptiedFailed])
    assert.deepEqual([s.closed, s.outcome, s.share, s.md], [true, "Closed", "Closed", "Closed"]);
});

test("Aave V4: a trace left behind is nothing held, and interest left behind is money", () => {
  const { trace, interestLeft, deficit, seizedTrace } = v4.open;
  assert.deepEqual([trace.closed, trace.outcome, trace.share, trace.md], [true, "Closed", "Closed", "Closed"]);
  for (const s of [interestLeft, deficit])
    assert.deepEqual([s.closed, s.outcome, s.share, s.md], [false, null, "Open", "Open"]);
  assert.deepEqual([seizedTrace.closed, seizedTrace.outcome, seizedTrace.share], [true, "Liquidated", "Liquidated"]);
  // The life goes by the shares, so the liquidation is in the one it still tells.
  words(v4.seizedTrace, "Liquidated");
  assert.equal(v4.seizedTrace.life.to, null);
  assert.equal(v4.seizedTrace.earlierLine, null);
});

test("Aave V4: debt left when a liquidation takes the last collateral is written off", () => {
  const { writtenOff, writtenOffSnapshot, writtenOffChain, collateralLeft } = v4.open;
  for (const s of [writtenOff, writtenOffSnapshot])
    assert.deepEqual([s.closed, s.outcome, s.share, s.md], [true, "Liquidated", "Liquidated", "Liquidated"]);
  words(v4.writtenOff, "Liquidated");
  assert.equal(v4.writtenOff.earlierLine, null);
  // Never liquidated, its supply came with no Supply event: the debt stands.
  const { neverLiquidated } = v4.open;
  assert.deepEqual([neverLiquidated.closed, neverLiquidated.share, neverLiquidated.md], [false, "Open", "Open"]);
  assert.match(neverLiquidated.card, /This position owes USDC \./);
  assert.doesNotMatch(neverLiquidated.card, /no debt drawn|nothing borrowed|of collateral/);
  // A chain read still decides, and with collateral left the debt stands.
  for (const s of [writtenOffChain, collateralLeft])
    assert.deepEqual([s.closed, s.share, s.md], [false, "Open", "Open"]);
  assert.deepEqual(collateralLeft.heads, ["collateral", "debt", "health-factor"]);
});

test("Aave V4: no room to borrow is stated while a debt has no price", () => {
  const { debtUnpriced, debtPriced } = v4.open;
  assert.match(debtPriced.card, /more could be borrowed/);
  assert.doesNotMatch(debtUnpriced.card, /could be borrowed|no debt drawn/);
  assert.match(debtUnpriced.card, /USDC/);
  assert.doesNotMatch(debtUnpriced.md, /Borrowing power remaining/);
});

test("Aave V4: with the collateral factor unread, nothing weighed by it is stated", () => {
  const { factorUnread, debtPriced } = v4.open;
  assert.match(factorUnread.card, /Health factor —/);
  assert.match(factorUnread.card, /Collateral factor, explain —/);
  assert.match(factorUnread.card, /Liquidation, explain —/);
  assert.doesNotMatch(factorUnread.card, /could be borrowed|70%/);
  assert.match(debtPriced.card, /Collateral factor, explain 80%/);
});

test("Aave V4: one collateral's factor unread withholds every liquidation price", () => {
  const { legUnread, plainUnread } = v4.open;
  assert.deepEqual([legUnread.hf, legUnread.basis], [1.5, "chain"]);
  assert.deepEqual(legUnread.levels, [null, null]);
  assert.match(legUnread.md, /\*\*Liquidation price:\*\* —/);
  for (const sym of ["WETH", "wstETH"]) assert.ok(legUnread.md.includes(`- **${sym}:** — (`), sym);
  // A supply that is not collateral weighs nothing, its factor read or not.
  assert.deepEqual([plainUnread.hf, plainUnread.basis], [24, "calc"]);
  assert.match(plainUnread.md, /\*\*Liquidation price:\*\* \$125/);
});

test("Aave V4: the chain read decides over the shares, and dust it states is held", () => {
  const { chainHolds, chainDust, chainEmpty, sharesDust } = v4.open;
  for (const s of [chainHolds, chainDust, sharesDust])
    assert.deepEqual([s.closed, s.outcome, s.share, s.md], [false, null, "Open", "Open"]);
  assert.deepEqual([chainEmpty.closed, chainEmpty.outcome, chainEmpty.share], [true, "Closed", "Closed"]);
});

test("Aave V4: with no chain read and no shares, the last snapshot or the index decides", () => {
  const { servedOpen, servedClosed, snapshot, snapshotEmpty } = v4.open;
  for (const s of [servedOpen, snapshot]) assert.deepEqual([s.closed, s.share, s.md], [false, "Open", "Open"]);
  for (const s of [servedClosed, snapshotEmpty])
    assert.deepEqual([s.closed, s.outcome, s.share], [true, "Closed", "Closed"]);
  // A debt with no price keeps its heads.
  assert.deepEqual(snapshot.heads, ["collateral", "debt", "health-factor"]);
});

test("Aave V4: where nothing says, no surface says open or closed", () => {
  const s = v4.open.nothingSays;
  assert.deepEqual(
    [s.closed, s.unknown, s.outcome, s.lifecycle, s.share, s.md],
    [false, true, null, false, null, null],
  );
  assert.deepEqual(s.heads, ["peak-collateral", "peak-debt"]);
  const lifecycle = /\b(open|opened|closed|ended|liquidated|outcome|current|currently|was|once)\b/i;
  assert.match(s.card, /Peak collateral/);
  assert.doesNotMatch(s.card, lifecycle);
  assert.match(v4.open.emptied.card, /Outcome/);
  assert.ok(s.shareStats.every((l) => /peak/i.test(l)));
});

test("Aave V4: rows the wallet sent for another account count nothing towards its position", () => {
  const { alone, withSent } = v4;
  for (const k of ["txCount", "supplied", "history", "word", "share", "shareStats", "life", "says"])
    assert.deepEqual(withSent[k], alone[k], k);
  assert.ok(alone.txCount > 0 && alone.shareStats.length > 0);
  assert.equal(v4.onlySent, 0);
});

test("Aave V4: a row sent for another account names that account", () => {
  for (const r of [v4.sentRow, v4.sentRepay]) {
    assert.match(r.head, /for\s*0x0000…00bb/);
    assert.match(r.prose, /This page's wallet called the spoke for the position of another account, 0x0000…00bb\./);
    assert.doesNotMatch(r.prose, /Another account sent/);
  }
  assert.doesNotMatch(v4.ownRow.prose, /position of another account/);
});

test("Aave V4: a window of the history, or a row with no shares, keeps the whole record's word", () => {
  for (const s of [v4.windowed, v4.noShares]) {
    assert.equal(s.life, null);
    words(s, "Liquidated");
    lacks(s, "last started from nothing");
  }
});

test("Dolomite: an earlier life's liquidation is told apart under either served status", () => {
  const before = { liquidations: 1, last: T0 + 5 * DAY };
  const earlier = "(1 before the account last started from nothing, last on 2025-06-20 15:06 UTC";
  for (const s of [dl.before564, dl.after564]) {
    assert.deepEqual([s.life.liquidations, s.life.earlier], [0, before]);
    has(s, "**Liquidations:** 1 " + earlier);
  }
  assert.deepEqual([dl.both.life.liquidations, dl.both.life.earlier], [1, before]);
  has(dl.both, "**Liquidations:** 2 " + earlier);
  assert.equal(dl.ended.life.earlier, null);
  assert.equal(dl.windowed.life, null);
  for (const s of [dl.ended, dl.windowed]) lacks(s, "last started from nothing");
});

test("Dolomite: an earlier vaporization leaves the latest life's liquidation told", () => {
  assert.equal(dl.writtenOff.life.liquidations, 1);
  assert.deepEqual(dl.writtenOff.life.earlier, { liquidations: 1, last: T0 + 5 * DAY });
});

test("Dolomite: an open account says it survived only what its present life did", () => {
  for (const s of [dl.openAgain, dl.notReached]) {
    has(s, "before the account last started from nothing, last on 2025-06-20 15:06 UTC");
    lacks(s, "remains open");
  }
  has(dl.survivor, "**Liquidations:** 1 — the account remains open");
});

test("Dolomite: a trade of one whole balance for another ends no life", () => {
  assert.deepEqual(dl.tradeLives, [{ from: T0, to: T0 + 2 * DAY, first: 0, last: 3 }]);
});

test("a liquidation with no block time is told without a date", () => {
  has(v4.undated, "It was liquidated once, before it last started from nothing.");
  has(dl.undated, "(1 before the account last started from nothing)\n");
  lacks(v4.undated, "1970");
});
