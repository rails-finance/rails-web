// On a phone a Pendle market's maturity stays inside its card, the date and
// "matured 1188 days ago" each on one line (ui-jobs 1346). From 640px they
// share a line. Skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

const read = () =>
  [...document.querySelectorAll("[data-pendle-roster-row]")].map((row) => {
    const cell = row.querySelector("[data-col=maturity]");
    const range = document.createRange();
    range.selectNodeContents(cell);
    const edge = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
    const [date, words] = [...cell.querySelectorAll(":scope span.font-semibold, :scope span.text-rb-500")].slice(-2);
    return {
      text: cell.innerText.replace(/\s+/g, " "),
      past: Math.round(range.getBoundingClientRect().right - edge),
      // The words alone: a receipt's box round them starts a pixel or two off their line.
      lines: [date, words].map((e) => {
        const tops = new Set();
        const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          const r = document.createRange();
          r.selectNodeContents(texts.currentNode);
          for (const b of r.getClientRects()) tops.add(Math.round(b.top));
        }
        return tops.size;
      }),
      stacked: words.getBoundingClientRect().top >= date.getBoundingClientRect().bottom - 2,
    };
  });

test("a matured market's maturity stays inside its card", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([
    stylesheet(["../components/shared", "../components/protocol/pendle"]),
    bundle("pendle-roster-phone.dom.tsx"),
  ]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root" style="padding:16px"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForFunction(() => document.querySelectorAll("[data-pendle-roster-row]").length === 2);
    const rows = await page.evaluate(read);
    if (process.env.TABLE_SHOTS) await page.screenshot({ path: `${process.env.TABLE_SHOTS}/pendle-${width}.png` });
    assert.match(rows.map((r) => r.text).join(" "), /matured 1188 days ago/);
    for (const r of rows) {
      assert.ok(r.past <= 0, `${width}: "${r.text}" ends ${r.past}px past its card`);
      assert.deepEqual(r.lines, [1, 1], `${width}: "${r.text}" breaks inside a line`);
      if (width === 1280) assert.equal(r.stacked, false, `${width}: "${r.text}" on one line`);
      else if (/matured/.test(r.text)) assert.equal(r.stacked, true, `${width}: "${r.text}" stands on two lines`);
    }
  }
});
