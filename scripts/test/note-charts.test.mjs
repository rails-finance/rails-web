// With a market note chosen, the bars, the chart's cursor and its tags read the day the note's figures
// state (lib/shared/note-moment.ts), beside the timeline and over it, and the scrubber stays on the
// note's day; an event's charts keep its own (components/shared/lifetime-flows-combined.tsx, ui-jobs 1203).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("note-charts.dom.tsx"),
  stylesheet(["../components/shared/**/*.tsx", "../lib/shared/ui-grammar.ts"]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };
const LAYOUTS = [
  ["beside the timeline", 1280],
  ["over it", 390],
];

/** Mounts the page with one note, `[seat, day, hour, more]`, and chooses `card`. */
async function open(width, [seat, day, hour, more = {}], card = "note:n") {
  const { ctx, page } = await openPage(browser, { html: shell(css), js });
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate(
    ([s, d, hr, m]) => window.t.mount({ seat: s, ts: window.t.at(d, hr), ...m }),
    [seat, day, hour, more],
  );
  const run = async (name, ...args) => {
    const out = await page.evaluate(([n, a]) => window.t[n](...a), [name, args]);
    await page.waitForTimeout(300);
    return out;
  };
  await run("card", card);
  // The note's figures stand in the Figures tab, and are read before the Chart tab opens.
  const figures = await run("read");
  if (width > 768) await run("chart");
  return { ctx, page, run, figures, read: () => run("read") };
}

for (const [where, width] of LAYOUTS) {
  test(
    `${where}: a note before that day's event has its tags, bars and figures at the close before`,
    opts,
    async () => {
      // 10 WETH to the close of day 19 at $2,190; the event of day 20 makes it 40.
      const { ctx, figures, read, run } = await open(width, [0, 20, 3]);
      assert.match(figures.heading, /^Position at the close of /);
      const day = figures.heading.replace("Position at the close of ", "");
      assert.match(figures.figures[0], /\$21,900$/);
      const r = await read();
      assert.deepEqual(r.tags, ["Collateral $22K", "Debt $5.0K"]);
      assert.equal(r.bars, "19");
      assert.equal(r.note, `charts at ${day}`);
      assert.equal(r.axis, day);
      assert.equal(r.glide, 20, "the scrubber stays on the note's day");
      // On to the event of that day: its close.
      await run("step", 1);
      const e = await read();
      assert.deepEqual([e.tags[0], e.bars, e.glide, e.axis], ["Collateral $88K", "20", 20, null]);
      assert.doesNotMatch(e.note ?? "", /charts at \d/);
      await ctx.close();
    },
  );

  test(`${where}: a note on a day of its own keeps that day`, opts, async () => {
    const { ctx, figures, read } = await open(width, [0, 15, 3]);
    assert.match(figures.figures[0], /\$21,500$/);
    const r = await read();
    assert.deepEqual([r.tags[0], r.bars, r.glide, r.axis], ["Collateral $22K", "15", 15, null]);
    assert.match(r.note, /at the day’s close$/);
    await ctx.close();
  });

  test(`${where}: a day with no close held shows no figure on the chart either, and says why`, opts, async () => {
    const { ctx, figures, read } = await open(width, [-1, 30, 3]);
    assert.match(figures.none, /— That day has not closed yet/);
    const r = await read();
    assert.deepEqual(r.tags, ["Collateral —", "Debt —"]);
    assert.match(r.note, /^no close yet for /);
    assert.equal(r.noClose, r.note);
    await ctx.close();
  });

  test(`${where}: an event's charts, and an up to date note's, are its own`, opts, async () => {
    const event = await open(width, [0, 20, 3], "e0");
    const r = await event.read();
    assert.deepEqual([r.tags, r.bars, r.glide, r.axis], [["Collateral $88K", "Debt $5.0K"], "20", 20, null]);
    assert.match(r.note, /at the day’s close$/);
    await event.ctx.close();
    const live = await open(width, [-1, 30, 3, { live: true }]);
    const l = await live.read();
    assert.deepEqual([l.tags[0], l.noClose, l.axis], ["Collateral $92K", null, null]);
    await live.ctx.close();
  });
}

test(
  "over the timeline, a day pressed is read until the cursor is pressed, which gives the note's back",
  opts,
  async () => {
    const { ctx, page, read } = await open(390, [0, 20, 3]);
    const [first, box] = [await read(), await page.locator("[data-flows-charts] canvas").first().boundingBox()];
    await page.mouse.click(box.x + 40, box.y + 30);
    const pressed = await read();
    assert.notEqual(pressed.axis, first.axis);
    assert.equal(pressed.note, `charts at ${pressed.axis}`);
    assert.equal(pressed.glide, 20);
    const line = await page
      .locator("[data-chart-day]")
      .first()
      .evaluate((e) => parseFloat(e.style.left));
    await page.mouse.click(box.x + line, box.y + 30);
    assert.deepEqual(await read(), first);
    await ctx.close();
  },
);

test("the day's label on the time axis runs into no date, zoomed in or at either end", opts, async () => {
  const side = await open(1280, [0, 20, 3]);
  for (const range of ["7D", "30D", "All"]) {
    const button = side.page.locator(`[data-flow-range="${range}"]`);
    if (!(await button.count())) continue;
    await button.click();
    await side.page.waitForTimeout(300);
    const { drawn, met } = await side.run("dates");
    assert.ok(drawn > 1, `${range}: ${drawn} dates drawn`);
    assert.deepEqual(met, [], range);
  }
  // An event's day has no label, and every date is back.
  const held = (await side.run("dates")).drawn;
  await side.run("step", 1);
  assert.ok((await side.run("dates")).drawn > held);
  await side.ctx.close();
  const { ctx, page, run } = await open(390, [0, 20, 3]);
  const plot = await page.locator("[data-flow-lw-plot-w]").first();
  const [box, w] = [await plot.boundingBox(), Number(await plot.getAttribute("data-flow-lw-plot-w"))];
  for (const x of [2, 30, w / 2, w - 30, w - 2]) {
    await page.mouse.click(box.x + x, box.y + 30);
    const { drawn, met } = await run("dates");
    assert.ok(drawn > 0);
    assert.deepEqual(met, [], `pressed at ${Math.round(x)} of ${w}`);
  }
  await ctx.close();
});
