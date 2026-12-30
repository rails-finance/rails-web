// The interest rate in a timeline's row on a phone (ui-jobs 1316), over a
// Liquity V2 Trove: with the inspector on a tap on it opens its receipt and a
// tap beside it opens the event; with it off both open the event. A drag that
// starts on it scrolls the page.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";
import { SAVED_PAGES } from "./saved-pages.mjs";

const [chromium, webkit] = await Promise.all([launch(), launch("webkit")]);
test.after(() => Promise.all([chromium?.close(), webkit?.close()]));
const some = chromium || webkit;
const css = some ? await stylesheet(["../components", "../app", "../lib"]) : "";
const js = some ? await bundle("liquity-v2-export.dom.tsx") : "";
const saved = await SAVED_PAGES["liquity-v2"].served("sample");
const html = shell(css).replace("<head>", '<head><meta name="viewport" content="width=device-width">');
const RECEIPT = ".prov-inspect-pop";
const VIEW = '[data-event-view="open"]';

/** The page, and the box of the first rate a row draws. */
async function open(browser, inspector) {
  const { ctx, page } = await openPage(browser, {
    ...{ html, js, viewport: { width: 390, height: 844 }, hasTouch: true },
    local: inspector ? { "rails-prov-inspector": "1" } : {},
  });
  page.setDefaultTimeout(10_000);
  await page.evaluate((x) => window.probe.mount(x), saved);
  const rate = page.locator("[data-spine-rate] .prov-locate-box:visible").first();
  await rate.waitFor();
  await page.waitForTimeout(1200);
  await rate.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(500);
  const box = await rate.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, x: r.left + r.width / 2, y: r.top + r.height / 2, foot: r.bottom };
  });
  return { ctx, page, box };
}
const shown = async (page) => {
  await page.waitForTimeout(900);
  return { receipt: await page.locator(RECEIPT).count(), event: await page.locator(VIEW).count() };
};

for (const [engine, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : `${engine} did not start` };
  for (const [inspector, on, want] of [
    [true, "the rate", { receipt: 1, event: 0 }],
    [true, "just under the rate", { receipt: 0, event: 1 }],
    [true, "just left of the rate", { receipt: 0, event: 1 }],
    [false, "the rate", { receipt: 0, event: 1 }],
  ])
    test(`${engine}, inspector ${inspector ? "on" : "off"}: a tap on ${on}`, opts, async () => {
      const { ctx, page, box } = await open(browser, inspector);
      const at = {
        "the rate": [box.x, box.y],
        "just under the rate": [box.x, box.foot + 3],
        "just left of the rate": [box.left - 3, box.y],
      }[on];
      await page.touchscreen.tap(...at);
      assert.deepEqual(await shown(page), want);
      await ctx.close();
    });
}

test("Chromium: a drag that starts on the rate scrolls the page", { skip: !chromium }, async () => {
  const { ctx, page, box } = await open(chromium, true);
  const was = await page.evaluate(() => scrollY);
  const cdp = await ctx.newCDPSession(page);
  const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  // Toward the page's end, or its start where the row is near the end.
  const room = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
  const way = room > 200 ? -1 : 1;
  await send("touchStart", [{ x: box.x, y: box.y }]);
  for (let d = 10; d <= 200; d += 10) await send("touchMove", [{ x: box.x, y: box.y + way * d }]);
  await send("touchEnd", []);
  assert.deepEqual(await shown(page), { receipt: 0, event: 0 });
  const moved = (await page.evaluate(() => scrollY)) - was;
  assert.ok(Math.abs(moved) > 100, `${moved}px`);
  await ctx.close();
});
