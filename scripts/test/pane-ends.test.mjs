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
  assert.equal(await run("step", -1), "a newest");
  assert.equal(await run("step", -1), "b");
  assert.equal(await run("step", -1), "c");
  assert.equal(await run("step", -1), "d oldest");
  assert.equal(await run("step", 1), "c");
  assert.equal(await run("step", "oldest"), "d oldest");
  await ctx.close();
});

test("a day between two events has a step each way, and a filter moves the ends", opts, async () => {
  const { ctx, run } = await open();
  assert.equal(await run("seek", 5), "d");
  assert.equal(await run("step", -1), "d oldest");
  assert.equal(await run("only", ["a", "d"]), "d oldest");
  assert.equal(await run("only", ["a", "b", "c"]), "c oldest");
  await ctx.close();
});

test("the oldest row over events not read is no end", opts, async () => {
  const { ctx, run } = await open({ lo: 1, hi: 5 });
  for (let i = 0; i < 4; i++) await run("step", -1);
  assert.equal(await run("ends"), "d");
  await ctx.close();
});
