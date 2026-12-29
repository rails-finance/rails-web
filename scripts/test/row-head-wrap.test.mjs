// A timeline row's word from 640px keeps clear of the row's date, whatever its
// length (ui-jobs 1115): it wraps where the line is short. Lido's saved history
// is drawn (lido-history.dom.tsx) with a long word in a row's head. Skipped
// without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

test("a row's long word wraps before the row's date", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components"]), bundle("lido-history.dom.tsx")]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}\nbody{margin:0;padding:0 16px;font-family:Helvetica,sans-serif}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 640, height: 900 } });
  await page.locator("[data-t1-word]").first().waitFor();
  for (const width of [640, 680, 740, 900, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const [word, date] = await page.evaluate(() => {
      const row = document.querySelector("[data-t1-word]").closest(".evt-row");
      const text = row.querySelector("[data-t1-word]");
      text.textContent = "Ended delegation";
      const range = document.createRange();
      range.selectNodeContents(text);
      return [range, row.querySelector("[data-spine-wide-stamp] > *")].map((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left, right: r.right };
      });
    });
    assert.ok(date.right > date.left, `the date is drawn at ${width}px`);
    assert.ok(
      word.right <= date.left,
      `the word ends at ${word.right}, the date starts at ${date.left}, at ${width}px`,
    );
  }
});
