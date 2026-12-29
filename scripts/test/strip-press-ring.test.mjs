// What only the compiled styles show of the timeline's quieter parts (ui-jobs 1271): the strip draws its focus
// ring once a key is used and not for a press (`data-pressed`, components/shared/lifetime-flows-combined.tsx), and
// each note after the first in a gap has a divider (app/globals.css, `data-note-item`). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("folder-window.dom.tsx"),
  stylesheet(["../components/**/*.tsx", "../app/**/*.tsx", "../lib/**/*.tsx"]),
]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";

test("a press on the strip draws no ring, and the next key does", { skip }, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width: 1440, height: 900 } });
  await page.evaluate(() => window.t.mount(3, false));
  const strip = page.locator("[data-flow-strip]:visible").first();
  await strip.waitFor();
  const ring = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return { on: el.matches("[data-flow-strip]"), ring: / 2px(,|$)/.test(getComputedStyle(el).boxShadow) };
    });
  // Once the page has settled: a page still being laid out moves the strip from under the press.
  await page.locator("[data-position-page]:not([data-page-wait])").waitFor();
  await strip.click();
  assert.deepEqual(await ring(), { on: true, ring: false });
  await page.keyboard.press("ArrowLeft");
  assert.deepEqual(await ring(), { on: true, ring: true });
  await ctx.close();
});

test("beside the pane each note after a gap's first has a divider", { skip }, async () => {
  for (const width of [1440, 390]) {
    const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width, height: 900 } });
    const lines = await page.evaluate(() => {
      const item = '<div data-note-item="market"><div class="spine-row spine-seg pane-row">x</div></div>';
      document.getElementById("root").innerHTML =
        `<div data-pane-list><div data-filters-results><div><div data-note-gap>${item.repeat(3)}</div></div></div></div>`;
      return [...document.querySelectorAll("[data-note-item]")].map((e) => getComputedStyle(e, "::before").content);
    });
    assert.deepEqual(lines, ["none", '""', '""'], `${width}`);
    await ctx.close();
  }
});
