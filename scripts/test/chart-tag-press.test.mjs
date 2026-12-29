// A figure's tag on the chart's scale (ui-jobs 1316): with the inspector on, a
// press anywhere on it opens its receipt and leaves the cursor where it was; a
// drag from it moves the cursor as one from the plot does, and opens nothing.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";
import { SAVED_PAGES } from "./saved-pages.mjs";

const [chromium, webkit] = await Promise.all([launch(), launch("webkit")]);
test.after(() => Promise.all([chromium?.close(), webkit?.close()]));
const some = chromium || webkit;
const css = some ? await stylesheet(["../components", "../app", "../lib"]) : "";
// Fluid's chart has the two sides' tags. The price's and the liquidation
// price's are on a Liquity V2 Trove's saved page
// (scripts/fixtures/liquity-v2-trove-page/sample.json), under Risk and limits,
// below a heading whose toggle draws the level.
const FAMILIES = ["fluid", "liquity-v2"];
const js = {};
const saved = {};
for (const f of some ? FAMILIES : [])
  [js[f], saved[f]] = await Promise.all([bundle(`${f}-export.dom.tsx`), SAVED_PAGES[f].served("sample")]);
const html = shell(css).replace("<head>", '<head><meta name="viewport" content="width=device-width">');
const TAGS = "[data-flow-scale-label] [data-prov-pickable]:visible";
const RECEIPT = ".prov-inspect-pop";

async function open(browser, viewport, hasTouch, family = "fluid") {
  const { ctx, page } = await openPage(browser, {
    ...{ html, js: js[family], viewport, hasTouch },
    local: { "rails-prov-inspector": "1" },
  });
  page.setDefaultTimeout(10_000);
  await page.evaluate((x) => window.probe.mount(x), saved[family]);
  if (viewport.width < 640) {
    // The event's row opens the view.
    await page.locator("[data-row-control]:visible").first().tap();
    await page.locator('[data-event-view="open"]').waitFor();
  }
  if (family === "liquity-v2")
    await page
      .locator('[role="tab"]:visible', { hasText: /^Risk and limits$/ })
      .first()
      .click();
  await page.locator(TAGS).first().waitFor({ state: "visible" });
  await page
    .locator(TAGS)
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1200);
  return { ctx, page };
}
/** The tag's painted box, the cursor's day, and whether a drag here scrubs. */
const read = (page, i = 0) =>
  page
    .locator(TAGS)
    .nth(i)
    .evaluate((el) => {
      const r = el.parentElement.getBoundingClientRect();
      return {
        box: [r.left, r.top, r.width, r.height],
        day: Number(el.closest("[data-flow-lw-cursor-day]").getAttribute("data-flow-lw-cursor-day")),
        scrubs: el.closest("[data-flow-strip], [data-flow-strip-apart]").classList.contains("touch-none"),
      };
    });
const receipts = (page) => page.locator(RECEIPT).count();

