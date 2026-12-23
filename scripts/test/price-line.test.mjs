// The overview's info bar is one height before its prices land and after
// (components/shared/latest-prices.tsx), so the timeline under it holds still:
// a bar while they are read, the button once the read has ended without them.
// The button overhangs its line and covers nothing beside it, on a phone's
// wrapped rows too.
// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

const measure = () => {
  const foot = document.querySelector("[data-first-view-foot]");
  const button = foot.querySelector("button[aria-haspopup]")?.getBoundingClientRect();
  // The block and each price the button's box covers, past a rounding.
  const covered = [...foot.querySelectorAll(".tabular-nums, [data-latest-price]")].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!button || el.closest("button")) return false;
    const across = Math.min(r.right, button.right) - Math.max(r.left, button.left);
    const down = Math.min(r.bottom, button.bottom) - Math.max(r.top, button.top);
    return across > 0.5 && down > 0.5;
  });
  return {
    height: foot.getBoundingClientRect().height,
    below: document.getElementById("below").getBoundingClientRect().top,
    pending: foot.querySelectorAll("[data-first-view-pending]").length,
    button: foot.querySelectorAll("button[aria-haspopup]").length,
    prices: foot.querySelectorAll("[data-latest-price]").length,
    covered: covered.map((el) => el.textContent),
  };
};

test("the info bar keeps its height when the prices land", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("price-line.dom.tsx")]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  const states = await page.evaluate(() => window.probe.states);
  for (const width of [280, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const block of [24_000_000, null]) {
      const seen = {};
      for (const s of states) {
        await page.evaluate(([s, b]) => window.probe.render(s, b), [s, block]);
        // The icons are refused here: each shows its name, on two lines, until
        // its letter takes its place.
        await page.waitForFunction(() => !document.querySelector("[data-first-view-foot] img"));
        seen[s] = await page.evaluate(measure);
      }
      const where = `at ${width}px, ${block ? "with" : "without"} a block`;
      const before = seen.pending;
      assert.equal(before.height, 28, `one text line in the bar's padding, ${where}`);
      // A phone's second line of prices is the row wrapping, not the control.
      for (const s of states.filter((s) => width > 390 || !["three", "five"].includes(s))) {
        assert.equal(seen[s].height, before.height, `the bar's height, ${s}, ${where}`);
        assert.equal(seen[s].below, before.below, `what stands under the overview, ${s}, ${where}`);
      }
      for (const s of states) assert.deepEqual(seen[s].covered, [], `what the button covers, ${s}, ${where}`);
      const drawn = Object.fromEntries(states.map((s) => [s, [seen[s].pending, seen[s].button, seen[s].prices]]));
      assert.deepEqual(drawn, {
        pending: [1, 0, 0],
        one: [0, 0, 1],
        two: [0, 0, 2],
        three: [0, 0, 3],
        five: [0, 1, 3],
        none: [0, 1, 0],
        named: [0, 0, 2],
        reason: [0, 1, 1],
        closed: [0, 1, 1],
      });
    }
  }
});
