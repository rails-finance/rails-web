// A Pendle position's overview where a read is missing: what was not read is
// named, and never drawn as nothing held. The states are drawn in
// scripts/test/pendle-first-view.render.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { positionClosed } from "../../lib/pendle/rules.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/pendle-first-view.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const has = (state, words) => assert.ok(got[state].includes(words), `${state} lacks "${words}": ${got[state]}`);
const lacks = (state, words) => assert.ok(!got[state].includes(words), `${state} has "${words}"`);

test("a balance that was not read is no balance of nothing", () => {
  has("unread", "This wallet holds no YT or LP in stETH-24JUN2027");
  has("unread", "Its PT balance was not read.");
  lacks("unread", "no PT");
  lacks("unread", "left to claim");
  has("unreadToClaim", "with yield or rewards left to claim. Its PT balance was not read.");
  has("allUnread", "This wallet has a position in stETH-24JUN2027");
  has("allUnread", "Its PT, YT and LP balances were not read.");
});

test("a position with an unread balance is not closed", () => {
  const p = (pt, sy = "0") => ({
    balances: { pt, yt: "0", lp: "0" },
    ytInterest: { sy, asset: sy },
    rewards: { yt: [], lp: [] },
  });
  assert.equal(positionClosed(p("0")), true);
  assert.equal(positionClosed(p("0", null)), false);
  assert.equal(positionClosed(p(null)), false);
  assert.equal(positionClosed(p("0", "1")), false);
  // Yield stays claimable once the YT is sold, so an unread one keeps it open.
  has("closedInterestUnread", "This wallet holds no PT, YT or LP in");
  has("closedInterestUnread", "Its unclaimed yield was not read.");
  assert.match(
    got.closedInterestUnread,
    /or its rate\. not read Maturity.*fee on YT yield\. not read Unclaimed rewards/,
  );
  lacks("closedInterestUnread", "Closed");
  lacks("closedInterestUnread", "no yield");
});

test("totals that were not worked out are not read, on a position left", () => {
  assert.match(got.closedFlowsUnread, /not in it\. not read Paid in.*not in it\. not read Status/);
});

test("an amount whose decimals were not read says so, and is no 0", () => {
  assert.match(got.noDecimals, /rates now\. not read Effective/);
  has("noDecimals", "This wallet holds PT, YT and 2.76 LP in");
  lacks("noDecimals", "–");
  assert.match(got.closedNoDecimals, /^.*not in it\. not read Paid in.*not in it\. not read Status/);
});

test("a position left before its market ends says when that is", () => {
  has("closedEarly", "Closed Last router event 9 Nov 2026");
  has("closedEarly", "The market matures on 28 Dec 2027.");
  has("closed", "The market matured on 26 Nov 2026.");
});
