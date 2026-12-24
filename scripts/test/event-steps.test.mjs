// The scrubber's two steps (components/shared/event-steps.tsx): a click steps,
// Alt or a held touch goes to the end, and the end dims its button.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("event-steps.dom.tsx"),
  stylesheet(["../components/shared/event-steps.tsx"]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };
const BACK = '[data-flow-step="back"]';
const ON = '[data-flow-step="on"]';
const open = (o) => openPage(browser, { html: shell(css), js, ...o });
const did = (page) => page.evaluate(() => window.did);
const icons = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-flow-step] svg")].map((s) => /skip/.test(s.getAttribute("class"))),
  );

test("a click steps, and with Alt it goes to the end", opts, async () => {
  const { ctx, page } = await open();
  await page.locator(BACK).click();
  await page.locator(ON).click();
  await page.locator(ON).click({ modifiers: ["Alt"] });
  await page.locator(BACK).click({ modifiers: ["Alt"] });
  assert.deepEqual(await did(page), ["back", "on", "end", "start"]);
  await ctx.close();
});

test("the icons say what a click does while Alt is down, and let go with it or the window", opts, async () => {
  const { ctx, page } = await open();
  assert.deepEqual(await icons(page), [false, false]);
  await page.keyboard.down("Alt");
  assert.deepEqual(await icons(page), [true, true]);
  await page.keyboard.up("Alt");
  assert.deepEqual(await icons(page), [false, false]);
  await page.keyboard.down("Alt");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  assert.deepEqual(await icons(page), [false, false]);
  await ctx.close();
});

test("Enter steps and Alt+Enter goes to the end, once however long it is held", opts, async () => {
  const { ctx, page } = await open();
  await page.locator(BACK).focus();
  await page.keyboard.press("Enter");
  await page.locator(ON).focus();
  await page.keyboard.down("Alt");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.keyboard.up("Alt");
  assert.deepEqual(await did(page), ["back", "end"]);
  // The button at its end keeps the focus and does nothing more.
  assert.equal(await page.locator(ON).getAttribute("aria-disabled"), "true");
  assert.ok(await page.evaluate(() => document.activeElement.matches('[data-flow-step="on"]')));
  await page.keyboard.press("Enter");
  assert.deepEqual(await did(page), ["back", "end"]);
  await ctx.close();
});

test(
  "a held touch goes to the end and its release does not step; a tap steps; a moved one does neither",
  opts,
  async () => {
    const { ctx, page } = await open({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const cdp = await ctx.newCDPSession(page);
    const box = await page.locator(BACK).boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const touch = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [p] : [] });
    await touch("touchStart", at);
    await page.waitForTimeout(100);
    await touch("touchEnd");
    await page.waitForTimeout(100);
    assert.deepEqual(await did(page), ["back"]);
    await touch("touchStart", at);
    await page.waitForTimeout(200);
    await touch("touchMove", { x: at.x, y: at.y + 60 });
    await page.waitForTimeout(500);
    await touch("touchEnd");
    assert.deepEqual(await did(page), ["back"]);
    await touch("touchStart", at);
    await page.waitForTimeout(700);
    assert.deepEqual(await did(page), ["back", "start"]);
    assert.deepEqual(await icons(page), [true, false]);
    await touch("touchEnd");
    await page.waitForTimeout(400);
    assert.deepEqual(await did(page), ["back", "start"]);
    assert.deepEqual(await icons(page), [false, false]);
    await ctx.close();
  },
);

test("each button names its shortcut, and has 44 px to press apart from the other's", opts, async () => {
  const { ctx, page } = await open();
  assert.match(
    await page.locator(BACK).getAttribute("aria-label"),
    /^Previous event\. (Alt|Option)-click: the opening$/,
  );
  assert.equal(await page.locator(ON).getAttribute("title"), await page.locator(ON).getAttribute("aria-label"));
  const seats = await page.evaluate(() =>
    [...document.querySelectorAll("[data-flow-step]")].map((b) => {
      const r = b.getBoundingClientRect();
      const s = getComputedStyle(b, "::after");
      return { w: parseFloat(s.width), h: parseFloat(s.height), x: r.x, right: r.right };
    }),
  );
  for (const s of seats) assert.ok(s.w >= 44 && s.h >= 44, JSON.stringify(s));
  assert.ok(seats[1].x - seats[0].right >= 16, JSON.stringify(seats));
  await ctx.close();
});

test("where no step goes further but the end does, the button is dimmed until Alt is down", opts, async () => {
  const { ctx, page } = await open();
  await page.goto("about:blank");
  await page.goto("http://dom.test/#far");
  const dim = () => page.locator(BACK).evaluate((b) => b.classList.contains("opacity-40"));
  assert.equal(await page.locator(BACK).getAttribute("aria-disabled"), null);
  assert.equal(await dim(), true);
  assert.match(await page.locator(BACK).getAttribute("aria-label"), /^Previous event \(none loaded\)\. /);
  await page.locator(BACK).click();
  assert.deepEqual(await did(page), []);
  await page.keyboard.down("Alt");
  assert.equal(await dim(), false);
  await page.locator(BACK).click();
  await page.keyboard.up("Alt");
  assert.deepEqual(await did(page), ["start"]);
  await ctx.close();
});

test("a touch the browser takes over goes nowhere", opts, async () => {
  const { ctx, page } = await open({ hasTouch: true });
  const cdp = await ctx.newCDPSession(page);
  const box = await page.locator(BACK).boundingBox();
  const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", [{ x: box.x + 10, y: box.y + 10 }]);
  await page.waitForTimeout(100);
  await touch("touchCancel", []);
  await page.waitForTimeout(600);
  assert.deepEqual(await did(page), []);
  await ctx.close();
});
