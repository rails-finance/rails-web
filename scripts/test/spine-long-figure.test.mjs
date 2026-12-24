// A figure too long for its flank on a timeline row (app/globals.css): at every
// width the amount is whole, on one line and in view, clear of the menu rail,
// and a figure on the right ends before the row's word. The figures are the
// longest the families that print a token's name draw (Maple, Compound V2,
// Moonwell, PWN, Pendle), and amounts alone.
// The first figure is short: what the page scrolls with it is not a figure's.
// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

// From 768px the menu rail covers the page's first 56px and the rows start at 80.
const WIDTHS = [320, 360, 390, 639, 640, 767, 768, 1024, 1279, 1280, 1320, 1360, 1440];
const FIGURES = [
  ["1", "WETH"],
  ["470.8K", "syrupUSDC"],
  ["484.40", "syrupUSDC"],
  ["1,234,567.89", "USDC"],
  ["999,999.99", "PT-srUSDe-25JUN2026"],
  ["0.0000483", undefined],
  ["<0.000001", undefined],
];

const measure = () => {
  const boxes = [];
  const text = document.createTreeWalker(document.querySelector(".spine-pill-grid"), NodeFilter.SHOW_TEXT);
  for (let n = text.nextNode(); n; n = text.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width) boxes.push({ text: n.data, left: r.left, right: r.right, lines: range.getClientRects().length });
  }
  return {
    boxes,
    word: document.getElementById("word").getBoundingClientRect().left,
    line: document.querySelector(".spine-junction").getBoundingClientRect().left,
    wide: document.documentElement.scrollWidth - innerWidth,
  };
};

test("a long figure is whole, in view and clear of the word", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("spine-long-figure.dom.tsx")]);
  const page = `#page{padding:0 16px}@media (min-width:768px){#page{padding:0 24px 0 80px}}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}\nbody{margin:0}${page}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page: tab } = await openPage(browser, { html, js, viewport: { width: 1440, height: 900 } });
  const faults = [];
  for (const pane of [false, true])
    for (const width of WIDTHS) {
      await tab.setViewportSize({ width, height: 900 });
      const edge = width >= 768 ? 56 : 0;
      const lines = new Set();
      let plain;
      for (const [display, unit] of FIGURES)
        for (const direction of ["left", "right"]) {
          await tab.evaluate((r) => window.row([r.token], r.pane), {
            pane,
            token: { symbol: "WETH", direction, value: 1, display, unit },
          });
          const { boxes, word, line, wide } = await tab.evaluate(measure);
          const where = `${display} ${unit ?? ""} on the ${direction} at ${width}px${pane ? ", beside a pane" : ""}`;
          const fault = (what) => faults.push(`${what}: ${where}`);
          const amount = boxes.find((b) => b.text === display);
          assert.ok(amount, `the amount is drawn, ${where}`);
          if (amount.lines !== 1) fault("the amount breaks");
          for (const b of boxes) {
            if (b.left < edge) fault(`"${b.text}" starts ${Math.round(edge - b.left)}px out of view`);
            if (b.right > width) fault(`"${b.text}" ends ${Math.round(b.right - width)}px out of view`);
            // Below 640px, with no pane, the word stands under the drawing.
            if ((pane || width >= 640) && b.right > word - 3)
              fault(`"${b.text}" ends ${Math.round(b.right - word)}px into the word`);
          }
          plain ??= wide;
          if (wide > plain) fault("the page scrolls sideways");
          lines.add(line);
        }
      if (lines.size !== 1) faults.push(`the line moves at ${width}px${pane ? ", beside a pane" : ""}: ${[...lines]}`);
    }
  assert.deepEqual(faults, []);
});
