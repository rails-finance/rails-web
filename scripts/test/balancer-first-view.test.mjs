// A Balancer V3 pool share's overview: what leads on an open and on a closed
// one, and a figure with no reading named as that. The states are drawn in
// scripts/test/balancer-first-view.render.mjs.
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
      "scripts/test/balancer-first-view.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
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
