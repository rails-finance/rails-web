// A list read by place (hooks/usePlacedTimeline.ts): a link to a row the page
// adds says "failed" where that row's own read failed, and asks for it again
// once per look; and a refused history is marked too long by the read of the
// rows before an event. The hook runs in Chromium with no network; without it
// the tests are skipped. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("placed-reads.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());
const open = async (answer) => {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.route("**/api/place?**", answer);
  await page.evaluate(() => window.t.mount());
  return page;
};
const found = async (page) => {
  await page.waitForFunction(() => window.t.found() != null);
  return page.evaluate(() => window.t.found());
};

test("a linked row whose read failed is asked for again, and says so where it fails twice", opts, async () => {
  let wire;
  const page = await open((r) => r.fulfill({ json: wire }));
  wire = await page.evaluate(() => window.t.wire(30, 50));
  await page.evaluate(() => window.t.settle("failed"));
  await page.evaluate(() => window.t.find("mode:1"));
  await page.waitForFunction(() => window.t.retries() === 1);
  assert.equal(await page.evaluate(() => window.t.found()), null);
  await page.evaluate(() => window.t.settle("failed"));
  assert.equal(await found(page), "failed");
  await page.evaluate(() => window.t.find("mode:1"));
  await page.waitForFunction(() => window.t.retries() === 2);
  await page.evaluate(() => window.t.settle("done"));
  assert.equal(await found(page), "mode:1");
  // Read, and not among them: the history has none such.
  await page.evaluate(() => window.t.find("mode:2"));
  assert.equal(await found(page), "none");
  assert.equal(await page.evaluate(() => window.t.retries()), 2);
});

test("the rows before an event: a refused history is too long, a failed read is not", opts, async () => {
  for (const [status, body, tooLong] of [
    [502, {}, false],
    [413, { code: "HISTORY_TOO_LONG" }, true],
  ]) {
    const page = await open((r) => r.fulfill({ status, json: body }));
    assert.equal(await page.evaluate(() => window.t.before(81)), false);
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => window.t.tooLong()), tooLong, String(status));
  }
});
