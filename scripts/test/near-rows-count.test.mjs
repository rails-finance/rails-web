// A list that draws only the rows near the window states how many are drawn, so
// a census knows it has not seen the list (components/shared/near-rows.tsx).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("near-rows.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

test(
  "the count is of the rows drawn, wherever the page stands, and of all of them once all are drawn",
  opts,
  async () => {
    const { ctx, page } = await openPage(browser, { html: shell(""), js });
    const read = () =>
      page.evaluate(() => [
        Number(document.getElementById("list").getAttribute("data-timeline-rows-drawn")),
        document.querySelectorAll("[data-event-number]").length,
      ]);
    await page.waitForTimeout(300);
    const [top, drawnTop] = await read();
    assert.ok(top > 0 && top < 100, `${top}`);
    assert.equal(top, drawnTop);
    await page.evaluate(() => scrollTo(0, 9000));
    await page.waitForTimeout(500);
    const [mid, drawnMid] = await read();
    assert.ok(mid < 100, `${mid}`);
    assert.equal(mid, drawnMid);
    await page.getByRole("button").click();
    await page.waitForTimeout(100);
    assert.deepEqual(await read(), [300, 300]);
    await ctx.close();
  },
);
