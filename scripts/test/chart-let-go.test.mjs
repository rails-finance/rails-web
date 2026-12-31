// A chart's crosshair and its date go once the mouse is off the chart, a drag's
// end included (ui-jobs 1380): let go below the chart, or on a chart the page
// scrolled away as the drag moved it to an older event. Let go on the chart they
// stay, and over it again they follow. On a saved Compound V2 page and on two
// charts that share an axis, with a mouse, in Chromium and WebKit; it makes no
// request.
// Run: npm test
import { test } from "node:test";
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
const [saved, madeUp, css] = await Promise.all([
  bundle("compound-v2-export.dom.tsx"),
  bundle("cursor-day.dom.tsx"),
  stylesheet(["../components", "../app", "../lib"]),
]);
const html = shell(css).replace("<head>", '<head><meta name="viewport" content="width=device-width">');

/** Keeps the words on each canvas now: a canvas wiped has none. */
const keepWords = (page) =>
  page.evaluate(() => {
    const P = CanvasRenderingContext2D.prototype;
    const [fill, wipe] = [P.fillText, P.clearRect];
    P.fillText = function (...a) {
      (this.canvas.words ??= []).push(a[0]);
      return fill.apply(this, a);
    };
    P.clearRect = function (...a) {
      this.canvas.words = [];
      return wipe.apply(this, a);
    };
  });
/** The chart's box, and the crosshair dates drawn in it now. */
const look = (page, selector) =>
  page.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.checkVisibility());
    const { x, y, width, height } = el.getBoundingClientRect();
    const words = [...el.querySelectorAll("canvas")].flatMap((c) => c.words ?? []);
    return { x, y, width, height, dates: words.filter((w) => /^\d{1,2} [A-Z][a-z]{2} '\d\d/.test(w)) };
  }, selector);
/** The day chosen: the pane's event, the chart's day, the note and the price's
 *  day, which on this page is that of the last price it has by then. */
const chosen = (page) =>
  page.evaluate((sel) => {
    const seen = (s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility());
    const day = Number(seen("[data-flow-lw-cursor-day]")[0].getAttribute("data-flow-lw-cursor-day"));
    const [d, m, y] = new Date(day * 86_400_000)
      .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" })
      .split(" ");
    return {
      event: document.querySelector("[data-pane-foot]").innerText.match(/\d+\s*of\s*\d+/)?.[0],
      slider: seen(sel)[0].getAttribute("aria-valuenow"),
      note: seen("[data-strip-note]").map((e) => e.textContent.trim()),
      priced: Number(seen("[data-price-readout]")[0].getAttribute("data-price-day")) - day,
      day: `${d} ${m.slice(0, 3)} '${y}`,
      scrolled: Math.round(scrollY),
    };
  }, RISK);
async function drag(page, from, to) {
  await page.mouse.move(from[0], from[1]);
  await page.waitForTimeout(100);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(700);
}
/** Each test in a browser started for it. */
const on = (name, what, run) =>
  test(`${name}: ${what}`, async (t) => {
    const browser = await launch(name.toLowerCase());
    if (!browser) return t.skip("the browser did not start");
    try {
      await run(browser);
    } finally {
      await browser.close();
    }
  });

