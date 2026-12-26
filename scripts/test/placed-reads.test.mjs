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

/** The page with a filter's reads counted, and each answered by hand. */
const filtering = async () => {
  const asked = [];
  const page = await open((r) => asked.push(r));
  const wire = await page.evaluate(() => ({ ...window.t.wire(30, 50), matching: { events: 21, before: 0 } }));
  const hides = () => asked.map((r) => new URL(r.request().url()).searchParams.get("hideActions"));
  const type = (key) => page.evaluate((k) => window.t.type(k), key);
  const shows = () => page.evaluate(() => window.t.shows());
  return { page, asked, wire, hides, type, shows };
};

test("three quick ticks in the open panel make one read, of the last of them", opts, async () => {
  const { page, asked, wire, hides, type, shows } = await filtering();
  await page.evaluate(() => window.t.panel(true));
  const was = await shows();
  for (const key of ["a", "b", "c"]) {
    await type(key);
    await page.waitForTimeout(150);
  }
  assert.deepEqual(hides(), []);
  assert.deepEqual(await shows(), { ...was, reach: "reading" });
  await page.waitForTimeout(900);
  assert.deepEqual(hides(), ["a,b,c"]);
  await asked[0].fulfill({ json: wire });
  await page.waitForFunction(() => window.t.shows().reach === "life");
  await page.evaluate(() => window.t.panel(false));
  await page.waitForTimeout(900);
  assert.equal(asked.length, 1);
  await page.context().close();
});

test("closing the panel reads at once, and a choice outside it does too", opts, async () => {
  const { page, hides, type } = await filtering();
  await page.evaluate(() => window.t.panel(true));
  await type("a");
  await page.evaluate(() => window.t.panel(false));
  await page.waitForTimeout(100);
  assert.deepEqual(hides(), ["a"]);
  await type("b");
  await page.waitForTimeout(100);
  assert.deepEqual(hides(), ["a", "a,b"]);
  await page.context().close();
});

test("a newer choice stops a read not yet answered, and the first choice back needs none", opts, async () => {
  const { page, hides, type, shows } = await filtering();
  const stopped = [];
  page.on("requestfailed", (r) => stopped.push(new URL(r.url()).searchParams.get("hideActions")));
  await page.evaluate(() => window.t.panel(true));
  await type("a");
  await page.waitForTimeout(900);
  assert.deepEqual(hides(), ["a"]);
  await type("b");
  await page.waitForTimeout(100);
  assert.deepEqual(stopped, ["a"]);
  await type("b");
  await type("a");
  await page.waitForTimeout(900);
  assert.deepEqual(hides(), ["a"]);
  assert.equal((await shows()).reach, null);
  await page.context().close();
});

test("a filter's read that failed keeps the list held, says so and is asked for again", opts, async () => {
  const { page, asked, wire, type, shows } = await filtering();
  const was = await shows();
  await type("a");
  await page.waitForTimeout(100);
  // The read itself asks more than once before it gives up.
  await page.route("**/api/place?**", (r) => r.fulfill({ status: 400, json: { error: "no" } }));
  await asked[0].fulfill({ status: 400, json: { error: "no" } });
  await page.waitForFunction(() => window.t.shows().reach === "failed", null, { timeout: 20_000 });
  assert.equal((await shows()).first, was.first);
  await page.route("**/api/place?**", (r) => r.fulfill({ json: wire }));
  await page.evaluate(() => window.t.retryFilter());
  await page.waitForFunction(() => window.t.shows().reach === "life");
  await page.context().close();
});

test("a link's event is read round again where a newer choice stopped its read", opts, async () => {
  const { page, asked, wire, hides, type, shows } = await filtering();
  const AT = 1_700_000_000 + 40 * 60;
  const ats = () => asked.map((r) => new URL(r.request().url()).searchParams.get("at"));
  await page.evaluate((at) => window.t.land(at), AT);
  await type("a");
  await page.waitForTimeout(100);
  assert.deepEqual(ats(), [String(AT)]);
  await page.evaluate(() => window.t.panel(true));
  await type("b");
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.t.landed()), false, "a stopped read has not landed");
  await page.waitForTimeout(800);
  assert.deepEqual(hides(), ["a", "a,b"]);
  assert.deepEqual(ats(), [String(AT), String(AT)]);
  await asked[1].fulfill({ json: wire });
  await page.waitForFunction(() => window.t.shows().reach === "life");
  assert.equal(await page.evaluate(() => window.t.landed()), true);
  await page.context().close();
});