for (const [engine, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : `${engine} did not start` };
  for (const [how, viewport, touch] of [
    ["a tap, in a phone's event view", { width: 390, height: 844 }, true],
    ["a click, on a desktop", { width: 1440, height: 950 }, false],
  ])
    test(`${engine}, ${how}: a press anywhere on a tag opens its receipt, the cursor left alone`, opts, async () => {
      const { ctx, page } = await open(browser, viewport, touch);
      assert.equal(await page.locator(TAGS).count(), 2);
      for (const i of [0, 1])
        for (const [x, y] of [
          [0.5, 0.5],
          [0.5, 0.06],
          [0.5, 0.94],
          [0.04, 0.5],
          [0.96, 0.5],
        ]) {
          const was = await read(page, i);
          const [left, top, w, h] = was.box;
          const at = [left + w * x, top + h * y];
          await (touch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
          await page
            .locator(RECEIPT)
            .waitFor({ timeout: 1500 })
            .catch(() => assert.fail(`tag ${i} at ${x}, ${y}`));
          await page.keyboard.press("Escape");
          await page.locator(RECEIPT).waitFor({ state: "detached" });
          assert.equal((await read(page, i)).day, was.day);
        }
      await ctx.close();
    });

  test(
    `${engine}: a press anywhere on the price's or the liquidation price's tag opens its receipt`,
    opts,
    async () => {
      const { ctx, page } = await open(browser, DESKTOP, false, "liquity-v2");
      for (const tag of ["price", "level"]) {
        const at = page.locator(`[data-flow-scale-label="${tag}"] [data-prov-pickable]:visible`).first();
        await at.waitFor();
        for (const y of [0.06, 0.5, 0.94]) {
          const box = await at.evaluate((el) => {
            const r = el.parentElement.getBoundingClientRect();
            return [r.left, r.top, r.width, r.height];
          });
          await page.mouse.click(box[0] + box[2] / 2, box[1] + box[3] * y);
          await page
            .locator(RECEIPT)
            .waitFor({ timeout: 1500 })
            .catch(() => assert.fail(`${tag} at ${y}`));
          await page.keyboard.press("Escape");
          await page.locator(RECEIPT).waitFor({ state: "detached" });
        }
      }
      await ctx.close();
    },
  );

  test(
    `${engine}: a drag straight up from a tag and back opens nothing; Enter after a click opens it again`,
    opts,
    async () => {
      const { ctx, page } = await open(browser, DESKTOP, false);
      const [x, y] = middle((await read(page)).box);
      for (const end of [100, 0]) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let d = 10; d <= 100; d += 10) await page.mouse.move(x, y - d);
        await page.mouse.move(x, y - end);
        await page.mouse.up();
        await page.waitForTimeout(300);
        assert.equal(await receipts(page), 0, `let go ${end}px up`);
      }
      await page.mouse.click(x, y);
      await page.locator(RECEIPT).waitFor({ timeout: 1500 });
      await page.keyboard.press("Escape");
      await page.locator(RECEIPT).waitFor({ state: "detached" });
      await page.keyboard.press("Enter");
      await page.locator(RECEIPT).waitFor({ timeout: 1500 });
      await ctx.close();
    },
  );

  test(`${engine}: a drag from a tag moves the cursor and opens nothing; the next click opens it`, opts, async () => {
    const { ctx, page } = await open(browser, { width: 1440, height: 950 }, false);
    const was = await read(page);
    assert.equal(was.scrubs, true, "this chart scrubs");
    const [x, y] = [was.box[0] + was.box[2] / 2, was.box[1] + was.box[3] / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let d = 10; d <= 200; d += 10) await page.mouse.move(x - d, y);
    const mid = await read(page);
    assert.ok(mid.day < was.day, `${was.day} to ${mid.day}`);
    // Let go over the tag it began on.
    await page.mouse.move(x, y);
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.equal(await receipts(page), 0, "a drag opens no receipt");
    assert.equal(await page.evaluate(() => String(getSelection())), "", "and selects no text");
    const rest = await read(page);
    await page.mouse.move(x - 150, y);
    assert.equal((await read(page)).day, rest.day, "let go, the cursor stays");
    const [l, t, w, h] = rest.box;
    // A click whose hand moves a few pixels is a click.
    await page.mouse.move(l + w / 2, t + h / 2);
    await page.mouse.down();
    await page.mouse.move(l + w / 2 - 4, t + h / 2);
    await page.mouse.up();
    await page.locator(RECEIPT).waitFor({ timeout: 1500 });
    await ctx.close();
  });
}

/** A finger down at `from`, moved by each step, and lifted. */
async function swipe(ctx, page, [x, y], steps) {
  const cdp = await ctx.newCDPSession(page);
  const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", [{ x, y }]);
  for (const [dx, dy] of steps) await send("touchMove", [{ x: x + dx, y: y + dy }]);
  await send("touchEnd", []);
  await page.waitForTimeout(500);
}
const line = (dx, dy, n = 20) => Array.from({ length: n }, (_, i) => [(dx * (i + 1)) / n, (dy * (i + 1)) / n]);
const middle = ([left, top, w, h]) => [left + w / 2, top + h / 2];
const DESKTOP = { width: 1440, height: 950 };

for (const [by, steps, opens] of [
  ["a wobble of a few pixels is a tap, and opens the receipt", line(-4, 0, 1), 1],
  ["a drag moves the cursor, and opens nothing", line(-200, 0), 0],
])
  test(`Chromium, a finger on a tag: ${by}`, { skip: !chromium }, async () => {
    const { ctx, page } = await open(chromium, DESKTOP, true);
    const was = await read(page);
    await swipe(ctx, page, middle(was.box), steps);
    assert.equal((await read(page)).day < was.day, !opens);
    assert.equal(await receipts(page), opens);
    await ctx.close();
  });

test(
  "Chromium: a finger's swipe up from a tag in the event view scrolls it, and opens nothing",
  { skip: !chromium },
  async () => {
    const { ctx, page } = await open(chromium, { width: 390, height: 600 }, true);
    const at = () => page.locator("[data-event-view-scroll]").evaluate((el) => el.scrollTop);
    await page.locator("[data-event-view-scroll]").evaluate((el) => (el.scrollTop = 0));
    const [was, tag] = [await at(), await read(page)];
    await swipe(ctx, page, middle(tag.box), line(0, -120));
    assert.ok((await at()) > was + 50, `${was} to ${await at()}`);
    assert.equal(await receipts(page), 0);
    assert.equal((await read(page)).day, tag.day);
    await ctx.close();
  },
);

test(
  "Chromium: after a finger's drag from a tag, the next tap on the heading is the heading's",
  { skip: !chromium },
  async () => {
    const { ctx, page } = await open(chromium, DESKTOP, true, "liquity-v2");
    const toggle = page.locator("[data-flow-level-toggle]:visible").first();
    const was = await toggle.getAttribute("data-flow-level-toggle");
    await swipe(ctx, page, middle((await read(page)).box), line(-200, 0));
    await page.touchscreen.tap(
      ...middle(await toggle.evaluate((el) => ((r) => [r.left, r.top, r.width, r.height])(el.getBoundingClientRect()))),
    );
    await page.waitForTimeout(300);
    assert.notEqual(await toggle.getAttribute("data-flow-level-toggle"), was);
    await ctx.close();
  },
);
