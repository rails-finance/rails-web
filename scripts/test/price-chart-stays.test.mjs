// The price chart under Risk and limits, on a long history that opens on its
// newest events (ui-jobs 1328): dragged past them, it stays in view and goes on
// with the drag while the day's events load, and the row's figures give way to
// a line that says so. On a day between events the date line says which day the
// chart shows, beside the event's date, and nothing moves (1336). A day chosen
// twice says its events are not loaded only once no read of them is out (1345).
// A saved Compound V2 page, in Chromium and WebKit; it makes no request.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

registerAppResolver();
const { readCompoundV2PageFixture, compoundV2OpeningFlows, LONG_OPENS_ON } = await import(
  "../../lib/compound-v2/position-page-fixture.ts"
);
const { openingOfEvents } = await import("../../lib/shared/place-of-events.ts");

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/compound-v2-position-page");
const { wallet } = JSON.parse(readFileSync(path.join(DIR, "sample.json"), "utf8"));
const read = await readCompoundV2PageFixture(path.join(DIR, "long.json"), wallet);
const opened = openingOfEvents(read.life, LONG_OPENS_ON, compoundV2OpeningFlows);
const DATA = {
  wallet,
  initialPosition: read.position,
  initialEvents: read.events,
  initialCutoffBlock: opened.cutoffBlock,
  initialOpening: opened.opening,
  initialPlace: opened.place,
  initialGrouped: null,
  fixtureChain: read.chain,
  fixturePrices: read.prices,
  fixtureLife: read.life,
};
const stampOf = (day) => {
  const [d, m, y] = new Date(day * 86_400_000)
    .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" })
    .split(" ");
  return `${d} ${m.slice(0, 3)} '${y}`;
};
const shows = ({ day }) => `Chart shows ${stampOf(day)}`;
/** What `readerOfEvents` waits. */
const ANSWER_MS = 600;
const dayOf = (e) => Math.floor(e.timestamp / 86_400);
/** The oldest day the page opens with. */
const HELD_FROM = dayOf(read.life.at(-LONG_OPENS_ON));
const LOADING = "Loading this date's events…";
const FAILED = "This date's events are not loaded.";

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
const some = chromium ?? webkit;
const js = some ? await bundle("compound-v2-export.dom.tsx") : null;
const html = some
  ? shell(await stylesheet(["../components", "../app", "../lib"])).replace(
      "<head>",
      '<head><meta name="viewport" content="width=device-width">',
    )
  : null;
after(() => Promise.all([chromium?.close(), webkit?.close()]));

const CHART = '[data-pane-slot="risk"] [data-flow-strip-apart], [data-pane-slot="risk"] [data-flow-strip]';
const at = (page) =>
  page.evaluate((chart) => {
    const seen = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.checkVisibility());
    const strip = seen(chart)[0];
    const box = strip?.getBoundingClientRect();
    const day = strip?.querySelector("[data-flow-lw-cursor-day]")?.getAttribute("data-flow-lw-cursor-day");
    return {
      top: box ? Math.round(box.top) : null,
      left: box ? Math.round(box.left) : null,
      /** From the date line, wherever the page is scrolled to. */
      below: box && seen("[data-strip-place]").map((el) => Math.round(box.top - el.getBoundingClientRect().top))[0],
      day: day ? Number(day) : null,
      /** The cursor's line, across the window. */
      x: box
        ? box.left + Number(strip.querySelector("[data-flow-lw-cursor-x]")?.getAttribute("data-flow-lw-cursor-x"))
        : null,
      word: seen("[data-event-pane] [data-flow-cursor-word]").map((el) => el.textContent.trim()),
      note: seen("[data-strip-note]").map((el) => el.textContent.trim()),
      cut: seen("[data-strip-note]").some((el) => el.scrollHeight > el.clientHeight + 1),
      row: document.querySelector("[data-pane-at]")?.closest("[data-event-id]")?.getAttribute("data-event-id") ?? null,
      reads: strip ? seen('[data-pane-slot="risk"] [data-flow-scale-label]').map((el) => el.textContent) : [],
      price: seen('[data-pane-slot="risk"] [data-price-readout]').map((el) => el.textContent),
      tab: seen('[role="tab"][aria-selected="true"]').map((el) => el.textContent.trim()),
      line: seen("[data-pane-none]").map((el) => el.textContent.trim()),
      lineHeight: seen("[data-pane-none]")[0]?.offsetHeight ?? null,
      figuresHeight: seen('[data-pane-slot="figures"], [data-pane-slot="explanation"]').reduce(
        (sum, el) => sum + el.offsetHeight,
        0,
      ),
      figures: seen('[data-pane-slot="figures"]')
        .map((el) => el.textContent.trim())
        .join(""),
    };
  }, CHART);

