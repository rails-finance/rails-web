// A route's pop-up open on one transaction's map (ui-jobs 954): the route
// rises above the sheet as a drawn copy, and every hook a verifier reads
// stays once, on the drawing under the sheet. In Chromium through
// dom-harness.mjs; skipped where Chromium cannot start.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage } from "./dom-harness.mjs";

const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
const HOOKS = [
  "data-rail-track-head",
  "data-rail-bridge",
  "data-rail-route",
  "data-rail-lane",
  "data-rail-station",
  "data-rail-pill",
  "data-rail-holder-face",
];

test("a headed route's pop-up open under the sheet: the route rises, each hook stays once", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    const route = "surplus:wsteth";
    const headed = await page.locator(`[data-rail-route="${route}"] [data-rail-track-head]`).count();
    assert.ok(headed > 0, "Collateral surplus carries a head");
    const before = Object.fromEntries(
      await Promise.all(HOOKS.map(async (k) => [k, await page.locator(`[${k}]`).count()])),
    );
    await page
      .locator(`[data-rail-route="${route}"] path[style*="cursor"], [data-rail-track-control="${route}"]`)
      .first()
      .dispatchEvent("click");
    await page.waitForSelector(`[data-rail-popup="route:${route}"]`);
    assert.equal(
      (await page.locator(`[data-rail-over] [data-rail-over-route="${route}"]`).count()) > 0,
      true,
      "the route rises",
    );
    // The pop-up adds its card's O13 key; nothing above the sheet carries one.
    assert.equal(
      await page.locator("[data-rail-over] [data-anatomy]").count(),
      0,
      "data-anatomy: none above the sheet",
    );
    for (const k of HOOKS) {
      assert.equal(await page.locator(`[data-rail-over] [${k}]`).count(), 0, `${k}: none above the sheet`);
      assert.equal(await page.locator(`[${k}]`).count(), before[k], `${k}: as many as with the pop-up shut`);
    }
  } finally {
    await browser.close();
  }
});

test("a raised pill's press switches the open pop-up to its route, and Escape returns focus to its stretch", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const { page } = await openPage(browser, { html, js: await bundle("rail-map-popup.dom.tsx") });
    await page.waitForSelector("[data-rail-sheet]");
    // Route A's pop-up open.
    await page.locator('[data-rail-track-control="surplus:wsteth"]').first().dispatchEvent("click");
    await page.waitForSelector('[data-rail-popup="route:surplus:wsteth"]');
    // A press on B's pill above the sheet lands on its press area under it.
    const b = "earn:wsteth";
    const box = await page.locator(`[data-rail-over-pill="${b}"] rect`).last().boundingBox();
    assert.ok(box, "B's pill above the sheet");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector(`[data-rail-popup="route:${b}"]`);
    assert.equal(await page.locator('[data-rail-popup="route:surplus:wsteth"]').count(), 0, "A's pop-up gave way");
    // Escape: focus returns to B's stretch, which takes the keyboard.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-rail-popup]"));
    await page.waitForFunction((id) => document.activeElement?.getAttribute("data-rail-track-control") === id, b);
  } finally {
    await browser.close();
  }
});
