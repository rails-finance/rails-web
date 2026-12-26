// On a phone the count in the docked strip gives way to the buttons before it, on
// two lines at most, and the strip keeps one row (components/shared/timeline-toolbar.tsx).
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

// `says`: the words shown; the rest of the line is read out.
const CASES = {
  "MakerDAO's words": {
    count: 14,
    chart: true,
    detail: ": 13 transactions and 1 liquidation",
    says: "14 events: 13 transactions and 1 liquidation",
  },
  "MakerDAO's words on a long life": { detail: ": 1,013 transactions and 12 liquidations", says: "1,200 events" },
  "Alchemix's words": { detail: " in 1,011 transactions", says: "1,200 events in 1,011 transactions" },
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
        const line = count.parentElement.getBoundingClientRect();
        const row = document.querySelector("[data-pill-row]").getBoundingClientRect();
        const first = document.querySelector("[data-pill-row] button");
        const f = first.getBoundingClientRect();
        const seen = Math.min(f.right, row.right);
        return {
          words: count.querySelector("[data-short]")?.dataset.short ?? count.textContent,
          whole: count.textContent,
          cut: [...count.querySelectorAll("*")].some((e) => e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 2),
          line: { left: line.left, right: line.right, top: line.top, height: line.height },
          row: { right: row.right, top: row.top, bottom: row.bottom },
          first: { left: f.left, right: seen },
          hit: first.contains(document.elementFromPoint(f.left + 40, (f.top + f.bottom) / 2)),
        };
      });
      const said = JSON.stringify(got);
      assert.ok(got.line.left >= got.first.right, `the count is over the first button: ${said}`);
      assert.ok(got.line.left >= got.row.right - 12, `the count is over the pills: ${said}`);
      assert.ok(got.hit, `the first button is covered: ${said}`);
      assert.ok(got.line.height <= 41, `more than two lines: ${said}`);
      assert.ok(got.line.top >= got.row.top - 8 && got.line.top < got.row.bottom, `under the buttons: ${said}`);
      assert.equal(got.words, how.says);
      if (how.detail) assert.ok(got.whole.endsWith(how.detail), `the whole line is not read out: ${said}`);
      assert.ok(!got.cut, `cut short: ${said}`);
      assert.ok(got.line.right <= width - 15, `past the page's edge: ${said}`);
      if (process.env.SHOT)
        await page.screenshot({ path: `${process.env.SHOT}/cs-${width}-${name.replace(/\W+/g, "-")}.png` });
      await ctx.close();
    });
