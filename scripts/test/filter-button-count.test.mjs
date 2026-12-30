// lib/shared/timeline-folder-filter.ts, `countsPassing`: on a long history the
// filters' button counts from the history's counts by kind and assets, and
// says how many events the timeline then keeps (rails-ops ui-jobs 1333).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { countsPassing } = await import("../../lib/shared/timeline-folder-filter.ts");
const { countsOfEvents, placeOfEvents } = await import("../../lib/shared/place-of-events.ts");
const { eventPassesAxes } = await import("../../hooks/useTimelineEvents.ts");

/** A SparkLend event of `reserveSymbol`, or one that names no asset, as a
 *  change of category does. */
const event = (n, eventType, reserveSymbol, collateralSymbol) => ({
  id: `e${n}`,
  timestamp: n * 100,
  actionType: eventType,
  context: { protocol: "spark", data: { eventType, reserveSymbol, collateralSymbol } },
});
const LIFE = [
  event(1, "supply", "WETH"),
  event(2, "emode"),
  event(3, "borrow", "DAI"),
  event(4, "supply", "USDC"),
  event(5, "emode"),
  event(6, "liquidation", "DAI", "WETH"),
];
const HIDES = {
  nothing: [[], []],
  "one asset": [[], ["USDC"]],
  "one of a liquidation's two": [[], ["DAI"]],
  "every asset": [[], ["WETH", "DAI", "USDC"]],
  "a kind and an asset": [["borrow"], ["WETH"]],
  "the kind that names no asset": [["emode"], ["USDC"]],
};

for (const [name, [kinds, assets]] of Object.entries(HIDES))
  for (const dates of [null, [200, 450]])
    test(`hiding ${name}${dates ? ", within dates" : ""}: the button counts what the timeline keeps`, () => {
      const view = { hiddenActions: new Set(kinds), hiddenAssets: new Set(assets) };
      const button = countsPassing(countsOfEvents(LIFE, dates), view, dates != null);
      const inDates = (e) => !dates || (e.timestamp >= dates[0] && e.timestamp <= dates[1]);
      const kept = LIFE.filter(
        (e) =>
          inDates(e) && eventPassesAxes(e, { ...view, hiddenCounterparties: new Set(), hiddenVersions: new Set() }),
      );
      assert.equal(button, kept.length);
      // The same filter once applied, read by place.
      const filter = { hideActions: kinds, hideAssets: assets, dates };
      assert.equal(button, placeOfEvents(LIFE, { at: 1000, older: 10, newer: 0 }, filter).matching);
    });

test("the made-up history has events that name no asset", () => {
  assert.deepEqual(
    countsOfEvents(LIFE, null)
      .filter((c) => c.assets.length === 0)
      .map((c) => c.count),
    [2],
  );
});
