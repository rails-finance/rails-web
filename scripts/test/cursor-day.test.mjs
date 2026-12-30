// The date at the foot of a chart's crosshair is the day under the pointer, as
// the chart's own day, its price and the date line's note are once it is
// pressed or dragged there (ui-jobs 1362). A long life is drawn at a point every
// four days, and the library's crosshair stands on the nearest point; a short
// one at a point a day, or finer. On the chart and on the market-wide one that
// shares its axis, with a mouse, in Chromium and WebKit; it makes no request.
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

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
const BROWSERS = [
  ["Chromium", chromium],
  ["WebKit", webkit],
];
const [madeUp, saved, css] =
  chromium || webkit
    ? await Promise.all([
        bundle("cursor-day.dom.tsx"),
        bundle("compound-v2-export.dom.tsx"),
        stylesheet(["../components", "../app", "../lib"]),
      ])
    : [];
const html = css && shell(css).replace("<head>", '<head><meta name="viewport" content="width=device-width">');
after(() => Promise.all([chromium?.close(), webkit?.close()]));

const DAY = 86_400;
const WIDE = { width: 1280, height: 950 };
const stampOf = (day) => {
  const [d, m, y] = new Date(day * DAY * 1000)
    .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" })
    .split(" ");
  return `${d} ${m.slice(0, 3)} '${y}`;
};

/** What is drawn now. */
const look = (page) =>
  page.evaluate(() => {
    const seen = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.checkVisibility());
    const num = (el, name) => (el?.hasAttribute(name) ? Number(el.getAttribute(name)) : null);
    const flows = seen("[data-flow-lw-cursor-day]")[0] ?? document.querySelector("[data-flow-lw-cursor-day]");
    const price = seen("[data-price-readout]")[0];
    return {
      day: num(flows, "data-flow-lw-cursor-day"),
      step: num(document.querySelector("[data-flow-lw-step]"), "data-flow-lw-step"),
      priceDay: num(price, "data-price-day"),
      marketDay:
        num(seen("[data-reach-readout]")[0], "data-reach-readout") ?? num(seen("[data-pace-day]")[0], "data-pace-day"),
      note: seen("[data-strip-note]").map((el) => el.textContent.trim()),
      dates: { ...window.t?.dates },
    };
  });
/** The day under a place across a chart, read off the flows chart's scale. */
const dayUnder = (page, px) =>
  page.evaluate((x) => {
    const el = [...document.querySelectorAll("[data-flow-chart-engine] *")].find((e) => e.flowDayAt);
    return el.flowDayAt(x);
  }, px);
/** The date without the hour a chart zoomed in gives with it. */
const dateOf = (words) => words?.replace(/ \d\d:\d\d$/, "");
const clear = (page) => page.evaluate(() => Object.keys(window.t.dates).forEach((k) => delete window.t.dates[k]));

/** The visible canvases' box, and its plot, which the value axis is left out of. */
async function chartBox(page, selector) {
  const chart = page.locator(selector).filter({ visible: true }).first();
  await chart.waitFor();
  await page.waitForTimeout(1200);
  await chart.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(300);
  return chart.boundingBox();
}
const FLOWS = "[data-flow-chart-engine]";
const REACH = "[data-redemption-reach-box]";
const PACE = "[data-protocol-activity-box]";

async function mount(browser, how) {
  const { ctx, page } = await openPage(browser, { html, js: madeUp, viewport: WIDE });
  page.setDefaultTimeout(8000);
  const life = await page.evaluate((o) => window.t.mount(o), how);
  return { ctx, page, life };
}

/** Pressed at `from`, dragged to `x`, let go, and the mouse left there. */
async function dragTo(page, y, from, x) {
  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}