const RISK = '[data-pane-slot="risk"] [data-flow-strip]';
const FLOWS = "[data-flow-chart-engine]";
const PACE = "[data-protocol-activity-box]";
const REACH = "[data-redemption-reach-box]";
for (const name of ["Chromium", "WebKit"]) {
  on(name, "a saved Compound V2 page: the date goes where the drag ends off the chart", async (browser) => {
    const { page } = await openPage(browser, { html, js: saved, viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(8000);
    await keepWords(page);
    await page.evaluate((data) => window.probe.mount(data), DATA);
    await page
      .locator('[role="tab"]:visible', { hasText: /^Risk and limits$/ })
      .first()
      .click();
    const chart = page.locator(RISK).filter({ visible: true }).first();
    await chart.waitFor();
    await page.waitForTimeout(1200);
    const was = await look(page, RISK);
    const y = was.y + was.height / 2;
    // Dragged back to an older event, which scrolls the page and the chart with it.
    await drag(page, [was.x + 350, y], [was.x + 273, y]);
    // The browser sends the leave once the scroll has settled.
    let now = await look(page, RISK);
    for (let i = 0; i < 20 && now.dates.length; i++) {
      await page.waitForTimeout(100);
      now = await look(page, RISK);
    }
    assert.ok(now.y + now.height < y, `the chart is still under the mouse: ${now.y} to ${now.y + now.height}, ${y}`);
    assert.deepEqual(now.dates, [], "the chart went from under the mouse");
    // Where it stands now, it follows.
    const mid = now.y + now.height / 2;
    const over = [];
    for (const px of [150, 300]) {
      await page.mouse.move(now.x + px, mid, { steps: 3 });
      await page.waitForTimeout(200);
      over.push(...(await look(page, RISK)).dates);
    }
    assert.equal(new Set(over).size, 2, `over the chart: ${over}`);
    await drag(page, [now.x + 200, mid], [now.x + 260, mid]);
    now = await look(page, RISK);
    let day = await chosen(page);
    assert.deepEqual(now.dates, [day.day], "let go on the chart, the date stays, and is the chart's day");
    assert.deepEqual(day.note, [`Chart shows ${day.day}`]);
    assert.ok(day.priced <= 0 && day.priced > -7, `the price is ${-day.priced} days old`);
    await page.mouse.move(now.x + 200, mid);
    await page.mouse.down();
    await page.mouse.move(now.x + 260, now.y + now.height + 60, { steps: 4 });
    await page.waitForTimeout(700);
    day = await chosen(page);
    assert.deepEqual((await look(page, RISK)).dates, [day.day], "held off the chart, the date is the drag's");
    await page.mouse.up();
    await page.waitForTimeout(700);
    now = await look(page, RISK);
    assert.deepEqual(now.dates, [], "let go below the chart");
    assert.deepEqual(await chosen(page), day, "the day chosen stays");
  });

  on(name, "two charts on one axis: neither keeps a date once the mouse is off both", async (browser) => {
    const { page } = await openPage(browser, { html, js: madeUp, viewport: { width: 700, height: 1600 } });
    page.setDefaultTimeout(8000);
    await keepWords(page);
    await page.evaluate(() => window.t.mount({ days: 617, pane: false, market: "total" }));
    const toggle = page.locator('[data-protocol-activity-toggle="hidden"]');
    if (await toggle.count()) await toggle.first().click();
    await page.locator(PACE).waitFor();
    await page.waitForTimeout(1200);
    const wrong = [];
    for (const sel of [FLOWS, PACE]) {
      const box = await look(page, sel);
      const y = box.y + 30;
      const dates = async () => [(await look(page, FLOWS)).dates, (await look(page, PACE)).dates];
      const off = [box.x + 300, 1500];
      const expect = async (how, n) => {
        const got = await dates();
        if (got.some((d) => d.length !== n)) wrong.push(`${sel}, ${how}: ${JSON.stringify(got)}`);
      };
      await page.mouse.move(box.x + 200, y, { steps: 3 });
      await page.waitForTimeout(300);
      await expect("over it", 1);
      // Up from the flows chart and down from the other, so neither crosses the other.
      await page.mouse.move(box.x + 200, sel === FLOWS ? box.y - 12 : 1500);
      await page.waitForTimeout(300);
      await expect("off it", 0);
      await drag(page, [box.x + 200, y], [box.x + 300, y]);
      await expect("let go on it", 1);
      await drag(page, [box.x + 200, y], off);
      await expect("let go off it", 0);
    }
    assert.deepEqual(wrong, []);
  });

  on(
    name,
    "the redemptions chart: the date goes off it, and stands on whichever part the drag ends",
    async (browser) => {
      const { page } = await openPage(browser, { html, js: madeUp, viewport: { width: 1280, height: 950 } });
      page.setDefaultTimeout(8000);
      await keepWords(page);
      await page.evaluate(() => window.t.mount({ days: 617, pane: true, market: "reached" }));
      await page.evaluate(() => window.t.tab("activity"));
      await page.locator(REACH).filter({ visible: true }).first().waitFor();
      await page.waitForTimeout(1200);
      /** The middles of its two parts, and its box. */
      const parts = () =>
        page.evaluate((sel) => {
          const el = [...document.querySelectorAll(sel)].find((e) => e.checkVisibility());
          const boxes = [...el.querySelectorAll("canvas")].map((c) => c.getBoundingClientRect());
          const wide = Math.max(...boxes.map((b) => b.width));
          const tall = boxes.filter((b) => b.width === wide && b.height > 40);
          const mids = [...new Set(tall.map((b) => b.y + b.height / 2))].sort((a, b) => a - b);
          const { bottom } = el.getBoundingClientRect();
          return { mids, x: tall[0].x, bottom };
        }, REACH);
      const dates = async () => (await look(page, REACH)).dates;
      const was = await parts();
      assert.equal(was.mids.length, 2, `its parts: ${was.mids}`);
      // Once back in time, where the page has scrolled to its place.
      await drag(page, [was.x + 350, was.mids[0]], [was.x + 300, was.mids[0]]);
      await page.waitForTimeout(1500);
      const { mids, x, bottom } = await parts();
      const got = {};
      await drag(page, [x + 200, mids[0]], [x + 260, mids[0]]);
      got.on = (await dates()).length;
      await drag(page, [x + 200, mids[0]], [x + 260, mids[1]]);
      got.down = (await dates()).length;
      await drag(page, [x + 200, mids[1]], [x + 260, mids[0]]);
      got.up = (await dates()).length;
      await drag(page, [x + 200, mids[1]], [x + 260, bottom + 60]);
      got.off = (await dates()).length;
      assert.deepEqual(got, { on: 1, down: 1, up: 1, off: 0 });
    },
  );
}

/** A finger, held still first where `held`: down, along the chart, where `during`
 *  looks, then off it and lifted. */
async function swipe(page, from, along, off, held, during) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, at) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  await send("touchStart", from);
  if (held) await page.waitForTimeout(500);
  let down;
  for (const to of [along, off]) {
    for (let i = 1; i <= 5; i++) {
      const at = to === along ? from : along;
      await send("touchMove", [at[0] + ((to[0] - at[0]) * i) / 5, at[1] + ((to[1] - at[1]) * i) / 5]);
      await page.waitForTimeout(30);
    }
    if (to === along) down = await during?.();
  }
  await page.waitForTimeout(700);
  const before = await page.evaluate(() => Math.round(scrollY));
  await send("touchEnd");
  await page.waitForTimeout(700);
  return { down, before, after: await page.evaluate(() => Math.round(scrollY)) };
}
for (const held of [false, true]) {
  const how = held ? "a finger held still first" : "a finger";
  // A page each: a chart a finger has touched draws no crosshair until a mouse is over it.
  for (const [sel, which] of [
    [FLOWS, "the flows chart"],
    [PACE, "the chart under it"],
  ])
    on("Chromium", `${how} lifted off ${which} leaves no date, and the page stays`, async (browser) => {
      const { page } = await openPage(browser, {
        html,
        js: madeUp,
        viewport: { width: 700, height: 1600 },
        hasTouch: true,
      });
      page.setDefaultTimeout(8000);
      await keepWords(page);
      await page.evaluate(() => window.t.mount({ days: 617, pane: false, market: "total" }));
      const toggle = page.locator('[data-protocol-activity-toggle="hidden"]');
      if (await toggle.count()) await toggle.first().click();
      await page.locator(PACE).waitFor();
      await page.waitForTimeout(1200);
      const { x, y } = await look(page, sel);
      const other = sel === FLOWS ? PACE : FLOWS;
      const both = async () => [(await look(page, sel)).dates.length, (await look(page, other)).dates.length];
      const [from, along, off] = [
        [x + 200, y + 30],
        [x + 300, y + 30],
        [x + 300, 1500],
      ];
      const { down, before, after } = await swipe(page, from, along, off, held, both);
      // A held finger draws none on its chart and one on the other, until it lifts.
      assert.deepEqual(down, held ? [0, 1] : [0, 0], "while it is down, its chart and the other");
      assert.deepEqual(await both(), [0, 0], "once it has lifted");
      assert.equal(after, before, "the page stays");
    });
  on("Chromium", `a saved Compound V2 page: ${how} lifted off the chart leaves the day it chose`, async (browser) => {
    const { page } = await openPage(browser, {
      html,
      js: saved,
      viewport: { width: 1280, height: 900 },
      hasTouch: true,
    });
    page.setDefaultTimeout(8000);
    await keepWords(page);
    await page.evaluate((data) => window.probe.mount(data), DATA);
    await page
      .locator('[role="tab"]:visible', { hasText: /^Risk and limits$/ })
      .first()
      .click();
    await page.locator(RISK).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(1200);
    let now = await look(page, RISK);
    // Once back at an older event, where the page has scrolled to the timeline's place.
    await swipe(page, [now.x + 350, now.y + 80], [now.x + 300, now.y + 80], [now.x + 273, now.y + 80], false);
    now = await look(page, RISK);
    const day = await chosen(page);
    const off = now.y + now.height + 60;
    const { before, after } = await swipe(
      page,
      [now.x + 300, now.y + 80],
      [now.x + 230, now.y + 80],
      [now.x + 230, off],
      held,
    );
    now = await look(page, RISK);
    assert.deepEqual(now.dates, []);
    assert.equal(after, before, "the page stays when the finger lifts");
    const then = await chosen(page);
    assert.notEqual(then.day, day.day, "the finger chose a day");
    assert.deepEqual(then.note, [`Chart shows ${then.day}`]);
  });
}
