// Which end of the list the pane stands at, for the scrubber's steps to dim by
// (components/shared/pane-select.tsx): by the list's rows, since two events of
// one day share a stop of the strip.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("pane-ends.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };
const open = async (gap = null) => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate((g) => window.t.mount(g), gap);
  await page.waitForTimeout(100);
  const run = (name, arg) => page.evaluate(([n, a]) => window.t[n](a), [name, arg]);
  return { ctx, run };
};

test("the steps meet each end where the rows do, two events of today included", opts, async () => {
  const { ctx, run } = await open();
  assert.equal(await run("ends"), "a newest");
  assert.equal(await run("step", -1), "b");
  assert.equal(await run("step", -1), "c");
  assert.equal(await run("step", -1), "d oldest opening");
  assert.equal(await run("step", 1), "c");
  assert.equal(await run("step", "oldest"), "d oldest opening");
  await ctx.close();
});

test("a day between two events has a step each way, and a filter moves the ends", opts, async () => {
  const { ctx, run } = await open();
  assert.equal(await run("seek", 5), "d");
  assert.equal(await run("step", -1), "d oldest opening");
  assert.equal(await run("only", ["a", "d"]), "d oldest opening");
  assert.equal(await run("only", ["a", "b", "c"]), "c oldest opening");
  await ctx.close();
});

test("the oldest row over events not read is no end", opts, async () => {
  const { ctx, run } = await open({ lo: 1, hi: 5 });
  for (let i = 0; i < 4; i++) await run("step", -1);
  assert.equal(await run("ends"), "d");
  await ctx.close();
});

test("where nothing reads past the oldest row, a step stops there and the opening is still further", opts, async () => {
  const { ctx, run } = await open({ lo: 1, hi: 5, reads: false });
  for (let i = 0; i < 4; i++) await run("step", -1);
  assert.equal(await run("ends"), "d oldest");
  await ctx.close();
});

test("the newest row under events not read is no end", opts, async () => {
  const { ctx, run } = await open({ lo: 7, hi: 9 });
  assert.equal(await run("ends"), "a newest");
  assert.equal(await run("step", -1), "b");
  assert.equal(await run("step", 1), "a");
  await ctx.close();
});

test("on a day before every event the next step is the oldest", opts, async () => {
  const { ctx, run } = await open({ lo: 4, hi: 5 });
  assert.equal(await run("seek", 40), "null");
  assert.equal(await run("step", 1), "d oldest opening");
  await ctx.close();
});

test("a read of the opening that leaves its gap as it was is made once a press", opts, async () => {
  const { ctx, run } = await open({ lo: 1, hi: 5, stuck: true });
  await run("step", "oldest");
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(await run("ends"), "d");
  assert.equal(await run("reads"), 1);
  await ctx.close();
});

test("rows drawn while the opening is being read do not end the wait for it", opts, async () => {
  const { ctx, run } = await open({ lo: 1, hi: 5, late: true });
  await run("step", "oldest");
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(await run("ends"), "a newest");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await run("ends"), "e oldest opening");
  assert.equal(await run("reads"), 1);
  await ctx.close();
});

test("a day still being read is said to be, and not loaded only once its read has ended", opts, async () => {
  const { ctx, run } = await open({ lo: 1, hi: 5, slow: true });
  await run("seek", 15);
  assert.equal(await run("before"), "reading");
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(await run("before"), "reading", "the step gave up, the read has not");
  assert.equal(await run("say", { is: "failed", wait: { why: "busy", ended: true } }), "failed");
  assert.equal(await run("say", { is: "reading" }), "reading", "asked for again");
  assert.equal(await run("say", { is: "failed", wait: { why: "failed" } }), "failed");
  await ctx.close();
});
