// The scrubber's steps where the list's scroll chooses the row, with "Sync
// timeline" on (components/shared/pane-scroll.tsx): a step past the rows held
// reads on, and is no step where nothing can be read.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("pane-sync.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };
const open = async (how = {}) => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate((o) => window.t.mount(o), how);
  await page.waitForTimeout(100);
  const ends = () => page.evaluate(() => window.t.ends());
  const step = async (dir, to) => {
    await page.evaluate((d) => window.t.step(d), dir);
    if (to) await page.waitForFunction((t) => window.t.ends() === t, to, { timeout: 5000 });
    else await page.waitForTimeout(700);
    return ends();
  };
  const asked = () => page.evaluate(() => window.t.asked);
  return { ctx, ends, step, asked };
};

test("a step back from the last row held reads the next ones and goes on", opts, async () => {
  const { ctx, step, asked } = await open();
  for (const n of ["8", "7", "6"]) await step(-1, n);
  assert.deepEqual(await asked(), []);
  await step(-1, "5");
  assert.deepEqual(await asked(), ["next"]);
  await ctx.close();
});

test("the end reads the opening and goes to it", opts, async () => {
  const { ctx, step, asked } = await open();
  await step("oldest", "1 oldest opening");
  assert.deepEqual(await asked(), ["opening"]);
  await ctx.close();
});

test("rows drawn while the opening is being read do not end the wait for it", opts, async () => {
  const { ctx, step, asked, ends } = await open({ late: true });
  await step("oldest", "1 oldest opening");
  assert.deepEqual(await asked(), ["opening"]);
  assert.equal(await ends(), "1 oldest opening");
  await ctx.close();
});

test("a read that failed leaves the row, and the next press asks again", opts, async () => {
  const { ctx, step, asked } = await open({ fails: true });
  assert.equal(await step("oldest"), "9 newest");
  await step("oldest");
  assert.deepEqual(await asked(), ["opening", "opening"]);
  await ctx.close();
});

test("a read of the opening that leaves its gap as it was is made once a press", opts, async () => {
  const { ctx, step, asked } = await open({ stuck: true });
  await step("oldest", "6");
  await step("oldest");
  assert.deepEqual(await asked(), ["opening", "opening"]);
  await ctx.close();
});

test("where no step reads on, the last row held is the oldest and the opening is still further", opts, async () => {
  const { ctx, step } = await open({ reads: false });
  // The list opens at 9.
  for (const n of ["8", "7", "6 oldest"]) await step(-1, n);
  assert.equal(await step(-1), "6 oldest");
  await ctx.close();
});

test("a history too long to read by place ends at its last row held", opts, async () => {
  const { ctx, step, asked } = await open({ tooLong: true });
  await step("oldest", "6 oldest opening");
  assert.deepEqual(await asked(), []);
  await ctx.close();
});

test("a still pane keeps its newest row: a step there goes nowhere", opts, async () => {
  const { ctx, step, asked } = await open({ still: true });
  const [was, ...now] = [await step(1), await step(-1), await step("oldest")];
  assert.match(was, /^9/);
  assert.deepEqual(now, [was, was]);
  assert.deepEqual(await asked(), []);
  await ctx.close();
});

test("rows of one moment: the row being read stays where it is as the list changes", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1000, height: 400 } });
  await page.evaluate(() => window.t.mount({ reads: false, oneTime: true }));
  await page.waitForTimeout(100);
  await page.mouse.move(300, 300);
  await page.mouse.wheel(0, 205);
  await page.waitForTimeout(500);
  const top = () => page.evaluate(() => document.querySelector('[data-event-id="7"]').getBoundingClientRect().top);
  const was = await top();
  // The same rows drawn again, then two more over them.
  for (const n of [0, 2]) {
    await page.evaluate((n) => window.t.add(n), n);
    await page.waitForTimeout(300);
    assert.equal(Math.round(await top()), Math.round(was), `${n} rows added`);
  }
  assert.ok((await page.evaluate(() => scrollY)) > 100, "the page stands below its top");
  await ctx.close();
});
