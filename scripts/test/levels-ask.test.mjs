// Where no asset has a price, the Chart tab holds the button that asks for the
// liquidation line alone (components/shared/lifetime-flows-combined.tsx), and
// the focus it held passes to what the reads leave in its place. The parts run
// in Chromium with no network; without it they are skipped. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("levels-ask.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());
const open = async (button) => {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate((b) => window.t.mount(b), button);
  return page;
};
const ASK = '#charts [data-flow-level-toggle="ask"]';
const focused = (page) => page.evaluate(() => document.activeElement?.outerHTML.slice(0, 400) ?? "");

test("asked with no line to show, it says so and keeps the focus", opts, async () => {
  const page = await open(true);
  assert.equal(await page.locator(ASK).innerText(), "Show liquidation line");
  assert.equal(await page.locator("#charts [data-flow-level-waits]").innerText(), "Not loaded until you ask");
  assert.equal(await page.evaluate(() => window.t.asks()), 0);
  await page.locator(ASK).focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => window.t.asks()), 1);
  assert.equal(await page.locator('#charts [data-flow-level-toggle="reading"]').count(), 1);
  await page.evaluate(() => window.t.settle("none"));
  await page.locator("#charts [data-flow-level-none]").waitFor();
  assert.match(await focused(page), /data-flow-level-none/);
});

test("asked with a line, the focus is on the line's switch", opts, async () => {
  const page = await open(true);
  await page.locator(ASK).click();
  await page.evaluate(() => window.t.settle("line"));
  await page.locator('#charts [data-flow-level-toggle="on"]').waitFor();
  assert.match(await focused(page), /data-flow-level-toggle="on"/);
});

test("a page with no such button has no chart for this life", opts, async () => {
  const page = await open(false);
  await page.waitForTimeout(200);
  assert.equal(await page.locator("#charts *").count(), 0);
});
