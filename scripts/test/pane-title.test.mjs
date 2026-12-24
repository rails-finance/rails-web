// The panel names the group its row stands for by its count and what it holds,
// or by its shape, whether or not the row draws its word as a pill (components/shared/timeline-run-card.tsx).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("pane-title.dom.tsx")]);
after(() => browser?.close());

test("a group has its name over the panel", { skip: browser ? false : "no Chromium to launch" }, async () => {
  let words = ["16 redemptions"];
  for (let i = 0; i < words.length; i++) {
    const { page } = await openPage(browser, { html: shell(""), js });
    words = await page.evaluate(() => window.t.words);
    await page.evaluate((w) => window.t.mount(w), words[i]);
    await page.waitForSelector("[data-pane-card]");
    await page.evaluate(() => window.t.select());
    await page.waitForFunction(() => window.t.title() !== "", null, { timeout: 3000 }).catch(() => {});
    assert.equal(await page.evaluate(() => window.t.title()), words[i]);
    await page.close();
  }
  assert.equal(words.length, 4);
});
