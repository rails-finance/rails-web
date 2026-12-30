// A figure that swaps to its change (change-swap-value.tsx) opens its receipt
// with the inspector on, and Escape closes it (ui-jobs 1316): over a Liquity V1
// Trove's saved page, an event picked in its timeline. Off, Enter swaps it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";
import { SAVED_PAGES } from "./saved-pages.mjs";

const [chromium, webkit] = await Promise.all([launch(), launch("webkit")]);
test.after(() => Promise.all([chromium?.close(), webkit?.close()]));
const some = chromium || webkit;
const css = some ? await stylesheet(["../components", "../app", "../lib"]) : "";
const js = some ? await bundle("liquity-v1-export.dom.tsx") : "";
const saved = await SAVED_PAGES["liquity-v1"].served("sample");
const RECEIPT = ".prov-inspect-pop";

/** The page with the first event that has figures to swap picked. */
async function open(browser, inspector) {
  const { ctx, page } = await openPage(browser, {
    ...{ html: shell(css), js, viewport: { width: 1440, height: 950 } },
    local: inspector ? { "rails-prov-inspector": "1" } : {},
  });
  page.setDefaultTimeout(10_000);
  await page.evaluate((x) => window.probe.mount(x), saved);
  const rows = page.locator("[data-pane-card]:visible");
  await rows.first().waitFor();
  await page
    .locator('[role="tab"]:visible', { hasText: /^Figures$/ })
    .first()
    .click();
  const swaps = page.locator("button[data-swap-value]:visible");
  for (let i = 0; i < (await rows.count()) && !(await swaps.count()); i++) {
    await rows.nth(i).click({ position: { x: 300, y: 20 } });
    await page.waitForTimeout(600);
  }
  return { ctx, page, swaps };
}

for (const [engine, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : `${engine} did not start` };
  test(
    `${engine}, inspector on: Escape closes the receipt of a figure that swaps, and leaves the inspector on`,
    opts,
    async () => {
      const { ctx, page, swaps } = await open(browser, true);
      const n = await swaps.count();
      assert.ok(n > 0, "no figure swaps");
      for (let i = 0; i < n; i++) {
        await swaps.nth(i).locator("[data-prov-pickable]").click();
        await page.locator(RECEIPT).waitFor();
        await page.keyboard.press("Escape");
        await page
          .locator(RECEIPT)
          .waitFor({ state: "detached", timeout: 1500 })
          .catch(() => assert.fail(`figure ${i} keeps its receipt`));
        assert.equal(await swaps.nth(i).locator("[data-prov-pickable]").count(), 1);
      }
      await ctx.close();
    },
  );

  test(`${engine}, inspector off: Enter swaps the figure and leaves the event open`, opts, async () => {
    const { ctx, page, swaps } = await open(browser, false);
    const picked = () => page.locator("[data-pane-selected]").first().getAttribute("data-pane-card");
    const [was, event] = [await swaps.first().getAttribute("data-swap-value"), await picked()];
    await swaps.first().focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    assert.notEqual(await swaps.first().getAttribute("data-swap-value"), was);
    assert.equal(await picked(), event);
    await ctx.close();
  });
}
