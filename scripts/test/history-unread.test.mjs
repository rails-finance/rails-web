// A link to an event the page does not hold. Where the history was not read,
// no page says the event is not among its events: an empty list draws the
// index notice alone, and a list with rows from another read says the event
// could not be read. Where the history was read, the sentence stands.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("history-unread.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

async function land(shared, rows, unread) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  await page.evaluate(([s, r, u]) => window.t.mount(s, r, u), [shared, rows, unread]);
  await page.waitForSelector("[data-index-down], [data-pinned-read-failed], [data-event-not-found]", {
    state: "attached",
  });
  await page.waitForTimeout(200);
  const said = await page.evaluate(() => ({
    index: document.querySelectorAll("[data-index-down]").length,
    unread: document.querySelectorAll("[data-pinned-read-failed]").length,
    missing: document.querySelectorAll("[data-event-not-found]").length,
    sentence: document.body.textContent.includes("among the events Rails has served"),
  }));
  return { ctx, page, said };
}

for (const shared of [true, false]) {
  const where = shared ? "the shared position page" : "a timeline outside it";
  test(`${where}: a history not read, with no row, draws the index notice alone`, opts, async () => {
    const { ctx, page, said } = await land(shared, 0, true);
    assert.deepEqual(said, { index: 1, unread: 0, missing: 0, sentence: false });
    await page.locator("[data-index-down] button").dispatchEvent("click");
    assert.equal(await page.evaluate(() => window.retries), 1);
    await ctx.close();
  });
  test(`${where}: a history not read, with rows from another read, says the event was not read`, opts, async () => {
    const { ctx, said } = await land(shared, 2, true);
    assert.deepEqual(said, { index: 0, unread: 1, missing: 0, sentence: false });
    await ctx.close();
  });
  test(`${where}: a history read without the event says so`, opts, async () => {
    const { ctx, said } = await land(shared, 2, false);
    assert.deepEqual(said, { index: 0, unread: 0, missing: 1, sentence: true });
    await ctx.close();
  });
}
