// A Balancer V3 pool share's overview: what leads on an open and on a closed
// one, and a figure with no reading named as that. The states are drawn in
// scripts/test/balancer-first-view.render.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const drawn = (script) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "--tsconfig", "tsconfig.json", script],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  );
const got = drawn("scripts/test/balancer-first-view.render.mjs");
const has = (state, words) =>
  assert.ok(got[state].view.includes(words), `${state} lacks "${words}": ${got[state].view}`);
const lacks = (state, words) => assert.ok(!got[state].view.includes(words), `${state} has "${words}"`);

test("an open share leads with its tokens and how much the BPT rate changed", () => {
  assert.match(got.open.view, /Worth now, in tokens.*22\.22.*26\.77.*BPT rate.*\+3\.05% since 11 Mar 2026/);
  assert.match(got.open.view, /Share of the pool.*3\.5%/);
  has("open", "In a weighted pool it leaves out price moves between the tokens.");
  assert.match(got.open.view, /BPT in the wallet.*22\.4 BPT.*BPT staked.*30 BPT in gauge/);
  lacks("open", "Closed");
});

test("the change waits for its readings, and falls back to 30 days where they fail", () => {
  lacks("reading", "since 11 Mar 2026");
  lacks("reading", "over 30 days");
  has("failed", "+0.54% over 30 days");
  has("gaps", "+0.54% over 30 days");
  assert.match(got.failed.explained, /The readings at this wallet's events did not answer/);
});

test("two tokens are drawn large and the rest are said under them", () => {
  has("many", "and 3.032 WETH and 10,902 USDC");
  has("many", "Recovery mode");
});

test("a paused pool is said to be paused", () => {
  has("gaps", "The pool is paused, so nothing can be added or withdrawn until it reopens.");
});

test("a share left leads with what came out and went in", () => {
  assert.match(got.closed.view, /Taken out.*9\.90.*12\.60.*Put in.*10\.20.*11\.90/);
  has("closed", "+1.54% 25 Mar 2026 to 7 Sep 2026");
  lacks("closed", "Worth now");
  has("closedFailed", "— not read");
});

test("a wallet with no BPT and no event is said to have held none", () => {
  has("never", "Never held");
  lacks("never", "Taken out");
});

test("a history cut to its newest moves states no first event, and its sums as the least", () => {
  assert.match(got.cut.view, /First received.*— older than one read returns/);
  lacks("cut", "Its first event was on");
  has("cut", "Its last event was on 7 Sep 2026.");
  assert.match(got.closed.view, /Its first event was on 25 Mar 2026, and its last on 7 Sep 2026\./);
});

test("a wallet with all its BPT staked holds none beside it", () => {
  assert.match(got.allStaked.view, /BPT in the wallet BPT in the wallet\..*? None BPT staked/);
});

test("staked in a gauge: the share counts it and the page says where it is", () => {
  has("allStaked", "It has 30 BPT of that staked in the pool's gauge.");
  assert.match(got.allStaked.view, /BPT staked.*30 BPT in gauge 0xba1a/);
  lacks("allStaked", "holds no BPT");
});

test("sent to another address: the page says how much, where and when", () => {
  assert.match(
    got.sent.view,
    /holds no BPT.* It sent 22\.5 BPT to 0xc0c0\S+ on \d+ \w+ 2026\. BPT another contract holds/,
  );
  assert.match(got.sentTwice.view, /It sent 22\.5 BPT to 2 other addresses, last on \d+ \w+ 2026\./);
  has("sent", "Closed");
  lacks("closed", "It sent");
});

test("moved after the record's last block: what is held is not read, and no 0 is stated", () => {
  for (const state of ["unplaced", "unplacedNew"]) {
    has(state, "this wallet holds is not read yet.");
    has(state, "Rails's record of this wallet's BPT moves ends at block 26,099,990.");
    assert.match(got[state].view, /Worth now, in tokens.*?— not read/);
    assert.match(got[state].view, /BPT held.*?— not read/);
    lacks(state, "holds no BPT");
    lacks(state, "Closed");
    assert.doesNotMatch(got[state].view, /(^|\s)0(\.0+)?( BPT|%)/);
    assert.doesNotMatch(got[state].explained, /holds no BPT/);
    assert.deepEqual(got[state].table, ["The pool"]);
    assert.equal(got[state].chart, false);
  }
  has("unplaced", "22.5 BPT left the wallet after that, staked or sent on");
  has("unplacedNew", "Some of its BPT left the wallet after that");
  // A remove the record does not hold yet is where the BPT went.
  has("removedNew", "This wallet holds no BPT");
  // Part of it left: the rest is stated, with what is missing.
  has("unplacedPart", "This wallet holds 32.4 BPT");
  has("unplacedPart", "20 BPT left the wallet after that");
});

test("a read that failed: the page says it did not answer and draws no figure", () => {
  const page = drawn("scripts/test/balancer-unanswered.render.mjs");
  assert.ok(page.asked);
  assert.match(page.text, /The read of this pool did not answer\. Try again in a minute\./);
  assert.doesNotMatch(page.text, /BPT|%|(^|\s)0(\s|\.|$)/);
});

test("the BPT sent and the BPT not placed have receipts, and the last transfer is linked", () => {
  const [sent] = got.sentTwice.receipts;
  assert.match(sent.summary, /added up over 2 transfers\./);
  assert.match(sent.via, /position index through block 26,099,990/);
  assert.equal(sent.inputs.length, 2);
  assert.ok(sent.inputs[0].label.includes(got.sentTwice.lastTx));
  assert.deepEqual(got.sentTwice.links, [got.sentTwice.lastTx]);
  const [part] = got.unplacedPart.receipts;
  assert.deepEqual(
    part.inputs.map((i) => i.value),
    ["52400000000000000000", "2400000000000000000", "30000000000000000000"],
  );
  assert.equal(got.unplacedNew.receipts.length, 0);
});

test("a cut history never reads as BPT that is not placed", () => {
  for (const state of ["cutShort", "pastCap", "cut"]) {
    assert.equal(got[state].unplaced, null, state);
    has(state, "This wallet holds no BPT");
    lacks(state, "Rails's record of this wallet's BPT moves");
  }
});

test("BPT that left a gauge after the record's last block is not read, and is not a 0", () => {
  has("leftGauge", "this wallet holds is not read yet.");
  has("leftGauge", "22.5 BPT left the wallet after that");
});

const NEWEST = "Rails could not read what this wallet added or removed after block 26,099,990. Try again in a minute.";

test("with the newest adds and removes unread, a wallet with no BPT is not called closed unless its record ends at none", () => {
  for (const state of ["tailLeft", "tailCut", "tailNone"]) {
    has(state, "this wallet holds is not read yet.");
    has(state, NEWEST);
    assert.match(got[state].view, /BPT held.*?— not read/, state);
    for (const words of ["Closed", "Never held", "holds no BPT", "staked or sent on"]) lacks(state, words);
    assert.doesNotMatch(got[state].explained, /holds no BPT/);
    assert.ok(got[state].explained.includes(NEWEST), state);
    assert.deepEqual(got[state].table, ["The pool"]);
    assert.equal(got[state].unplaced, null);
    assert.equal(got[state].chart, false);
  }
  has("tailClosed", "Closed");
  has("tailClosed", NEWEST);
});

test("an open share states what it holds and that its newest adds and removes were not read", () => {
  has("tailOpen", "This wallet holds 52.4 BPT");
  has("tailOpen", NEWEST);
  assert.equal(got.tailOpen.chart, true);
  lacks("tailRead", "could not read");
});