const LIVES = [
  { days: 617, step: 4 * DAY, is: "a point every four days" },
  { days: 200, step: DAY, is: "a point a day" },
  { days: 24, step: 3 * 3600, is: "points finer than a day" },
];
for (const [name, browser] of BROWSERS)
  for (const { days, step, is } of LIVES)
    test(
      `${name}, ${is}: the date, the chart's day and its price's are one, wherever the mouse is let go`,
      { skip: browser ? false : "the browser did not start" },
      async (t) => {
        const { ctx, page, life } = await mount(browser, { days, pane: true });
        await page.evaluate(() => window.t.tab("chart"));
        const box = await chartBox(page, FLOWS);
        const y = box.y + 30;
        const drawn = await look(page);
        if (step >= DAY) assert.equal(drawn.step, step);
        else assert.ok(drawn.step < DAY, `a point is ${drawn.step} seconds`);
        const wrong = [];
        let last = box.x + 200;
        // Four places a pixel apart, so every part of a point is met, along the chart.
        for (const px of [60, 61, 62, 63, 150, 233, 301, 302, 303, 304, 377, 410, 441]) {
          await clear(page);
          // Over it with no press: the day under the pointer, and the chart stays.
          const was = (await look(page)).day;
          await page.mouse.move(box.x + px, y);
          await page.waitForTimeout(120);
          const over = await look(page);
          const under = Math.max(life.first, Math.min(life.today, await dayUnder(page, px)));
          if (dateOf(over.dates.flows) !== stampOf(under) || over.day !== was)
            wrong.push(`over ${px}: ${over.dates.flows}, under it ${stampOf(under)}`);
          await clear(page);
          await dragTo(page, y, last, box.x + px);
          last = box.x + px;
          const now = await look(page);
          t.diagnostic(
            `let go at ${px}: date ${now.dates.flows}, chart ${stampOf(now.day)}, price ${stampOf(now.priceDay)}`,
          );
          if (dateOf(now.dates.flows) !== stampOf(now.day) || now.priceDay !== now.day)
            wrong.push(
              `at ${px}: ${now.dates.flows}, the chart ${stampOf(now.day)}, the price ${stampOf(now.priceDay)}`,
            );
        }
        // Past either end of the life, its first and last days.
        const plot = await page.evaluate(() =>
          Number(document.querySelector("[data-flow-lw-plot-w]")?.getAttribute("data-flow-lw-plot-w")),
        );
        assert.ok(plot > 300, `the plot is ${plot} px wide`);
        for (const [px, day] of [
          [1, life.first],
          [plot - 1, life.today],
        ]) {
          await clear(page);
          await dragTo(page, y, box.x + 200, box.x + px);
          const now = await look(page);
          if (now.day !== day || dateOf(now.dates.flows) !== stampOf(day))
            wrong.push(`the end at ${px}: ${now.dates.flows}, the chart ${stampOf(now.day)}, not ${stampOf(day)}`);
        }
        assert.deepEqual(wrong, []);
        await ctx.close();
      },
    );

for (const [name, browser] of BROWSERS) {
  const opts = { skip: browser ? false : "the browser did not start" };
  for (const [market, box] of [
    ["total", PACE],
    ["reached", REACH],
  ])
    for (const days of [617, 4])
      test(
        `${name}: the market-wide chart beside a pane (${market}), a life of ${days} days: the press, the date and the figures are one day`,
        opts,
        async (t) => {
          const { ctx, page, life } = await mount(browser, { days, pane: true, market });
          await page.evaluate(() => window.t.tab("activity"));
          await chartBox(page, box);
          // The plot, clear of the axes either side of it.
          const plot = await page.evaluate((sel) => {
            const wide = [...document.querySelectorAll(`${sel} canvas`)].map((c) => c.getBoundingClientRect());
            const { x, y, width, height } = wide.reduce((a, r) => (r.width > a.width ? r : a));
            return { x, y, width, height };
          }, box);
          const y = plot.y + plot.height / 2;
          const [readings, wrong, met] = [[], [], []];
          const check = async (how, px) => {
            const now = await look(page);
            const [day, date] = [now.marketDay && stampOf(now.marketDay), now.dates.market];
            met.push(now.marketDay);
            readings.push(`${how} ${px}: date ${date}, figures ${day}`);
            if (day == null || date !== day) wrong.push(readings.at(-1));
            if (now.marketDay < life.first || now.marketDay > life.today)
              wrong.push(`${how} ${px}: outside the life, ${day}`);
          };
          let last = plot.x + 200;
          for (const px of [1, 60, 61, 62, 63, 170, 255, 301, 302, 303, 304, 380, plot.width - 2]) {
            await clear(page);
            await dragTo(page, y, last, plot.x + px);
            last = plot.x + px;
            await check("dragged to", px);
          }
          assert.deepEqual([met[0], met.at(-1)], [life.first, life.today], "the first and last days at the ends");
          for (const px of [plot.width - 2, 63, 256, 1]) {
            await clear(page);
            await page.mouse.click(plot.x + px, y);
            await page.waitForTimeout(500);
            await check("pressed at", px);
          }
          assert.deepEqual(
            met.slice(-4).filter((_, i) => i === 0 || i === 3),
            [life.today, life.first],
          );
          readings.forEach((r) => t.diagnostic(r));
          assert.deepEqual(wrong, []);
          await ctx.close();
        },
      );

  test(`${name}: two charts on one axis give one date, whichever the mouse is over`, opts, async () => {
    const { ctx, page } = await mount(browser, { days: 617, pane: false, market: "total" });
    const toggle = page.locator('[data-protocol-activity-toggle="hidden"]');
    if (await toggle.count()) await toggle.first().click();
    // Tall enough for both charts, so neither scrolls away from the other.
    await page.setViewportSize({ width: 700, height: 1600 });
    await chartBox(page, PACE);
    const [flows, pace] = [await page.locator(FLOWS).first().boundingBox(), await page.locator(PACE).boundingBox()];
    const step = (await look(page)).step;
    assert.ok(step >= 2 * DAY, `a point is ${step / DAY} days`);
    const wrong = [];
    for (const [where, box] of [
      ["flows", flows],
      ["market", pace],
      ["flows", flows],
    ])
      for (const px of [120, 121, 122, 123, 250, 333, 401, 402]) {
        await clear(page);
        await page.mouse.move(box.x + px, box.y + 30);
        await page.waitForTimeout(150);
        const { dates } = await look(page);
        const day = stampOf(await dayUnder(page, px));
        if (dates.flows !== day || dates.market !== day)
          wrong.push(`over ${where} at ${px}: ${dates.flows} and ${dates.market}, under it ${day}`);
      }
    assert.deepEqual(wrong, []);
    await ctx.close();
  });
}

