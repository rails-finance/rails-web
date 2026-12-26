// On a phone the count in the docked strip gives way to the settings' button before
// it and the date's after it, on two lines at most, in their row (components/shared/timeline-toolbar.tsx).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("count-strip.dom.tsx"),
  stylesheet([
    "../components/shared/timeline-*.tsx",
    "../components/shared/filter-*.tsx",
    "../components/shared/filter-bar/*.tsx",
    "../components/shared/pill*.tsx",
    "../components/shared/event-pane.tsx",
    "../components/shared/section-*.tsx",
    "../components/shared/lifetime-flows-*.tsx",
    "../lib/shared/ui-grammar.ts",
    "../scripts/test/count-strip.dom.tsx",
  ]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

// `says`: the words shown; the rest of the line is read out. `hidden`: a whole
// history at rest, whose line is read out alone.
const CASES = {
  "MakerDAO's words": {
    count: 14,
    chart: true,
    detail: ": 13 transactions and 1 liquidation",
    hidden: true,
  },
  "MakerDAO's words on a long life": { detail: ": 1,013 transactions and 12 liquidations", hidden: true },
  "Alchemix's words": { detail: " in 1,011 transactions", hidden: true },
  "a part of a history held": { part: true, says: "3,400 events" },
  "a filter set": { set: true, says: "12 of 1,200 events" },
  "a filter set on a loaded span": { set: true, loaded: true, says: "Showing 12 events" },
};
for (const width of [390, 320])
  for (const [name, how] of Object.entries(CASES))
    test(`${width}px, ${name}: the count is clear of the buttons`, opts, async () => {
      const { ctx, page } = await openPage(browser, {
        html: shell(css),
        js: `window.how = ${JSON.stringify(how)};\n${js}`,
        viewport: { width, height: 800 },
        hasTouch: true,
      });
      await page.locator("[data-timeline-total]").waitFor();
      await page.waitForTimeout(200);
      const got = await page.evaluate(() => {
        const count = document.querySelector("[data-timeline-total]");
        const seen = count.parentElement.getBoundingClientRect().height > 2;
        const line = (seen ? count : count.parentElement).getBoundingClientRect();
        const first = document.querySelector("[data-filter-sheet-open]");
        const f = first.getBoundingClientRect();
        // Every button drawn over the list: the date's, the pills', Reset.
        const buttons = [...document.querySelectorAll("[data-filters-keep] button")].map((b) => {
          const { left, right, top, bottom } = b.getBoundingClientRect();
          return {
            name: b.getAttribute("aria-label") ?? b.textContent,
            left,
            right,
            top,
            bottom,
            hit: b.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)),
            covered: seen && line.left < right && line.right > left && line.top < bottom && line.bottom > top,
          };
        });
        return {
          words: count.querySelector("[data-short]")?.dataset.short ?? count.textContent,
          whole: count.textContent,
          cut: [...count.querySelectorAll("*")].some((e) => e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 2),
          line: { left: line.left, right: line.right, top: line.top, height: line.height },
          first: {
            left: f.left,
            right: f.right,
            top: f.top,
            bottom: f.bottom,
            whole: first.scrollWidth <= first.clientWidth,
          },
          buttons,
        };
      });
      const said = JSON.stringify(got);
      assert.ok(got.first.whole && got.first.left >= 0, `the settings' button is cut: ${said}`);
      assert.ok(got.buttons.length >= (how.chart ? 1 : 2), `a button is missing: ${said}`);
      for (const b of got.buttons) assert.ok(b.hit && !b.covered, `"${b.name}" is covered: ${said}`);
      if (how.hidden) {
        assert.ok(got.line.height <= 1, `a whole history's count is drawn at rest: ${said}`);
        assert.ok(got.whole.endsWith(how.detail), `the whole line is not read out: ${said}`);
        await ctx.close();
        return;
      }
      assert.ok(got.line.left >= got.first.right, `the count is over the settings' button: ${said}`);
      assert.ok(got.line.height <= 41, `more than two lines: ${said}`);
      assert.ok(got.line.top >= got.first.top - 8 && got.line.top < got.first.bottom, `under the buttons: ${said}`);
      assert.equal(got.words, how.says);
      if (how.detail) assert.ok(got.whole.endsWith(how.detail), `the whole line is not read out: ${said}`);
      assert.ok(!got.cut, `cut short: ${said}`);
      assert.ok(got.line.right <= width - 15, `past the page's edge: ${said}`);
      if (process.env.SHOT)
        await page.screenshot({ path: `${process.env.SHOT}/cs-${width}-${name.replace(/\W+/g, "-")}.png` });
      await ctx.close();
    });
