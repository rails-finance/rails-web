// An event chosen before the page's flows are in is stated once they are.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("after-tokens.dom.tsx") : null;
test.after(() => browser?.close());

test(
  "Morpho, Fluid, Alchemix, Lido Lend, f(x) and LlamaLend: the position after an event follows the chart's unit in",
  { skip: browser ? false : "Chromium did not start" },
  async () => {
    const { ctx, page } = await openPage(browser, { html: shell(""), js });
    await page.evaluate(() => window.t.mount());
    assert.deepEqual(await page.evaluate(() => window.t.status()), [null, null, null, null, null, null]);
    await page.evaluate(() => window.t.arrive());
    assert.deepEqual(await page.evaluate(() => window.t.status()), [
      "ready",
      "ready",
      "ready",
      "ready",
      "ready",
      "none",
    ]);
    await ctx.close();
  },
);
