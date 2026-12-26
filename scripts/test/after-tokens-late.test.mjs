// An event chosen before the page's flows are in is stated once they are.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("after-tokens.dom.tsx") : null;
test.after(() => browser?.close());

test(
  "Morpho: the position after an event follows the chart's unit in",
  { skip: browser ? false : "Chromium did not start" },
  async () => {
    const { ctx, page } = await openPage(browser, { html: shell(""), js });
    await page.evaluate(() => window.t.mount());
    assert.equal(await page.evaluate(() => window.t.status()), null);
    await page.evaluate(() => window.t.arrive());
    assert.equal(await page.evaluate(() => window.t.status()), "ready");
    await ctx.close();
  },
);
