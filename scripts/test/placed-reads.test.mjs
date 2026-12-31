// A list read by place (hooks/usePlacedTimeline.ts): a link to a row the page
// adds says "failed" where that row's own read failed, and asks for it again
// once per look; and a refused history is marked too long by the read of the
// rows before an event. The hook runs in Chromium with no network; without it
// the tests are skipped. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, safari] = await Promise.all([launch(), launch("webkit")]);
const js = browser ? await bundle("placed-reads.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => Promise.all([browser?.close(), safari?.close()]));
const open = async (answer, engine = browser) => {
  const { page } = await openPage(engine, { html: shell(""), js });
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

for (const [name, engine] of [
  ["Chromium", browser],
  ["WebKit", safari],
])
  test(
    `rows read later are drawn before the reader can scroll on, in ${name}`,
    { skip: engine ? false : `${name} did not start` },
    async () => {
      let wire;
      const page = await open((r) => r.fulfill({ json: wire }), engine);
      wire = await page.evaluate(() => window.t.wire(61, 80));
      const [soon, all] = await page.evaluate(() => window.t.drawnAtOnce(81));
      assert.ok(all > 20, `${all} rows`);
      assert.equal(soon, all);
    },
  );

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

/** The page with each read answered by hand, a wait of 15 s cut to `slow` ms
 *  and the 60 s end to `most`. */
const waiting = async (slow, most = 60_000) => {
  const asked = [];
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(
    ([slow, most]) => {
      const set = window.setTimeout.bind(window);
      window.setTimeout = (f, t, ...a) => set(f, t === 15_000 ? slow : t === 60_000 ? most : t, ...a);
    },
    [slow, most],
  );
  await page.route("**/api/place?**", (r) => asked.push(r));
  await page.evaluate(() => window.t.draw());
  await page.evaluate(() => window.t.mount());
  await page.evaluate(() => window.t.settle("done"));
  const wire = (from, to, more) => page.evaluate(([a, b, m]) => ({ ...window.t.wire(a, b), ...m }), [from, to, more]);
  const gap = () => page.evaluate(() => window.t.gap());
  const asks = (n) => page.waitForFunction((n) => window.asks >= n, n);
  await page.exposeFunction("countAsks", () => asked.length);
  await page.evaluate(() => {
    window.asks = 0;
    setInterval(async () => (window.asks = await window.countAsks()), 20);
  });
  const stopped = [];
  page.on("requestfailed", (r) => stopped.push(new URL(r.url()).searchParams));
  return { page, asked, asks, wire, gap, stopped };
};
const LATER = (s) => ({ status: 429, headers: { "Retry-After": String(s) }, json: { error: "wait" } });

test("a gap's slow read says so, goes on, and lands", opts, async () => {
  const { page, asked, asks, wire, gap } = await waiting(200);
  await page.evaluate(() => window.t.readOn());
  await asks(1);
  assert.equal((await gap()).status, "reading");
  await page.waitForFunction(() => window.t.gap().wait != null);
  assert.deepEqual(await gap(), { status: "failed", wait: { why: "slow" }, held: 20 });
  const row = page.locator("[data-timeline-gap]");
  assert.match(await row.innerText(), /Not read yet: the server is slow\. Try again/);
  assert.equal(await row.getAttribute("data-timeline-gap-status"), "waiting");
  assert.equal(await found(page), "false", "a step that waits is let go");
  await asked[0].fulfill({ json: await wire(21, 80) });
  await page.waitForFunction(() => window.t.gap().held === 80);
  assert.equal((await gap()).status, "idle");
  assert.equal(asked.length, 1);
  await page.context().close();
});

test("a press asks in a slow read's place, three asks in all", opts, async () => {
  const { page, asks, asked, gap } = await waiting(150);
  await page.evaluate(() => window.t.readOn());
  for (const n of [1, 2, 3]) {
    await asks(n);
    await page.waitForFunction(() => window.t.gap().wait != null);
    await page.evaluate(() => window.t.retryGap());
  }
  await page.waitForTimeout(300);
  assert.equal(asked.length, 3);
  assert.deepEqual((await gap()).wait, { why: "slow", asked: true });
  await page.context().close();
});

test("no press asks before the time the server gave, and one past it starts a new read", opts, async () => {
  const { page, asks, asked, gap } = await waiting(50);
  await page.evaluate(() => window.t.readOn());
  // Three asks of one read, each told to wait a second.
  for (const n of [1, 2, 3]) {
    await asks(n);
    await asked[n - 1].fulfill(LATER(1));
    if (n === 3) break;
    await page.waitForFunction(() => window.t.gap().wait?.why === "busy");
    await page.evaluate(() => window.t.retryGap());
    await page.waitForTimeout(100);
    assert.equal(asked.length, n);
  }
  await page.waitForFunction(() => window.t.gap().wait?.ended);
  assert.equal((await gap()).wait.why, "busy");
  await page.evaluate(() => window.t.retryGap());
  await page.waitForTimeout(100);
  assert.equal(asked.length, 3);
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.t.retryGap());
  await asks(4);
  await page.context().close();
});

test("reads used up for the day are not asked for again", opts, async () => {
  const { page, asks, asked, gap } = await waiting(5000);
  await page.evaluate(() => window.t.readOn());
  await asks(1);
  await asked[0].fulfill(LATER(3600));
  await page.waitForFunction(() => window.t.gap().wait != null);
  const { why, ended } = (await gap()).wait;
  assert.deepEqual([why, ended], ["spent", true]);
  const row = page.locator("[data-timeline-gap]");
  assert.match(await row.innerText(), /Not read yet: no reads left until \d\d:\d\d UTC\.$/);
  assert.equal(await row.getAttribute("data-timeline-gap-status"), "later");
  assert.equal(await row.locator("button").count(), 0);
  await page.evaluate(() => window.t.retryGap());
  await page.waitForTimeout(100);
  assert.equal(asked.length, 1);
  await page.context().close();
});

test("a filter's slow read says so over the rows held, and lands", opts, async () => {
  const { page, asked, asks, wire } = await waiting(200);
  const was = await page.evaluate(() => window.t.shows());
  await page.evaluate(() => window.t.type("a"));
  await asks(1);
  await page.waitForFunction(() => window.t.filterWait() != null);
  assert.deepEqual(await page.evaluate(() => window.t.filterWait()), { why: "slow" });
  assert.deepEqual(await page.evaluate(() => window.t.shows()), { ...was, reach: "reading" });
  await asked[0].fulfill({ json: await wire(30, 50, { matching: { events: 21, before: 0 } }) });
  await page.waitForFunction(() => window.t.shows().reach === "life");
  assert.equal(await page.evaluate(() => window.t.filterWait()), null);
  await page.context().close();
});

test("a linked event's slow read says so, and still finds it", opts, async () => {
  const { page, asked, asks, wire } = await waiting(200);
  await page.evaluate(() => window.t.find("e40"));
  await asks(1);
  await page.waitForFunction(() => window.t.eventWait("e40") != null);
  assert.equal(await page.evaluate(() => window.t.found()), null);
  await page.evaluate(() => window.t.pressEvent("e40"));
  await asks(2);
  assert.equal(await page.evaluate(() => window.t.eventWait("e40")), null);
  await asked[1].fulfill({ json: await wire(30, 50) });
  assert.equal(await found(page), "e40");
  await page.context().close();
});

test("a read with no answer by its end has failed, and a press starts another", opts, async () => {
  const { page, asks, gap } = await waiting(100, 300);
  await page.evaluate(() => window.t.readOn());
  await page.waitForFunction(() => window.t.gap().wait?.why === "failed");
  assert.equal((await gap()).status, "failed");
  assert.match(await page.locator("[data-timeline-gap]").innerText(), /They did not load\. Try again/);
  await page.evaluate(() => window.t.retryGap());
  await asks(2);
  await page.context().close();
});

test("the event before a card keeps to the wait that ended the read it waited for", opts, async () => {
  const { page, asked, asks } = await waiting(5000);
  await page.evaluate(() => window.t.readOn());
  await asks(1);
  await page.evaluate(() => window.t.card(81));
  await asked[0].fulfill(LATER(3600));
  await page.waitForFunction(() => window.t.cardAt().done === false);
  await page.waitForTimeout(200);
  const { why, ended } = (await page.evaluate(() => window.t.cardAt())).wait;
  assert.deepEqual([why, ended], ["spent", true]);
  // Nor does a card opened later.
  await page.evaluate(() => window.t.card(81));
  await page.waitForTimeout(200);
  assert.equal((await page.evaluate(() => window.t.cardAt())).wait.why, "spent");
  assert.equal(asked.length, 1);
  await page.context().close();
});

test("another list stops the gap's read, but not one a card waits for", opts, async () => {
  for (const card of [false, true]) {
    const { page, asked, asks, wire, stopped } = await waiting(5000);
    await page.evaluate(() => window.t.readOn());
    await asks(1);
    if (card) await page.evaluate(() => window.t.card(81));
    await page.evaluate(() => window.t.type("a"));
    await asks(2);
    assert.equal(stopped.length, 0, "the gap is still on the page");
    await asked[1].fulfill({ json: await wire(30, 50, { matching: { events: 21, before: 0 } }) });
    await page.waitForFunction(() => window.t.shows().reach === "life");
    await page.waitForTimeout(100);
    assert.equal(stopped.length, card ? 0 : 1);
    if (card) {
      await page.evaluate(() => window.t.cardLeaves());
      await page.waitForTimeout(100);
      assert.equal(stopped.length, 1, "the last to wait has left");
    }
    await page.context().close();
  }
});

test("leaving the page stops every read it made", opts, async () => {
  const { page, asks, stopped } = await waiting(5000);
  await page.evaluate(() => window.t.readOn());
  await asks(1);
  await page.evaluate(() => window.t.find("e40"));
  await asks(2);
  await page.evaluate(() => window.t.type("a"));
  await asks(3);
  await page.evaluate(() => window.t.leave());
  await page.waitForTimeout(200);
  assert.equal(stopped.length, 3);
  await page.context().close();
});

test("a gap's wait holds after a filter is set and cleared", opts, async () => {
  const { page, asked, asks, wire, gap } = await waiting(5000);
  await page.evaluate(() => window.t.readOn());
  await asks(1);
  await asked[0].fulfill(LATER(3600));
  await page.waitForFunction(() => window.t.gap().wait?.why === "spent");
  await page.evaluate(() => window.t.type("a"));
  await asks(2);
  await asked[1].fulfill({ json: await wire(30, 50, { matching: { events: 21, before: 0 } }) });
  await page.waitForFunction(() => window.t.shows().reach === "life");
  // The unfiltered rows' wait holds for a card under the filter.
  await page.evaluate(() => window.t.card(81));
  await page.waitForTimeout(200);
  assert.equal((await page.evaluate(() => window.t.cardAt())).wait?.why, "spent");
  await page.evaluate(() => window.t.type("a"));
  await page.waitForFunction(() => window.t.shows().filterKey === null);
  await page.waitForTimeout(100);
  assert.deepEqual([(await gap()).status, (await gap()).wait?.why], ["failed", "spent"]);
  await page.evaluate(() => window.t.readOn());
  await page.waitForTimeout(200);
  assert.equal(asked.length, 2);
  await page.context().close();
});