async function open(browser, { viewport, hasTouch = false }) {
  const { ctx, page } = await openPage(browser, { html, js, viewport, hasTouch });
  page.setDefaultTimeout(8000);
  // The saved history answers a read of older events after a wait
  // (lib/shared/place-of-events.ts). `holds` keeps the answer back, and `fails`
  // makes it throw.
  await page.evaluate(
    ([data, wait]) => {
      window.held = [];
      const timer = window.setTimeout.bind(window);
      window.setTimeout = (go, ms, ...rest) =>
        window.holds && ms === wait ? window.held.push(go) : timer(go, ms, ...rest);
      const life = data.fixtureLife;
      life.flatMap = function (...args) {
        if (window.fails) throw new Error("the read failed");
        return Array.prototype.flatMap.apply(this, args);
      };
      window.probe.mount(data);
    },
    [DATA, ANSWER_MS],
  );
  if (viewport.width < 768) {
    await page.waitForTimeout(800);
    await page.locator("[data-row-control]:visible").first().tap();
    await page.locator('[data-event-view="open"]').waitFor();
  }
  await page
    .locator('[role="tab"]:visible', { hasText: /^Risk and limits$/ })
    .first()
    .click();
  const chart = page.locator(CHART).first();
  await chart.waitFor();
  await page.waitForTimeout(1200);
  await chart.evaluate((el) => el.scrollIntoView({ block: "nearest", behavior: "instant" }));
  await page.waitForTimeout(300);
  const box = await chart.boundingBox();
  const cdp = hasTouch ? await ctx.newCDPSession(page) : null;
  const y = box.y + box.height / 2;
  const finger = (type, x) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  /** A press at one share of the chart's width, and the drag's next places. */
  const hand = {
    down: async (share) => {
      const x = box.x + box.width * share;
      if (cdp) return finger("touchStart", x);
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
    to: async (share) => {
      const x = box.x + box.width * share;
      await (cdp ? finger("touchMove", x) : page.mouse.move(x, y, { steps: 3 }));
      await page.waitForTimeout(150);
      return x;
    },
    up: () => (cdp ? finger("touchEnd") : page.mouse.up()),
  };
  return { page, hand, done: () => ctx.close() };
}

const WIDE = { width: 1280, height: 950 };
for (const [name, browser, how] of [
  ["Chromium, a mouse", chromium, { viewport: WIDE }],
  ["WebKit, a mouse", webkit, { viewport: WIDE }],
  ["Chromium, a finger beside the timeline", chromium, { viewport: WIDE, hasTouch: true }],
])
  test(
    `${name}: dragged past the events loaded, the price chart stays and follows`,
    { skip: browser ? false : "the browser did not start" },
    async () => {
      const { page, hand, done } = await open(browser, how);
      await hand.down(0.8);
      for (const x of [0.78, 0.7, 0.6]) await hand.to(x);
      const first = await at(page);
      assert.notEqual(first.top, null, "the chart is in view");
      assert.ok(first.day < HELD_FROM, `day ${first.day} is older than the events loaded, from ${HELD_FROM}`);
      assert.deepEqual(first.line, [LOADING]);
      assert.equal(first.figures, "", "no figures of another day");
      assert.ok(first.tab.includes("Risk and limits"), first.tab.join());
      let x;
      for (const share of [0.5, 0.4, 0.3]) x = await hand.to(share);
      const further = await at(page);
      assert.ok(further.day < first.day - 20, `the drag goes on: day ${further.day} after ${first.day}`);
      assert.deepEqual([further.top, further.left], [first.top, first.left], "the chart keeps its place");
      assert.equal(further.price.length, 1);
      await hand.up();
      await page.waitForFunction(
        () => ![...document.querySelectorAll("[data-pane-none]")].some((e) => e.checkVisibility()),
      );
      const last = await at(page);
      // The chart is at the day under the hand, the row chosen is the last event
      // by then, and the date over its figures is that event's.
      assert.ok(Math.abs(last.x - x) < 3, `the cursor at ${last.x}, the hand at ${x}`);
      assert.equal(last.day, further.day);
      const row = read.life.findLast((e) => dayOf(e) <= last.day);
      assert.equal(last.row, row.id);
      assert.deepEqual(last.word, [stampOf(dayOf(row))]);
      assert.ok(last.day > dayOf(row), "the chart is on a day between events");
      await page.waitForFunction(
        (t) => document.querySelector("[data-strip-note]")?.textContent.trim() === t,
        shows(last),
      );
      assert.equal((await at(page)).below, last.below, "nothing moves as it comes");
      // What the chart read while they loaded is that day's.
      assert.deepEqual([last.price, last.reads], [further.price, further.reads]);
      assert.notEqual(last.figures, "");
      await done();
    },
  );

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
])
  test(
    `${name}: a slow read, then a failed one, leaves the chart up with the reason in the figures' place`,
    { skip: browser ? false : "the browser did not start" },
    async () => {
      const { page, hand, done } = await open(browser, { viewport: WIDE });
      await page.evaluate(() => {
        window.holds = true;
        window.told = [...document.querySelectorAll('[data-event-pane] [role="status"]')];
      });
      await hand.down(0.8);
      for (const x of [0.7, 0.5, 0.4]) await hand.to(x);
      const dragged = await at(page);
      await hand.up();
      await page.waitForFunction(() => window.held.length > 0);
      await page.waitForTimeout(1500);
      const slow = await at(page);
      assert.notEqual(slow.top, null, "the chart is in view");
      assert.deepEqual([slow.day, slow.line, slow.figures], [dragged.day, [LOADING], ""]);
      // A screen reader reads what comes into a status that stood before it.
      const told = () => page.evaluate(() => window.told.map((el) => el.isConnected && el.textContent.trim()));
      assert.ok((await told()).includes(LOADING));
      await page.evaluate(() => {
        window.fails = true;
        window.held.forEach((go) => go());
      });
      await page.waitForFunction(
        (was) => ![...document.querySelectorAll("[data-pane-none]")].some((e) => e.textContent.trim() === was),
        LOADING,
      );
      const failed = await at(page);
      assert.notEqual(failed.top, null, "the chart is in view");
      assert.deepEqual([failed.day, failed.line, failed.figures], [dragged.day, [FAILED], ""]);
      assert.ok((await told()).includes(FAILED));
      assert.deepEqual(failed.price, slow.price);
      await done();
    },
  );

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
])
  test(
    `${name}: a day left and chosen again reads on while its first read fails and another is out`,
    { skip: browser ? false : "the browser did not start" },
    async () => {
      const { page, hand, done } = await open(browser, { viewport: WIDE });
      await page.evaluate(() => {
        window.holds = true;
        window.lines = [];
        const look = () => {
          const line = [...document.querySelectorAll("[data-pane-none]")].find((el) => el.checkVisibility());
          const text = line?.textContent.trim() ?? "";
          if (window.lines.at(-1) !== text) window.lines.push(text);
          requestAnimationFrame(look);
        };
        look();
      });
      const drag = async (from, to) => {
        await hand.down(from);
        await hand.to(to);
        await hand.up();
        await page.waitForTimeout(300);
        return (await at(page)).day;
      };
      const day = await drag(0.8, 0.4);
      await page.waitForFunction(() => window.held.length === 1);
      assert.notEqual(await drag(0.4, 0.55), day);
      assert.equal(await drag(0.55, 0.4), day);
      await page.evaluate(() => {
        window.fails = true;
        window.held.shift()();
      });
      // The next read of the same events begins as the first one ends.
      await page.waitForFunction(() => window.held.length > 0);
      await page.waitForTimeout(500);
      assert.deepEqual((await at(page)).line, [LOADING]);
      await page.evaluate(() => {
        window.fails = false;
        window.holds = false;
        window.held.splice(0).forEach((go) => go());
      });
      await page.waitForFunction(() => window.lines.at(-1) === "");
      const last = await at(page);
      assert.equal(last.day, day);
      assert.equal(last.row, read.life.findLast((e) => dayOf(e) <= day).id);
      assert.deepEqual(await page.evaluate(() => window.lines), ["", LOADING, ""], "it never says they are not loaded");
      await done();
    },
  );

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
])
  for (const width of [768, 1280])
    test(
      `${name} at ${width}: the line in the figures' place is as tall as they were`,
      { skip: browser ? false : "the browser did not start" },
      async () => {
        const { page, hand, done } = await open(browser, { viewport: { width, height: 950 } });
        await page.evaluate(() => (window.holds = true));
        await hand.down(0.97);
        // Today has no figures here, and an event's come a moment after its row
        // is chosen: to an event whose figures stand, and from it past them all.
        let held;
        for (let share = 0.96; share > 0.6; share -= 0.01) {
          await hand.to(share);
          held = await at(page);
          if (held.figuresHeight > 0) break;
        }
        assert.deepEqual(held.line, [], "the page holds this day's events");
        assert.ok(held.figuresHeight > 0);
        await hand.to(0.4);
        const reading = await at(page);
        assert.deepEqual(reading.line, [LOADING]);
        assert.ok(
          Math.abs(reading.lineHeight - held.figuresHeight) <= 1,
          `the line is ${reading.lineHeight} px tall, the figures were ${held.figuresHeight}`,
        );
        await hand.up();
        await done();
      },
    );

