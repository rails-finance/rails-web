// What a press near "Learn more" answers (ui-jobs 1316): with the inspector on,
// a figure on the line above or below opens its receipt, and the words still
// open their panel; with it off the words keep a finger's 44px.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit] = await Promise.all([launch(), launch("webkit")]);
test.after(() => Promise.all([chromium?.close(), webkit?.close()]));
const some = chromium || webkit;
const css = some ? await stylesheet(["../components", "../app", "../lib"]) : "";
const js = some ? await bundle("learn-more-reach.dom.tsx") : "";
const html = shell(css).replace("<head>", '<head><meta name="viewport" content="width=device-width">');
const RECEIPT = ".prov-inspect-pop";
const PANEL = '[role="dialog"][aria-label="Past the liquidation line"]';

for (const [engine, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : `${engine} did not start` };
  const open = async (inspector) => {
    const { ctx, page } = await openPage(browser, {
      ...{ html, js, viewport: { width: 390, height: 844 }, hasTouch: true },
      local: inspector ? { "rails-prov-inspector": "1" } : {},
    });
    page.setDefaultTimeout(5_000);
    if (inspector) await page.locator("[data-prov-pickable]").first().waitFor();
    return { ctx, page };
  };
  const middle = (at) =>
    at.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    });

  test(`${engine}, inspector on: a tap on the figure over or under the words opens its receipt`, opts, async () => {
    const { ctx, page } = await open(true);
    for (const height of [18, 20, 26]) {
      for (const at of ["above", "below"]) {
        await page.touchscreen.tap(...(await middle(page.locator(`[data-at="${at} ${height}"]`))));
        await page
          .locator(RECEIPT)
          .waitFor()
          .catch(() => assert.fail(`the figure ${at}, ${height}px lines`));
        assert.equal(await page.locator(PANEL).count(), 0);
        await page.keyboard.press("Escape");
        await page.locator(RECEIPT).waitFor({ state: "detached" });
      }
      const words = page.locator(`[data-lines="${height}"] [data-learn-more-words]`);
      await page.touchscreen.tap(...(await middle(words)));
      await page.locator(PANEL).waitFor();
      await page.keyboard.press("Escape");
      await page.locator(PANEL).waitFor({ state: "detached" });
    }
    await ctx.close();
  });

  test(`${engine}, inspector off: the words answer 11px over and under them`, opts, async () => {
    const { ctx, page } = await open(false);
    const words = page.locator('[data-lines="20"] [data-learn-more-words]');
    const reached = await words.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.top - 11, r.bottom + 11].map((y) => document.elementFromPoint(r.left + r.width / 2, y) === el);
    });
    assert.deepEqual(reached, [true, true]);
    await ctx.close();
  });
}
