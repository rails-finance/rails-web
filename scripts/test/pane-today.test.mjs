// The timeline's row for today: a page opens on it, the steps leave it and
// come back to it, a press chooses it, and a closed position has none
// (components/shared/today-row.tsx, first-view/pane-today.tsx). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("pane-today.dom.tsx")]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";
const ROW = "[data-pane-list]{padding-bottom:var(--pane-tail,0px)} .pane-row{height:64px;position:relative}";
const open = async (o) => {
  const { page } = await openPage(browser, { html: shell(ROW), js });
  await page.evaluate((x) => window.t.mount(x), o);
  await page.waitForSelector("[data-pane-card]");
  await page.evaluate(() => window.t.seat());
  await page.waitForTimeout(300);
  return {
    page,
    read: () => page.evaluate(() => window.t.read()),
    step: async (dir) => {
      await page.evaluate((d) => window.t.step(d), dir);
      await page.waitForTimeout(900);
    },
  };
};

for (const sync of [false, true])
  test(
    `the row for today is a step before the newest event${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      const { read, step } = await open({ sync });
      const isToday = (r) => {
        assert.deepEqual([r.card, r.at, r.day, r.marked], ["today", null, null, ["today"]]);
        assert.equal(r.title, "Latest reading");
        assert.match(r.text, /120\.75.*44\.3%/);
        assert.equal(r.counted, 0);
        assert.equal(r.newest, true);
        assert.equal(r.open, false);
      };
      isToday(await read());
      await step(-1);
      const newest = await read();
      assert.deepEqual([newest.card, newest.at, newest.marked], ["e0", 20, ["e0"]]);
      assert.notEqual(newest.day, null);
      assert.equal(newest.text, "");
      assert.equal(newest.newest, false);
      await step(1);
      isToday(await read());
    },
  );

for (const sync of [false, true])
  test(
    `a step back from today reads the events newer than the list, and goes nowhere where they cannot be read${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      for (const [tooLong, card, asked] of [
        [false, "e0", ["newer"]],
        [true, "today", []],
      ]) {
        const { page, read, step } = await open({ sync, unread: { tooLong } });
        assert.deepEqual([(await read()).card, (await read()).oldest], ["today", tooLong]);
        await step(-1);
        assert.equal((await read()).card, card);
        assert.deepEqual(await page.evaluate(() => window.t.asked()), asked);
      }
    },
  );

for (const sync of [false, true])
  test(
    `a step on from the newest event loaded reads the newer ones, and goes nowhere where they cannot be read${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      for (const [tooLong, card, asked] of [
        [false, "e2", ["older"]],
        [true, "e3", []],
      ]) {
        const { page, read, step } = await open({ sync, unread: { tooLong } });
        await page.evaluate(() => window.t.land("e3"));
        await page.waitForTimeout(900);
        assert.deepEqual([(await read()).card, (await read()).stopped], ["e3", tooLong]);
        await step(1);
        assert.equal((await read()).card, card);
        assert.deepEqual(await page.evaluate(() => window.t.asked()), asked);
        // The jump to today is not a step: it goes there.
        await page.evaluate(() => window.t.seek(null));
        await page.waitForTimeout(900);
        assert.deepEqual([(await read()).card, (await read()).stopped], ["today", false]);
      }
    },
  );

for (const sync of [false, true])
  test(
    `a read of the newer events that leaves their gap as it was is made once a press${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      for (const [from, dir, card, asked] of [
        ["e3", 1, "e3", "older"],
        [null, -1, "today", "newer"],
      ]) {
        const { page, read, step } = await open({ sync, unread: { tooLong: false, stuck: true } });
        if (from) await page.evaluate((id) => window.t.land(id), from);
        await page.waitForTimeout(900);
        // Without the sync the page may stand anywhere: here, past the gap.
        if (!sync) await page.evaluate(() => window.scrollTo(0, 1e6));
        if (!sync) assert.equal((await read()).gap, false);
        await step(dir);
        // The gap's row, which says the events were not read, is in view.
        assert.deepEqual([(await read()).card, (await read()).gap], [card, true]);
        assert.deepEqual(await page.evaluate(() => window.t.asked()), [asked]);
        await step(dir);
        assert.deepEqual(await page.evaluate(() => window.t.asked()), [asked, asked]);
        assert.deepEqual([(await read()).card, (await read()).gap], [card, true]);
        // The jump to today still goes there.
        await page.evaluate(() => window.t.seek(null));
        await page.waitForTimeout(900);
        assert.equal((await read()).card, "today");
      }
    },
  );

