// Escape closes what is open one at a time, the last opened first: a receipt,
// "Timeline settings" and a position in full (use-escape-close.ts,
// filter-sheet.tsx). The inspector stays on until none is left. A saved page, in Chromium and
// WebKit. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";
import { withTypeStripping } from "../lib/strip-types.mjs";

withTypeStripping(import.meta.url);
const { SAVED_PAGES } = await import("./saved-pages.mjs");

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
after(() => Promise.all([chromium?.close(), webkit?.close()]));
const some = chromium ?? webkit;
const [FAMILY, NAME] = ["fx", 1];
const js = some ? await bundle(`${FAMILY}-export.dom.tsx`) : null;
const html = some ? shell(await stylesheet(["../components", "../app", "../lib"])) : null;

const MORE = "[data-standing-more] button";
const SETTINGS = 'button[aria-label="Timeline settings"]';
const stands = (page) =>
  page.evaluate(
    ([more, settings]) => ({
      receipt: document.querySelector(".prov-inspect-pop") != null,
      full: document.querySelector(more)?.getAttribute("aria-expanded") === "true",
      settings: document.querySelector("[data-filter-sheet]") != null,
      on: document.activeElement?.matches(more)
        ? "full"
        : document.activeElement?.matches(settings)
          ? "settings"
          : null,
    }),
    [MORE, SETTINGS],
  );

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : `${name} did not start` };
  const open = async (inspector = false) => {
    const { ctx, page } = await openPage(browser, {
      ...{ html, js, viewport: { width: 1280, height: 950 } },
      local: inspector ? { "rails-prov-inspector": "1" } : {},
    });
    page.setDefaultTimeout(8000);
    await page.evaluate((x) => window.probe.mount(x), await SAVED_PAGES[FAMILY].served(NAME));
    await page.locator(MORE).first().waitFor();
    const escape = async () => {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      return stands(page);
    };
    return { page, escape, done: () => ctx.close() };
  };

  test(`${name}: settings opened over the position in full close first, and then the position`, opts, async () => {
    const { page, escape, done } = await open();
    await page.locator(MORE).first().click();
    await page.locator(SETTINGS).first().click();
    await page.locator("[data-filter-sheet]").waitFor();
    assert.deepEqual(await escape(), { receipt: false, full: true, settings: false, on: "settings" });
    assert.deepEqual(await escape(), { receipt: false, full: false, settings: false, on: "full" });
    await done();
  });

  test(
    `${name}: the position opened after the settings closes first, and the next Escape closes them`,
    opts,
    async () => {
      const { page, escape, done } = await open();
      await page.locator(SETTINGS).first().click();
      await page.locator("[data-filter-sheet]").waitFor();
      await page.locator(MORE).first().focus();
      await page.keyboard.press("Enter");
      assert.equal((await stands(page)).full, true);
      assert.deepEqual(await escape(), { receipt: false, full: false, settings: true, on: "full" });
      assert.deepEqual(await escape(), { receipt: false, full: false, settings: false, on: "settings" });
      await done();
    },
  );

  // A press on a figure outside the settings closes them, so the receipt is
  // opened from the keyboard.
  const receipt = async (page) => {
    await page.locator("[data-prov-pickable]:visible").first().focus();
    await page.keyboard.press("Enter");
    await page.locator(".prov-inspect-pop").waitFor();
  };
  const armed = (page) => page.locator("[data-prov-pickable]").count();

  test(
    `${name}: the settings, the position and a receipt close in turn, back to the settings' button`,
    opts,
    async () => {
      const { page, escape, done } = await open(true);
      await page.locator(SETTINGS).first().click();
      await page.locator("[data-filter-sheet]").waitFor();
      await page.locator(MORE).first().focus();
      await page.keyboard.press("Enter");
      await receipt(page);
      assert.deepEqual(await escape(), { receipt: false, full: true, settings: true, on: null });
      assert.deepEqual(await escape(), { receipt: false, full: false, settings: true, on: "full" });
      assert.deepEqual(await escape(), { receipt: false, full: false, settings: false, on: "settings" });
      assert.ok((await armed(page)) > 0, "the inspector is still on");
      await escape();
      assert.equal(await armed(page), 0, "with nothing open, Escape turns the inspector off");
      await done();
    },
  );

  test(
    `${name}: the position, the settings and a receipt close in turn, back to the position's button`,
    opts,
    async () => {
      const { page, escape, done } = await open(true);
      await page.locator(MORE).first().click();
      await page.locator(SETTINGS).first().click();
      await page.locator("[data-filter-sheet]").waitFor();
      await receipt(page);
      assert.deepEqual(await escape(), { receipt: false, full: true, settings: true, on: null });
      assert.deepEqual(await escape(), { receipt: false, full: true, settings: false, on: "settings" });
      assert.deepEqual(await escape(), { receipt: false, full: false, settings: false, on: "full" });
      assert.ok((await armed(page)) > 0, "the inspector is still on");
      await done();
    },
  );

  test(`${name}: with the inspector on, Escape closes a bar's popover and leaves the inspector on`, opts, async () => {
    const { page, escape, done } = await open(true);
    const bar = page.locator("[data-flow-seg]").first();
    const shown = page.locator("[data-flow-panel]");
    await bar.waitFor({ state: "attached" });
    // By a click event, so nothing over the bar is in its way.
    await bar.dispatchEvent("click");
    await shown.waitFor();
    await escape();
    assert.equal(await shown.count(), 0, "it is closed");
    assert.ok((await armed(page)) > 0, "the inspector is still on");
    await escape();
    assert.equal(await armed(page), 0, "with nothing open, Escape turns the inspector off");
    await done();
  });
}