test(
  "a chart is asked to draw again only where the day changes within a point",
  { skip: BROWSERS.some(([, b]) => b) ? false : "no browser started" },
  async () => {
    const { ctx, page } = await openPage(chromium ?? webkit, { html, js: madeUp, viewport: WIDE });
    // Two px a day, and a point from 12 px to 20.
    const got = await page.evaluate(() => window.t.moves([12, 13, 13, 14, 15, 16, 18, 19, 20, 21, 21]));
    const day = (n) => stampOf(20_001 + n);
    assert.deepEqual(got, [
      [day(6), 0],
      [day(6), 0],
      [day(6), 0],
      [day(7), 1],
      [day(7), 0],
      [day(8), 1],
      [day(9), 1],
      [day(9), 0],
      [day(10), 0],
      [day(10), 0],
      [day(10), 0],
    ]);
    await ctx.close();
  },
);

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
for (const [name, browser] of BROWSERS)
  test(
    `${name}, a saved Compound V2 page: under Risk and limits the date line's day is the crosshair's`,
    { skip: browser ? false : "the browser did not start" },
    async () => {
      const { ctx, page } = await openPage(browser, { html, js: saved, viewport: WIDE });
      page.setDefaultTimeout(8000);
      await page.evaluate((data) => {
        window.t = { dates: {} };
        const fill = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (...args) {
          if (/^\d{1,2} [A-Z][a-z]{2} '\d\d$/.test(args[0])) window.t.dates.flows = args[0];
          return fill.apply(this, args);
        };
        window.probe.mount(data);
      }, DATA);
      await page
        .locator('[role="tab"]:visible', { hasText: /^Risk and limits$/ })
        .first()
        .click();
      const box = await chartBox(page, '[data-pane-slot="risk"] [data-flow-strip]');
      const y = box.y + box.height / 2;
      assert.equal((await look(page)).step, 4 * DAY, "a point is four days");
      const events = new Set(read.life.map((e) => Math.floor(e.timestamp / DAY)));
      const [wrong, noted] = [[], []];
      let last = box.x + box.width * 0.8;
      for (let i = 0; i < 14; i++) {
        const x = box.x + Math.round(box.width * 0.87) - i * 3;
        await clear(page);
        await dragTo(page, y, last, x);
        last = x;
        const now = await look(page);
        const day = stampOf(now.day);
        if (now.dates.flows !== day) wrong.push(`at ${x}: ${now.dates.flows}, the chart ${day}`);
        if (events.has(now.day)) continue;
        noted.push(day);
        if (now.note[0] !== `Chart shows ${day}`) wrong.push(`at ${x}: "${now.note}", the chart ${day}`);
      }
      assert.ok(noted.length > 2, `${noted.length} days between events were met`);
      assert.deepEqual(wrong, []);
      await ctx.close();
    },
  );
