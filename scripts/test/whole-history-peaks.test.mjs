// A closed position that emptied and was opened again shows its whole
// history's peaks, and each label and receipt says so (wholeHistoryPeaks,
// components/shared/first-view/card-extras.tsx). In a browser
// (dom-harness.mjs), as receipts register only in a mounted page.
import test from "node:test";
import assert from "node:assert/strict";

const SAID = /opened again, so this is the highest over its whole history\.$/;

// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
test("each peak's label and receipt says it is the whole history's; a side never held keeps its label", async (t) => {
  const { bundle, launch, openPage, stylesheet } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("whole-history-peaks.dom.tsx");
    const css = await stylesheet([
      "../components/shared/first-view/*.tsx",
      "../components/shared/asset-amount.tsx",
      "../components/shared/skeleton-card.tsx",
      "../lib/shared/ui-grammar.ts",
    ]);
    const html = `<!doctype html><html><head><style>${css}</style></head><body style="padding: 0 16px"><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    const got = await page.evaluate(() => ({ ...window.probe, receipts: window.probe.receipts() }));
    const whole = "Peak supplied, all time";
    assert.deepEqual(got.labels, [
      [whole, whole],
      ["Peak debt", null],
    ]);
    assert.equal(got.receipts.length, 2);
    for (const said of [...got.receipts, got.total]) assert.match(said, SAID);

    // The words that land keep the height the bars stood at.
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const rows = await page.evaluate(() =>
        ["reading", "reopened", "once"].map((id) => {
          const row = document.querySelector(`#${id} [data-first-view-headlines] > div > div`);
          const summary = document.querySelector(`#${id} [data-first-view-summary]`);
          return [...[...row.children].flatMap((x) => [x.firstElementChild, x]), summary].map(
            (y) => y.getBoundingClientRect().height,
          );
        }),
      );
      const [reading, ...landed] = rows;
      for (const row of landed) assert.deepEqual(row, reading, `${width}px`);
    }
  } finally {
    await browser.close();
  }
});
