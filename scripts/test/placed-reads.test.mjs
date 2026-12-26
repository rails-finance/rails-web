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

test("a filter's matching days are known from its first answer, unless the page narrows by more", opts, async () => {
  const DAY = 86_400;
  const T0 = 1_700_000_000;
  const [from, to] = [T0, T0 + 9 * DAY];
  const today = Math.floor(T0 / DAY);
  const asked = [];
  const answer = (days) => async (r) => {
    asked.push(new URL(r.request().url()).searchParams);
    const wire = await r
      .request()
      .frame()
      .evaluate(() => window.t.wire(91, 100));
    // Ten of the forty matches are held.
    await r.fulfill({ json: { ...wire, matching: { events: 40, before: 30, ...(days ? { days } : {}) } } });
  };
  const page = await open(answer([today + 2, today + 5]));
  await page.evaluate(() => window.t.settle("done"));
  assert.equal((await page.evaluate(() => window.t.days())).days, null, "no filter, no days");
  await page.evaluate(([a, b]) => window.t.dates(a, b), [from, to]);
  await page.waitForFunction(() => window.t.days().reach === "life");
  assert.equal(asked.length, 1);
  assert.equal(asked[0].get("days"), "1");
  // The added row, which the backend does not know, is on the first day.
  const known = { days: [today, today + 2, today + 5], matchesWhole: false, reach: "life" };
  assert.deepEqual(await page.evaluate(() => window.t.days()), known);
  await page.evaluate(() => window.t.hide("e95"));
  assert.equal((await page.evaluate(() => window.t.days())).days, null, "a row hidden by the page alone");
  await page.evaluate(() => window.t.hide(null));
  assert.deepEqual(await page.evaluate(() => window.t.days()), known);

  const older = await open(answer(null));
  await older.evaluate(([a, b]) => window.t.dates(a, b), [from, to]);
  await older.waitForFunction(() => window.t.days().reach === "life");
  assert.deepEqual(await older.evaluate(() => window.t.days()), { days: null, matchesWhole: false, reach: "life" });
});
