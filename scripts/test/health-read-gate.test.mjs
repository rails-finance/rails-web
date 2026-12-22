// The health view's block reads wait until the price chart can be seen
// (lib/shared/health-read-gate.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { healthReadsWanted } from "../../lib/shared/health-read-gate.ts";

const DAY = 86_400;
const twoDays = [10 * DAY + 5, 12 * DAY + 7];
const priced = { dailyPrices: { "0xweth": [[10, 3000]] } };

test("closed panel, a life over several days with prices: no reads", () => {
  assert.equal(healthReadsWanted({ chartsShown: false, eventTimes: twoDays, timeline: priced }), false);
});

test("charts open: reads", () => {
  assert.equal(healthReadsWanted({ chartsShown: true, eventTimes: twoDays, timeline: priced }), true);
});

test("a page that does not defer reads at once", () => {
  assert.equal(healthReadsWanted({ chartsShown: undefined, eventTimes: twoDays, timeline: null }), true);
});

test("one-day life: the price chart shows without the toggle, so it reads", () => {
  const oneDay = [10 * DAY + 5, 10 * DAY + 900];
  assert.equal(healthReadsWanted({ chartsShown: false, eventTimes: oneDay, timeline: priced }), true);
});

test("a chart standing alone reads", () => {
  assert.equal(
    healthReadsWanted({ chartsShown: false, eventTimes: twoDays, timeline: { ...priced, chartAlone: true } }),
    true,
  );
});

test("no asset prices: the health line is the only price, so it reads", () => {
  assert.equal(healthReadsWanted({ chartsShown: false, eventTimes: twoDays, timeline: { dailyPrices: {} } }), true);
  assert.equal(
    healthReadsWanted({ chartsShown: false, eventTimes: twoDays, timeline: { dailyPrices: { "0xweth": [] } } }),
    true,
  );
  assert.equal(healthReadsWanted({ chartsShown: false, eventTimes: twoDays, timeline: {} }), true);
});

test("closed, before the timeline lands: no reads", () => {
  assert.equal(healthReadsWanted({ chartsShown: false, eventTimes: twoDays, timeline: null }), false);
});