test("a drag to today chooses its row, with the timeline synced", { skip }, async () => {
  const { page, read, step } = await open({ sync: true });
  await step(-1);
  assert.equal((await read()).card, "e0");
  await page.evaluate(() => window.t.drag(null));
  await page.waitForTimeout(400);
  assert.deepEqual([(await read()).card, (await read()).marked], ["today", ["today"]]);
});

test("a press chooses the row for today from down the list", { skip }, async () => {
  const { page, read } = await open({});
  await page.locator('[data-pane-card="e6"]').click();
  assert.equal((await read()).card, "e6");
  await page.locator("[data-pane-today] button").click();
  await page.waitForTimeout(300);
  assert.equal((await read()).card, "today");
});

test("the row for today stands under a filter, and alone where nothing matches", { skip }, async () => {
  const { page, read, step } = await open({});
  const only = async (ids) => {
    await page.evaluate((x) => window.t.only(x), ids);
    await page.waitForTimeout(300);
  };
  await only(["e4", "e9"]);
  assert.equal((await read()).card, "today");
  await step(-1);
  assert.equal((await read()).card, "e4");
  await only([]);
  const alone = await read();
  assert.deepEqual([alone.card, alone.day, alone.marked, alone.newest], ["today", null, ["today"], true]);
  assert.deepEqual([alone.oldest, alone.opening], [true, true]);
  await only(["e4", "e9"]);
  assert.deepEqual([(await read()).card, (await read()).marked], ["e4", ["e4"]]);
});

for (const sync of [false, true])
  test(
    `a page that opens on today shows no event first${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      const { page } = await open({ sync });
      assert.deepEqual(await page.evaluate(() => window.t.shown()), ["today"]);
      const closed = await open({ sync, closed: true });
      assert.deepEqual(await closed.page.evaluate(() => window.t.shown()), ["e0"]);
    },
  );

test("a link's event is chosen over the row for today", { skip }, async () => {
  const { page, read } = await open({});
  await page.evaluate(() => window.t.land("e7"));
  await page.waitForTimeout(300);
  assert.deepEqual([(await read()).card, (await read()).marked], ["e7", ["e7"]]);
});

for (const sync of [false, true])
  test(
    `the first step back on a closed position leaves its last event${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      const { page, read, step } = await open({ closed: true, sync });
      const at = async () => [(await read()).card, (await read()).newest];
      assert.deepEqual(await at(), ["e0", true]);
      await step(-1);
      assert.deepEqual(await at(), ["e1", false]);
      // Nothing is newer than the last event: the step on stops there.
      await step(1);
      assert.deepEqual(await at(), ["e0", true]);
      await step(1);
      assert.deepEqual(await at(), ["e0", true]);
      await step(-1);
      assert.deepEqual(await at(), ["e1", false]);
      await page.close();
    },
  );

test("a closed position has no row for today, and opens on its last event", { skip }, async () => {
  const { page, read } = await open({ closed: true });
  assert.equal(await page.locator("[data-pane-today]").count(), 0);
  assert.deepEqual([(await read()).card, (await read()).marked], ["e0", ["e0"]]);
});

test(
  "over balances of today that were not read, the row and the heading say what stands for them",
  { skip },
  async () => {
    const { page, read } = await open({});
    const words = async () => {
      const { row, title, spoken } = await read();
      return [row, title, spoken];
    };
    const set = (w) => page.evaluate((x) => window.t.notToday(x), w);
    await set({ word: "Today, estimated", reading: "Estimated from the last event" });
    assert.deepEqual(await words(), [
      "Today, estimated",
      "Estimated from the last event",
      "Today, estimated, estimated from the last event",
    ]);
    await set(null);
    assert.deepEqual(await words(), ["Up to date", "Latest reading", "Up to date, latest reading"]);
    await page.close();
  },
);

test("with no chart to say so, the heading goes by the overview's unread ratio", { skip }, async () => {
  const { page, read } = await open({ notRead: true });
  assert.equal((await read()).title, "Not read today");
  await page.close();
});
