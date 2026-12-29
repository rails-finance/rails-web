// A phone's count on the Filters button stands whole over the button's corner: the
// row that scrolls sideways has room for it, and for a focus ring, and is no taller
// for it (ui-jobs 1323). Skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("filter-count.dom.tsx"),
  stylesheet([
    "../components/shared/timeline-*.tsx",
    "../components/shared/filter-*.tsx",
    "../components/shared/filter-bar/*.tsx",
    "../lib/shared/ui-grammar.ts",
    "../scripts/test/filter-count.dom.tsx",
  ]),
]);
after(() => browser?.close());

for (const width of [320, 390, 639])
  test(`the count is not cut at ${width}px`, { skip: browser ? false : "Chromium did not start" }, async () => {
    const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width, height: 800 } });
    for (const name of ["one line", "two lines", "timeline"]) {
      const at = page.locator(`[data-case="${name}"]`);
      await at.locator("[data-filter-sheet-count]").waitFor({ timeout: 5000 });
      const seen = await at.evaluate((el) => {
        const box = (e) => e.getBoundingClientRect();
        const row = el.querySelector("[data-pill-row]");
        const [count, button, strip, held] = [
          el.querySelector("[data-filter-sheet-count]"),
          el.querySelector("[data-filter-sheet-open]"),
          row,
          row.parentElement,
        ].map(box);
        return {
          over: button.top - count.top,
          above: count.top - strip.top,
          right: strip.right - count.right,
          below: strip.bottom - button.bottom,
          taller: held.height - button.height,
          lower: button.top - box(el).top,
        };
      });
      assert.ok(seen.over > 0, `${name}: the count stands over the button's top edge`);
      assert.ok(seen.above >= 0 && seen.right >= 0, `${name}: the row cuts the count, ${JSON.stringify(seen)}`);
      assert.ok(seen.below >= 2, `${name}: the row cuts a focus ring`);
      assert.equal(seen.taller, 0, `${name}: the row is as tall as its button`);
      assert.equal(seen.lower, 0, `${name}: the button starts where the bar does`);
    }
    await ctx.close();
  });
