// A timeline row's word from 640px keeps clear of the row's date, whatever its
// length (ui-jobs 1115): it wraps where the line is short. Lido's saved history
// is drawn (lido-history.dom.tsx) with a long word in a row's head. A head of two
// clauses takes the line under the word at the row's whole width (ui-jobs 1309). Skipped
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
  for (const width of [640, 768, 1023]) {
    await page.setViewportSize({ width, height: 900 });
    const [date, head, row] = await page.evaluate(() => {
      const word = document.querySelector("[data-t1-head]:has([data-t1-word])");
      const head = word.nextElementSibling;
      head.innerHTML = '<span data-head-clause="">Trove 963000…0003</span><span data-head-clause="">at 0.70%</span>';
      return [
        word.closest(".evt-row").querySelector("[data-spine-wide-stamp] > *"),
        head,
        word.closest(".spine-t1"),
      ].map((e) => {
        const r = e.getBoundingClientRect();
        return { top: r.top, right: r.right, bottom: r.bottom };
      });
    });
    assert.ok(head.top >= date.bottom, `the clauses start under the date at ${width}px`);
    assert.ok(Math.abs(head.right - row.right) <= 1, `the clauses have the row's width at ${width}px`);
  }
});
