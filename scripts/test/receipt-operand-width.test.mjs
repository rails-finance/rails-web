// An operand with a long name leaves its amount room to be read, in a receipt
// on a phone and on a desktop (globals.css, .prov-operands; ui-jobs 1319).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { launch, openPage, stylesheet } from "./dom-harness.mjs";

const rows = [
  ["Deposit now, getCompoundedBoldDeposit(depositor), BOLD", "17763.300000000000123456"],
  ["getCompoundedStableTokenDeposit(id), USDp", "4.173181122162785802"],
  ["first", "21 Sep 2026"],
];

test("a long operand name wraps and its amount keeps a readable width", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const operands = (list) =>
    `<div class="prov-operands">${list
      .map(
        ([label, value]) =>
          `<span class="prov-row-dot"></span><span class="prov-row-label">${label}</span><span class="prov-row-cell"><span class="prov-row-value">${value}</span></span>`,
      )
      .join("")}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${await stylesheet([])}</style></head><body>${[
    364, 368,
  ]
    .map(
      (w) =>
        `<div style="width:${w}px">${operands(rows)}</div><div style="width:${w}px">${operands(rows.slice(2))}</div>`,
    )
    .join("")}</body></html>`;
  const { page } = await openPage(browser, { html });
  const read = await page.evaluate(() =>
    [...document.querySelectorAll(".prov-operands")].map((grid) => {
      const right = grid.getBoundingClientRect().right;
      return [...grid.querySelectorAll(".prov-row-cell")].map((cell) => {
        const label = cell.previousElementSibling.getBoundingClientRect();
        const box = cell.getBoundingClientRect();
        return {
          lines: Math.round(cell.offsetHeight / 18.75),
          room: Math.round(box.width),
          fits: box.right <= right + 1 && label.right <= box.left,
          label: Math.round(label.width),
        };
      });
    }),
  );
  for (const cell of read.flat()) assert.ok(cell.fits && cell.lines <= 2 && cell.room >= 140, JSON.stringify(cell));
  // A short name alone takes its own width.
  assert.ok(read[1][0].label < 60, JSON.stringify(read[1]));
});
