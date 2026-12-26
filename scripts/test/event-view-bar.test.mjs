// A phone browser's bar covers the foot of the window: the event view's steps
// stand above it, in both states of the bar (components/shared/event-view.tsx).
// No desktop engine draws that bar, so the test gives the page the visible height
// a phone reports. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, webkit, js, css] = await Promise.all([
  launch(),
  launch("webkit"),
  bundle("event-view-history.dom.tsx"),
  stylesheet(["../components/shared/event-view.tsx"]),
]);
after(() => Promise.all([browser?.close(), webkit?.close()]));

const [WINDOW, BAR] = [735, 39];
for (const [name, engine] of [
  ["Chromium", browser],
  ["WebKit", webkit],
])
  test(`${name}: the steps end above the bar, and follow it`, { skip: engine ? false : `no ${name}` }, async () => {
    const { ctx, page } = await openPage(engine, {
      html: shell(css),
      js: `const seen = Object.assign(new EventTarget(), { height: ${WINDOW - BAR}, offsetTop: 0, scale: 1 });
Object.defineProperty(window, "visualViewport", { value: seen, configurable: true });
window.see = (how) => (Object.assign(seen, how), seen.dispatchEvent(new Event("resize")));
${js}`,
      viewport: { width: 393, height: WINDOW },
    });
    await page.evaluate(() => window.t.set(true));
    await page.waitForSelector('[data-event-view="open"]');
    await page.waitForTimeout(400);
    // Where the room under the steps starts, and where the view's ground ends.
    const at = () =>
      page.evaluate(() => {
        const steps = document.querySelector("[data-event-view-steps]");
        const foot = parseFloat(getComputedStyle(steps).paddingBottom);
        return [steps.getBoundingClientRect().bottom - foot, document.querySelector("[data-event-view]").offsetHeight];
      });
    assert.deepEqual(await at(), [WINDOW - BAR - 12, WINDOW], "the bar whole");
    await page.evaluate((height) => window.see({ height }), WINDOW);
    assert.deepEqual(await at(), [WINDOW - 12, WINDOW], "the bar out of the way");
    await page.evaluate((height) => window.see({ height }), WINDOW - BAR);
    assert.deepEqual(await at(), [WINDOW - BAR - 12, WINDOW], "the bar back");
    await page.evaluate(() => window.see({ height: 300, scale: 2 }));
    assert.deepEqual(await at(), [WINDOW - BAR - 12, WINDOW], "pinched in, nothing moves");
    await ctx.close();
  });