test(
  "Chromium, a finger on a phone: a drag over the price chart picks no day, and the chart stays",
  { skip: chromium ? false : "Chromium did not start" },
  async () => {
    const { page, hand, done } = await open(chromium, { viewport: { width: 390, height: 844 }, hasTouch: true });
    const was = await at(page);
    await hand.down(0.8);
    for (const x of [0.75, 0.6, 0.45]) {
      await hand.to(x);
      const now = await at(page);
      assert.notEqual(now.top, null);
      assert.equal(now.day, was.day);
      assert.deepEqual(now.line, []);
    }
    await hand.up();
    await done();
  },
);

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
])
  for (const width of [768, 1024, 1280])
    test(
      `${name} at ${width}: the date line says the chart's day between events, and nothing on an event's`,
      { skip: browser ? false : "the browser did not start" },
      async () => {
        const { page, hand, done } = await open(browser, { viewport: { width, height: 950 } });
        const was = await at(page);
        const days = new Set(read.life.map(dayOf));
        // It opens on today, which has no event either.
        const free = (day) => day >= HELD_FROM && day < was.day && !days.has(day);
        await hand.down(0.97);
        // Along the days the page opens with, to one with no event.
        let now;
        for (let share = 0.96; share > 0.8; share -= 0.01) {
          await hand.to(share);
          now = await at(page);
          if (free(now.day)) break;
        }
        await hand.up();
        assert.ok(free(now.day), `day ${now.day} has no event, and its list is loaded`);
        await page.waitForTimeout(700);
        const between = await at(page);
        assert.deepEqual([between.note, between.cut], [[shows(between)], false]);
        const chosen = read.life.findLast((e) => dayOf(e) <= between.day);
        assert.equal(between.row, chosen.id);
        assert.deepEqual(between.word, [stampOf(dayOf(chosen))], "the date is the event's");
        await page.locator('[data-flow-step="back"]:visible').first().click();
        await page.waitForTimeout(1200);
        const event = await at(page);
        assert.ok(days.has(event.day), `the step goes to an event's day, ${event.day}`);
        assert.deepEqual(event.note, []);
        assert.deepEqual([between.below, event.below], [was.below, was.below], "the chart keeps its place");
        await done();
      },
    );

test(
  "Chromium, a finger on a phone: the head says the day pressed on the price chart, and nothing moves",
  { skip: chromium ? false : "Chromium did not start" },
  async () => {
    const { page, hand, done } = await open(chromium, { viewport: { width: 390, height: 844 }, hasTouch: true });
    const was = await at(page);
    await hand.down(0.5);
    await hand.up();
    await page.waitForTimeout(700);
    const now = await at(page);
    assert.notEqual(now.day, was.day);
    assert.deepEqual([now.note, now.word], [[shows(now)], was.word]);
    assert.equal(now.top, was.top, "the chart keeps its place");
    await done();
  },
);
