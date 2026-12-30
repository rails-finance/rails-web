// A Uniswap position's overview: what leads on an open and on a closed one,
// and a figure with no price or no reading named as that. The states are drawn
// in scripts/test/uniswap-first-view.render.mjs.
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
      "scripts/test/uniswap-first-view.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const has = (state, words) => assert.ok(got[state].includes(words), `${state} lacks "${words}": ${got[state]}`);
const lacks = (state, words) => assert.ok(!got[state].includes(words), `${state} has "${words}"`);

test("an open position leads with its worth and the fees to collect", () => {
  assert.match(got.open, /Worth now.*Uncollected fees.*Range.*In range/);
  has("open", "2,899 to 4,201 USDC per WETH");
  has("open", "The pool's price is inside its range");
  lacks("open", "Closed");
});

test("out of range, it holds one token and says it earns nothing", () => {
  has("out", "Out of range");
  has("out", "so it holds only USDC and earns no fees until the price comes back");
});

test("a figure that could not be worked out carries its reason beside it", () => {
  assert.match(got.hook, /Swap fees, 30 days.*— liquidity changed inside the 30 days/);
});

test("a closed position with an unpriced event totals its tokens and no value", () => {
  assert.match(
    got.closed,
    /Taken out.*in tokens\. .*and 2\.287 WETH\. Not valued in USDC: an event has no price within 7 days\./,
  );
  assert.match(got.closed, /Put in.*each event at the pool's price then\. .*8\.557 WETH and 12,324 USDC/);
  has("closed", "Status");
  lacks("closed", "Worth now");
  lacks("closed", "In range");
});

test("a burned position is closed on the day of its burn, and its wallet is the last holder (ui-jobs 1230)", () => {
  assert.match(got.burned, /Status.*Closed.*Burned 25 Dec 2026/);
  has("burned", "Its NFT was burned on 25 Dec 2026.");
  // Nothing is owed after a burn, so no fees stand to collect.
  for (const word of ["Last event", "Uncollected"]) lacks("burned", word);
  assert.equal(got.burnedHeading.trim(), "Last held by");
  lacks("closed", "burned");
  assert.equal(got.closedHeading, null);
});

test("a burned V3 position reads as a V4 one does (ui-jobs 1321)", () => {
  assert.match(got.burnedV3, /Status.*Closed.*Burned 10 Nov 2026/);
  has("burnedV3", "Its NFT was burned on 10 Nov 2026.");
  for (const word of ["Last event", "Worth now", "In range", "Uncollected"]) lacks("burnedV3", word);
  // The sample is the closed one's history, so its totals are the closed one's.
  const totals = (s) => got[s].match(/Put in.*?USDC/)[0];
  assert.equal(totals("burnedV3"), totals("closed"));
  assert.equal(got.burnedV3Heading.trim(), "Last held by");
});

test("a closed position's total says which fees it leaves out", () => {
  assert.match(got.closedFeesUnknown, /Taken out.*USDC, short by the fees of 1 event/);
});

const TAIL = /Rails could not read this position's events after block [\d,]+\. Try again in a minute\./;

const THROUGH =
  /Through \d+ \w+ 20\d\d, block [\d,]+\.? Rails could not read this position's events after that block, so these totals leave out any since\./;

test("with the newest events not read, the page says from which block, and against deposits is not read", () => {
  for (const s of ["tailOpen", "tailHook", "tailOpenCollectUnread"]) {
    assert.match(got[s], TAIL, s);
    assert.match(got[s], /Against deposits.*?— not read/, s);
    assert.match(got[s], /Worth now.*[\d,.]+ USDC Uncollected fees/, s);
  }
  assert.match(got.tailExplained, THROUGH);
  assert.match(got.tailOpenCollectExplained, THROUGH);
  assert.match(got.tailExplained, /Put in [\d,.]+ WETH/);
  for (const s of ["open", "closed", "hook"]) assert.doesNotMatch(got[s], TAIL, s);
});

test("a closed position's totals say once where they end, whatever the events that were read add up to", () => {
  for (const s of ["tailClosed", "tailClosedShort", "tailCollectUnread"]) {
    const marks = got[s].match(/Through [^.]*block/g) ?? [];
    // The words, and the tip's name for a screen reader.
    assert.equal(new Set(marks).size, 1, s);
    assert.match(got[s], /Taken out.*[\d,.]+ (WETH|USDC).*Through \d+ \w+ 20\d\d, block [\d,]+.*Put in/, s);
    assert.match(got[s], /Put in.*8\.557 WETH and 12,324 USDC/, s);
    assert.match(got[s], /so these totals leave out any since/, s);
    assert.doesNotMatch(got[s], TAIL, s);
    lacks(s, "last event was");
    lacks(s, "Last event");
  }
  assert.match(got.tailClosedExplained, THROUGH);
  assert.match(got.tailClosedExplained, /Put in 8\.557 WETH and 12,324 USDC/);
  lacks("closed", "Through ");
});
